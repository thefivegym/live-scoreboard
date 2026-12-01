// Email Zachary (SIGNUP_ALERT_TO) when a new Pick'em player is created.
// Failures are logged and never thrown: a missed alert must not block sign-up.
import { sendMail } from './mail.js';

const TZ = 'America/Chicago';

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function cleanSubjectName(name) {
  return String(name || 'Unknown').replace(/[\r\n]+/g, ' ').trim() || 'Unknown';
}

export function formatChicago(isoOrNow) {
  const d = isoOrNow ? new Date(isoOrNow) : new Date();
  if (Number.isNaN(d.getTime())) return String(isoOrNow || '');
  return new Intl.DateTimeFormat('en-US', {
    timeZone: TZ,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(d);
}

function newsletterLine(optIn) {
  if (optIn === true || optIn === 1 || optIn === '1') return 'yes';
  if (optIn === false || optIn === 0 || optIn === '0') return 'no';
  return 'unknown';
}

export function alertRecipient(env) {
  return String((env && env.SIGNUP_ALERT_TO) || '').trim();
}

// payload: { displayName, email, signedUpAt, playerCount, newsletterOptIn, test? }
export function signupAlertMessage(payload) {
  const name = cleanSubjectName(payload && payload.displayName);
  const email = String((payload && payload.email) || '').trim() || '(none)';
  const when = formatChicago(payload && payload.signedUpAt);
  const count = Number(payload && payload.playerCount);
  const countLabel = Number.isFinite(count) ? String(count) : 'unknown';
  const opt = newsletterLine(payload && payload.newsletterOptIn);
  const test = !!(payload && payload.test);
  const subject = `${test ? '[Test] ' : ''}New Pick'em sign-up: ${name}`;
  const intro = test
    ? 'This is a test of the Pick\'em sign-up alert. No new player was created.'
    : "A new player signed up for The Pick'em Challenge.";
  const text = [
    intro,
    '',
    `Display name: ${name}`,
    `Email: ${email}`,
    `Signed up: ${when} (${TZ})`,
    `Total players: ${countLabel}`,
    `Newsletter opt-in: ${opt}`,
  ].join('\n');
  const html = [
    `<p>${escapeHtml(intro)}</p>`,
    '<p>',
    `Display name: <strong>${escapeHtml(name)}</strong><br>`,
    `Email: ${escapeHtml(email)}<br>`,
    `Signed up: ${escapeHtml(when)} (${TZ})<br>`,
    `Total players: ${escapeHtml(countLabel)}<br>`,
    `Newsletter opt-in: ${escapeHtml(opt)}`,
    '</p>',
  ].join('');
  return { to: payload && payload.to, subject, text, html };
}

// Never throws. Returns { delivered, messageId?, skipped?, error? }.
export async function deliverSignupAlert(env, payload) {
  const to = alertRecipient(env);
  if (!to) {
    console.log(JSON.stringify({ event: 'signup_alert_skipped', reason: 'no_recipient' }));
    return { delivered: false, skipped: 'no_recipient' };
  }
  try {
    const msg = signupAlertMessage({ ...payload, to });
    const sent = await sendMail(env, msg);
    console.log(JSON.stringify({
      event: 'signup_alert_sent',
      messageId: sent.messageId || null,
      test: !!(payload && payload.test),
    }));
    return { delivered: !!sent.delivered, provider: sent.provider, messageId: sent.messageId || null };
  } catch (err) {
    console.error(JSON.stringify({ event: 'signup_alert_error', message: String(err && err.message) }));
    return { delivered: false, error: 'send_failed' };
  }
}

// Count players and send in the background. Safe if ctx is missing.
export function queueSignupAlert(env, ctx, payload) {
  const task = (async () => {
    try {
      let playerCount = payload && payload.playerCount;
      if (playerCount == null && env && env.DB) {
        const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first();
        playerCount = Number(row && row.n) || 0;
      }
      await deliverSignupAlert(env, { ...payload, playerCount });
    } catch (err) {
      console.error(JSON.stringify({ event: 'signup_alert_error', message: String(err && err.message) }));
    }
  })();
  if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(task);
  return task;
}
