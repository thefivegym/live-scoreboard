import test from 'node:test';
import assert from 'node:assert/strict';
import { fromHeader, magicLinkMessage, sendMail } from '../src/mail.js';

const msg = magicLinkMessage('fan@example.com', 'https://thefivegym.github.io/live-scoreboard/pickem.html?login=abc', 15);
const KEY = 're_test_123';

function stubFetch(status, body) {
  const calls = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async (url, init) => { calls.push({ url, init }); return new Response(JSON.stringify(body), { status }); };
  return { calls, restore: () => { globalThis.fetch = orig; } };
}

test('resend is the default provider and posts the documented request', async () => {
  const f = stubFetch(200, { id: 'em_1' });
  try {
    const r = await sendMail({ RESEND_API_KEY: KEY }, msg);
    assert.deepEqual(r, { delivered: true, provider: 'resend', messageId: 'em_1' });
    const { url, init } = f.calls[0];
    assert.equal(url, 'https://api.resend.com/emails');
    assert.equal(init.method, 'POST');
    assert.equal(init.headers.Authorization, `Bearer ${KEY}`);
    const body = JSON.parse(init.body);
    assert.equal(body.from, "Pick'em Challenge <picks@thefivethatscore.com>");
    assert.deepEqual(body.to, ['fan@example.com']);
    assert.equal(body.subject, "Your sign-in link for The Pick'em Challenge");
    assert.ok(body.text.includes("The Pick'em Challenge"), 'body names the game');
    assert.ok(body.text.includes('login=abc') && body.html.includes('login=abc'), 'text and html both carry the link');
  } finally { f.restore(); }
});

test('sender comes from config vars', () => {
  assert.equal(fromHeader({}), "Pick'em Challenge <picks@thefivethatscore.com>");
  assert.equal(fromHeader({ MAIL_FROM_EMAIL: 'hi@thefivethatscore.com', MAIL_FROM_NAME: 'TFTS' }), 'TFTS <hi@thefivethatscore.com>');
});

test('missing RESEND_API_KEY is a 503 and makes no request', async () => {
  const f = stubFetch(200, {});
  try {
    await assert.rejects(sendMail({}, msg), e => e.status === 503 && e.code === 'mail_unavailable');
    assert.equal(f.calls.length, 0);
  } finally { f.restore(); }
});

test('Resend errors map to friendly HTTP errors', async () => {
  const cases = [
    [429, 'daily_quota_exceeded', 429, /6 PM CT/],
    [429, 'monthly_quota_exceeded', 429, /limit/],
    [429, 'rate_limit_exceeded', 429, /minute/],
    [422, 'validation_error', 400, /email address/],
    [400, 'validation_error', 400, /email address/],
    [401, 'validation_error', 503, /Try again later/],
    [403, 'validation_error', 503, /Try again later/],
    [500, 'application_error', 503, /Try again later/],
  ];
  for (const [status, name, want, re] of cases) {
    const f = stubFetch(status, { statusCode: status, name, message: 'x' });
    try {
      await assert.rejects(sendMail({ RESEND_API_KEY: KEY }, msg), e => e.status === want && re.test(e.message), `${status} ${name}`);
    } finally { f.restore(); }
  }
});

test('network failure is a 503', async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = async () => { throw new TypeError('fetch failed'); };
  try {
    await assert.rejects(sendMail({ RESEND_API_KEY: KEY }, msg), e => e.status === 503);
  } finally { globalThis.fetch = orig; }
});

test('console provider logs only', async () => {
  const r = await sendMail({ MAIL_PROVIDER: 'console' }, msg);
  assert.deepEqual(r, { delivered: false, provider: 'console' });
});

test('unknown provider fails loudly', async () => {
  await assert.rejects(sendMail({ MAIL_PROVIDER: 'carrier-pigeon' }, msg), /Unknown MAIL_PROVIDER/);
});
