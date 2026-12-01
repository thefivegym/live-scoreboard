import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyNewsletterOptIn,
  newsletterBaseUrl,
  persistConsent,
  shouldAttemptSubscribe,
  subscribeConfirmed,
  wantNewsletterOptIn,
} from '../src/newsletter.js';

const EMAIL = 'fan@example.com';
const TOKEN = 'nl-admin-test';

function stubFetch(handler) {
  const calls = [];
  const orig = globalThis.fetch;
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return handler(url, init, calls.length);
  };
  return { calls, fetchImpl, restore: () => { globalThis.fetch = orig; } };
}

function jsonRes(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function memoryDb() {
  const calls = [];
  const db = {
    calls,
    prepare(sql) {
      return {
        bind(...args) {
          const rec = { sql, args };
          calls.push(rec);
          return {
            first: async () => rec.first || null,
            run: async () => ({ success: true }),
          };
        },
      };
    },
  };
  return db;
}

test('only an explicit boolean true counts as an opt-in', () => {
  assert.equal(wantNewsletterOptIn({ newsletterOptIn: true }), true);
  assert.equal(wantNewsletterOptIn({ newsletterOptIn: false }), false);
  assert.equal(wantNewsletterOptIn({}), false);
  assert.equal(wantNewsletterOptIn({ newsletterOptIn: 1 }), false);
  assert.equal(wantNewsletterOptIn({ newsletterOptIn: 'true' }), false);
  assert.equal(wantNewsletterOptIn({ newsletterOptIn: 'on' }), false);
  assert.equal(wantNewsletterOptIn(null), false);
});

test('subscribe is attempted only after consent and before a terminal status', () => {
  assert.equal(shouldAttemptSubscribe(null), false);
  assert.equal(shouldAttemptSubscribe({ email: EMAIL }), false);
  assert.equal(shouldAttemptSubscribe({ email: EMAIL, newsletter_opt_in: 0 }), false);
  assert.equal(shouldAttemptSubscribe({ email: EMAIL, newsletter_opt_in: 1 }), true);
  assert.equal(shouldAttemptSubscribe({ email: EMAIL, newsletter_opt_in: 1, newsletter_subscribe_status: 'pending' }), true);
  assert.equal(shouldAttemptSubscribe({ email: EMAIL, newsletter_opt_in: 1, newsletter_subscribe_status: 'pending_secret' }), true);
  assert.equal(shouldAttemptSubscribe({ email: EMAIL, newsletter_opt_in: 1, newsletter_subscribe_status: 'failed' }), true);
  assert.equal(shouldAttemptSubscribe({ email: EMAIL, newsletter_opt_in: 1, newsletter_subscribe_status: 'subscribed' }), false);
  assert.equal(shouldAttemptSubscribe({ email: EMAIL, newsletter_opt_in: 1, newsletter_subscribe_status: 'already_subscribed' }), false);
  assert.equal(shouldAttemptSubscribe({ email: EMAIL, newsletter_opt_in: 1, newsletter_subscribe_status: 'skipped_unsubscribed' }), false);
});

test('missing NEWSLETTER_ADMIN_TOKEN does not call the newsletter API', async () => {
  const f = stubFetch(() => jsonRes(200, { ok: true, status: 'subscribed' }));
  try {
    const r = await subscribeConfirmed({}, EMAIL, { fetchImpl: f.fetchImpl });
    assert.deepEqual(r, { ok: false, status: 'pending_secret', error: 'missing_secret' });
    assert.equal(f.calls.length, 0);
  } finally { f.restore(); }
});

test('subscribeConfirmed posts to the admin endpoint with the secret and source pickem', async () => {
  const f = stubFetch(() => jsonRes(200, { ok: true, status: 'subscribed' }));
  try {
    const r = await subscribeConfirmed({ NEWSLETTER_ADMIN_TOKEN: TOKEN }, EMAIL, { fetchImpl: f.fetchImpl });
    assert.deepEqual(r, { ok: true, status: 'subscribed' });
    assert.equal(f.calls.length, 1);
    assert.equal(f.calls[0].url, 'https://api.thefivethatscore.com/admin/subscribe-confirmed');
    assert.equal(f.calls[0].init.method, 'POST');
    assert.equal(f.calls[0].init.headers.Authorization, `Bearer ${TOKEN}`);
    assert.deepEqual(JSON.parse(f.calls[0].init.body), { email: EMAIL, source: 'pickem' });
  } finally { f.restore(); }
});

test('NEWSLETTER_URL overrides the default and trims a trailing slash', () => {
  assert.equal(newsletterBaseUrl({}), 'https://api.thefivethatscore.com');
  assert.equal(newsletterBaseUrl({ NEWSLETTER_URL: 'https://example.test/nl/' }), 'https://example.test/nl');
});

test('already subscribed and unsubscribed responses are terminal and do not look like errors', async () => {
  const cases = [
    [{ ok: true, status: 'already_subscribed' }, { ok: true, status: 'already_subscribed' }],
    [{ ok: true, status: 'skipped_unsubscribed' }, { ok: true, status: 'skipped_unsubscribed' }],
    [{ ok: true, skipped: 'unsubscribed' }, { ok: true, status: 'skipped_unsubscribed' }],
  ];
  for (const [body, want] of cases) {
    const f = stubFetch(() => jsonRes(200, body));
    try {
      const r = await subscribeConfirmed({ NEWSLETTER_ADMIN_TOKEN: TOKEN }, EMAIL, { fetchImpl: f.fetchImpl });
      assert.deepEqual(r, want, JSON.stringify(body));
    } finally { f.restore(); }
  }
});

test('unauthorized and HTTP failures are recorded as failed, not thrown', async () => {
  for (const [status, body, error] of [
    [401, { error: 'unauthorized' }, 'unauthorized'],
    [500, { error: 'server_error' }, 'server_error'],
    [502, {}, 'http_502'],
  ]) {
    const f = stubFetch(() => jsonRes(status, body));
    try {
      const r = await subscribeConfirmed({ NEWSLETTER_ADMIN_TOKEN: TOKEN }, EMAIL, { fetchImpl: f.fetchImpl });
      assert.deepEqual(r, { ok: false, status: 'failed', error });
    } finally { f.restore(); }
  }
});

test('network failure and timeout are failed, not thrown', async () => {
  const net = stubFetch(async () => { throw new TypeError('fetch failed'); });
  try {
    const r = await subscribeConfirmed({ NEWSLETTER_ADMIN_TOKEN: TOKEN }, EMAIL, { fetchImpl: net.fetchImpl });
    assert.deepEqual(r, { ok: false, status: 'failed', error: 'network' });
  } finally { net.restore(); }

  const to = stubFetch(async (_url, init) => {
    await new Promise((_, rej) => {
      init.signal.addEventListener('abort', () => {
        const e = new Error('aborted');
        e.name = 'AbortError';
        rej(e);
      });
    });
  });
  try {
    const r = await subscribeConfirmed({ NEWSLETTER_ADMIN_TOKEN: TOKEN }, EMAIL, { fetchImpl: to.fetchImpl, timeoutMs: 5 });
    assert.deepEqual(r, { ok: false, status: 'failed', error: 'timeout' });
  } finally { to.restore(); }
});

test('persistConsent writes the flag once and keeps an existing timestamp', async () => {
  const db = memoryDb();
  const now = '2026-12-01T13:00:00.000Z';
  const first = await persistConsent({ DB: db }, { id: 'u1', email: EMAIL, newsletter_opt_in: 0 }, now);
  assert.equal(first.newsletter_opt_in, 1);
  assert.equal(first.newsletter_opt_in_at, now);
  assert.equal(first.newsletter_subscribe_status, 'pending');
  assert.equal(db.calls.length, 1);

  const again = await persistConsent({ DB: db }, first, '2026-12-02T13:00:00.000Z');
  assert.equal(again.newsletter_opt_in_at, now);
  assert.equal(db.calls.length, 1, 'already-consented user is not updated again');
});

test('applyNewsletterOptIn stores consent and subscribe result; no opt-in makes no calls', async () => {
  const f = stubFetch(() => jsonRes(200, { ok: true, status: 'subscribed' }));
  const db = memoryDb();
  const env = { DB: db, NEWSLETTER_ADMIN_TOKEN: TOKEN };
  const now = '2026-12-01T13:00:00.000Z';
  const user = { id: 'u1', email: EMAIL, newsletter_opt_in: 0 };

  const skipped = await applyNewsletterOptIn(env, user, false, { fetchImpl: f.fetchImpl, now });
  assert.equal(skipped.newsletter_opt_in, 0);
  assert.equal(f.calls.length, 0);
  assert.equal(db.calls.length, 0);

  const ok = await applyNewsletterOptIn(env, user, true, { fetchImpl: f.fetchImpl, now });
  assert.equal(ok.newsletter_opt_in, 1);
  assert.equal(ok.newsletter_subscribe_status, 'subscribed');
  assert.equal(ok.newsletter_subscribed_at, now);
  assert.equal(f.calls.length, 1);
  assert.equal(db.calls.length, 2); // consent + status
});

test('applyNewsletterOptIn does not resubscribe a user who already unsubscribed or subscribed', async () => {
  const f = stubFetch(() => jsonRes(200, { ok: true, status: 'subscribed' }));
  const db = memoryDb();
  const env = { DB: db, NEWSLETTER_ADMIN_TOKEN: TOKEN };
  const unsub = {
    id: 'u1', email: EMAIL, newsletter_opt_in: 1,
    newsletter_subscribe_status: 'skipped_unsubscribed',
  };
  const done = await applyNewsletterOptIn(env, unsub, true, { fetchImpl: f.fetchImpl });
  assert.equal(done.newsletter_subscribe_status, 'skipped_unsubscribed');
  assert.equal(f.calls.length, 0);
  assert.equal(db.calls.length, 0);

  const subbed = {
    id: 'u2', email: EMAIL, newsletter_opt_in: 1,
    newsletter_subscribe_status: 'subscribed',
  };
  const again = await applyNewsletterOptIn(env, subbed, true, { fetchImpl: f.fetchImpl });
  assert.equal(again.newsletter_subscribe_status, 'subscribed');
  assert.equal(f.calls.length, 0);
});

test('a later sign-in retries a failed or pending_secret subscribe when consent is already stored', async () => {
  const f = stubFetch(() => jsonRes(200, { ok: true, status: 'subscribed' }));
  const db = memoryDb();
  const env = { DB: db, NEWSLETTER_ADMIN_TOKEN: TOKEN };
  const now = '2026-12-01T13:00:00.000Z';
  const user = {
    id: 'u1', email: EMAIL, newsletter_opt_in: 1,
    newsletter_opt_in_at: '2026-11-30T00:00:00.000Z',
    newsletter_subscribe_status: 'pending_secret',
  };
  // Box unchecked this time: still retry because they already consented.
  const r = await applyNewsletterOptIn(env, user, false, { fetchImpl: f.fetchImpl, now });
  assert.equal(r.newsletter_subscribe_status, 'subscribed');
  assert.equal(f.calls.length, 1);
  assert.equal(db.calls.length, 1); // status only, no second consent write
});

test('applyNewsletterOptIn swallows unexpected errors so sign-in still succeeds', async () => {
  const env = {
    NEWSLETTER_ADMIN_TOKEN: TOKEN,
    DB: { prepare() { throw new Error('db down'); } },
  };
  const user = { id: 'u1', email: EMAIL, newsletter_opt_in: 0 };
  const r = await applyNewsletterOptIn(env, user, true);
  assert.equal(r, user);
});
