import test from 'node:test';
import assert from 'node:assert/strict';
import { magicLinkMessage, sendMail } from '../src/mail.js';

const msg = magicLinkMessage('fan@example.com', 'https://thefivegym.github.io/live-scoreboard/pickem.html?login=abc', 15);

function fakeBinding(impl) {
  const calls = [];
  return { calls, send: async m => { calls.push(m); return impl(m); } };
}

test('cloudflare is the default provider and sends via the EMAIL binding', async () => {
  const EMAIL = fakeBinding(() => ({ messageId: 'msg-1' }));
  const r = await sendMail({ EMAIL }, msg);
  assert.deepEqual(r, { delivered: true, provider: 'cloudflare', messageId: 'msg-1' });
  const sent = EMAIL.calls[0];
  assert.equal(sent.to, 'fan@example.com');
  assert.deepEqual(sent.from, { email: 'picks@thefivethatscore.com', name: "Pick'em Challenge" });
  assert.match(sent.subject, /sign-in link/);
  assert.ok(sent.text.includes('login=abc') && sent.html.includes('login=abc'), 'text and html both carry the link');
});

test('sender is configurable through vars', async () => {
  const EMAIL = fakeBinding(() => ({ messageId: 'x' }));
  await sendMail({ EMAIL, MAIL_FROM_EMAIL: 'hi@thefivethatscore.com', MAIL_FROM_NAME: 'TFTS' }, msg);
  assert.deepEqual(EMAIL.calls[0].from, { email: 'hi@thefivethatscore.com', name: 'TFTS' });
});

test('missing binding is a 503, not a crash', async () => {
  await assert.rejects(sendMail({}, msg), e => e.status === 503 && e.code === 'mail_unavailable');
});

test('Email Service error codes map to friendly HTTP errors', async () => {
  const fail = code => fakeBinding(() => { const e = new Error(code); e.code = code; throw e; });
  await assert.rejects(sendMail({ EMAIL: fail('E_RATE_LIMIT_EXCEEDED') }, msg), e => e.status === 429);
  await assert.rejects(sendMail({ EMAIL: fail('E_DAILY_LIMIT_EXCEEDED') }, msg), e => e.status === 429);
  await assert.rejects(sendMail({ EMAIL: fail('E_VALIDATION_ERROR') }, msg), e => e.status === 400);
  await assert.rejects(sendMail({ EMAIL: fail('E_RECIPIENT_NOT_ALLOWED') }, msg), e => e.status === 503);
  await assert.rejects(sendMail({ EMAIL: fail('E_SENDER_DOMAIN_NOT_AVAILABLE') }, msg), e => e.status === 503);
});

test('console provider logs only', async () => {
  const r = await sendMail({ MAIL_PROVIDER: 'console' }, msg);
  assert.deepEqual(r, { delivered: false, provider: 'console' });
});

test('unknown provider fails loudly', async () => {
  await assert.rejects(sendMail({ MAIL_PROVIDER: 'carrier-pigeon' }, msg), /Unknown MAIL_PROVIDER/);
});
