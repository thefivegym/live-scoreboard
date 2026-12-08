import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deliverSignupAlert,
  formatChicago,
  queueSignupAlert,
  signupAlertMessage,
} from '../src/signup-alert.js';

const KEY = 're_test_123';
const signedUpAt = '2026-12-01T16:15:00.000Z'; // 10:15 AM CST

function stubFetch(status, body) {
  const calls = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status });
  };
  return { calls, restore: () => { globalThis.fetch = orig; } };
}

test('formatChicago renders the instant in America/Chicago', () => {
  const s = formatChicago(signedUpAt);
  assert.match(s, /Dec 1, 2026/);
  assert.match(s, /10:15\sAM/);
  assert.match(s, /CS[T]?/);
});

test('signup alert subject and body cover the required fields', () => {
  const msg = signupAlertMessage({
    to: 'woosiecat26@gmail.com',
    displayName: 'GoDawgs',
    email: 'fan@example.com',
    signedUpAt,
    playerCount: 3,
    newsletterOptIn: true,
  });
  assert.equal(msg.subject, "New Pick'em sign-up: GoDawgs");
  assert.ok(msg.text.includes('Display name: GoDawgs'));
  assert.ok(msg.text.includes('Email: fan@example.com'));
  assert.ok(msg.text.includes('Total players: 3'));
  assert.ok(msg.text.includes('Newsletter opt-in: yes'));
  assert.ok(msg.text.includes('America/Chicago'));
  assert.ok(msg.text.includes('10:15'));
  assert.ok(msg.html.includes('<strong>GoDawgs</strong>'));
  assert.ok(msg.html.includes('fan@example.com'));
  assert.ok(!msg.subject.startsWith('[Test]'));
});

test('test alerts prefix the subject and say no player was created', () => {
  const msg = signupAlertMessage({
    displayName: 'Test Player',
    email: 'test@example.com',
    signedUpAt,
    playerCount: 2,
    newsletterOptIn: false,
    test: true,
  });
  assert.equal(msg.subject, "[Test] New Pick'em sign-up: Test Player");
  assert.match(msg.text, /No new player was created/);
  assert.ok(msg.text.includes('Newsletter opt-in: no'));
});

test('HTML escapes a hostile display name', () => {
  const msg = signupAlertMessage({
    displayName: '<script>x</script>',
    email: 'a&b@example.com',
    signedUpAt,
    playerCount: 1,
    newsletterOptIn: 0,
  });
  assert.ok(msg.html.includes('&lt;script&gt;x&lt;/script&gt;'));
  assert.ok(msg.html.includes('a&amp;b@example.com'));
  assert.ok(!msg.html.includes('<script>'));
  assert.equal(msg.subject, "New Pick'em sign-up: <script>x</script>");
});

test('deliverSignupAlert posts to Resend with the same from-address', async () => {
  const f = stubFetch(200, { id: 'em_alert_1' });
  try {
    const r = await deliverSignupAlert(
      { RESEND_API_KEY: KEY, SIGNUP_ALERT_TO: 'woosiecat26@gmail.com' },
      {
        displayName: 'GoDawgs',
        email: 'fan@example.com',
        signedUpAt,
        playerCount: 3,
        newsletterOptIn: false,
      },
    );
    assert.deepEqual(r, { delivered: true, provider: 'resend', messageId: 'em_alert_1' });
    assert.equal(f.calls.length, 1);
    const body = JSON.parse(f.calls[0].init.body);
    assert.equal(body.from, "Pick'em Challenge <support@thefivethatscore.com>");
    assert.deepEqual(body.to, ['woosiecat26@gmail.com']);
    assert.equal(body.subject, "New Pick'em sign-up: GoDawgs");
  } finally { f.restore(); }
});

test('missing SIGNUP_ALERT_TO skips the send', async () => {
  const f = stubFetch(200, { id: 'nope' });
  try {
    const r = await deliverSignupAlert({ RESEND_API_KEY: KEY }, {
      displayName: 'GoDawgs', email: 'fan@example.com', signedUpAt, playerCount: 1,
    });
    assert.deepEqual(r, { delivered: false, skipped: 'no_recipient' });
    assert.equal(f.calls.length, 0);
  } finally { f.restore(); }
});

test('a Resend failure is swallowed and does not throw', async () => {
  const f = stubFetch(500, { name: 'application_error', message: 'x' });
  try {
    const r = await deliverSignupAlert(
      { RESEND_API_KEY: KEY, SIGNUP_ALERT_TO: 'woosiecat26@gmail.com' },
      { displayName: 'GoDawgs', email: 'fan@example.com', signedUpAt, playerCount: 1 },
    );
    assert.deepEqual(r, { delivered: false, error: 'send_failed' });
  } finally { f.restore(); }
});

test('queueSignupAlert uses waitUntil and counts players in the background', async () => {
  const f = stubFetch(200, { id: 'em_q' });
  const pending = [];
  const ctx = { waitUntil(p) { pending.push(p); } };
  const db = {
    prepare() {
      return { async first() { return { n: 4 }; } };
    },
  };
  try {
    const task = queueSignupAlert(
      { RESEND_API_KEY: KEY, SIGNUP_ALERT_TO: 'woosiecat26@gmail.com', DB: db },
      ctx,
      { displayName: 'GoDawgs', email: 'fan@example.com', signedUpAt, newsletterOptIn: true },
    );
    assert.equal(pending.length, 1);
    assert.equal(pending[0], task);
    await task;
    const body = JSON.parse(f.calls[0].init.body);
    assert.ok(body.text.includes('Total players: 4'));
    assert.ok(body.text.includes('Newsletter opt-in: yes'));
  } finally { f.restore(); }
});
