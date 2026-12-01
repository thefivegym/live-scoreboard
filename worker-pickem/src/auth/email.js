// Email magic-link sign-in (MVP auth provider).
import { AUTH, envValue } from '../config.js';
import { magicLinkMessage, sendMail } from '../mail.js';
import { queueSignupAlert } from '../signup-alert.js';
import { applyNewsletterOptIn, wantNewsletterOptIn } from '../newsletter.js';
import { HttpError, nowIso, randomToken, sha256Hex } from '../util.js';
import { cleanDisplayName, createSession, uniqueDisplayName } from './index.js';

export const enabled = true;
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[A-Za-z]{2,}$/;

function isLocalRequest(request) {
  const host = new URL(request.url).hostname;
  return host === 'localhost' || host === '127.0.0.1';
}

// POST /api/auth/email/start { email, displayName?, newsletterOptIn? }
export async function start(env, request, body) {
  const email = String(body.email || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw new HttpError(400, 'bad_email', 'Enter a valid email address');
  let displayName = null;
  if (body.displayName) {
    displayName = cleanDisplayName(body.displayName);
    if (!displayName) throw new HttpError(400, 'bad_display_name', 'Display name: 2–24 letters, numbers, spaces, . _ - (no email addresses)');
  }
  // Only an explicit true counts; the sign-in checkbox is off by default.
  const newsletterOptIn = wantNewsletterOptIn(body) ? 1 : 0;

  const hourAgo = nowIso(Date.now() - 3600000);
  const recent = await env.DB.prepare('SELECT COUNT(*) AS n FROM magic_tokens WHERE email = ? AND created_at > ?').bind(email, hourAgo).first();
  if (recent && recent.n >= AUTH.magicPerHour) throw new HttpError(429, 'rate_limited', 'Too many sign-in links. Try again in an hour.');

  const token = randomToken(32);
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM magic_tokens WHERE expires_at < ?').bind(nowIso(now - 86400000)),
    env.DB.prepare('INSERT INTO magic_tokens (token_hash, email, display_name, created_at, expires_at, newsletter_opt_in) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(await sha256Hex(token), email, displayName, nowIso(now), nowIso(now + AUTH.magicLinkMinutes * 60000), newsletterOptIn),
  ]);

  const page = new URL(String(envValue(env, 'PICKEM_URL')));
  page.searchParams.set('login', token);
  const link = page.toString();
  const sent = await sendMail(env, magicLinkMessage(email, link, AUTH.magicLinkMinutes));

  const out = { ok: true, sent: sent.delivered, provider: sent.provider };
  // Local testing aid only: echo the link when DEV_RETURN_MAGIC_LINK=1 and the
  // request is to localhost. Never honored on workers.dev.
  if (env.DEV_RETURN_MAGIC_LINK === '1' && isLocalRequest(request)) out.devLink = link;
  return out;
}

// POST /api/auth/email/verify { token }
export async function verify(env, request, body, ctx) {
  const token = String(body.token || '');
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(token)) throw new HttpError(400, 'bad_token', 'That sign-in link is not valid');
  const hash = await sha256Hex(token);
  const now = nowIso();
  // Single-use: the UPDATE only succeeds for an unused, unexpired token.
  const claimed = await env.DB.prepare(
    'UPDATE magic_tokens SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ? RETURNING email, display_name, newsletter_opt_in')
    .bind(now, hash, now).first();
  if (!claimed) throw new HttpError(400, 'expired_token', 'That sign-in link has expired or was already used. Request a new one.');

  let user = await env.DB.prepare(
    'SELECT id, email, display_name, newsletter_opt_in, newsletter_opt_in_at, newsletter_subscribe_status, newsletter_subscribed_at FROM users WHERE email = ?',
  ).bind(claimed.email).first();
  let created = false;
  if (!user) {
    const base = claimed.display_name || `fan-${randomToken(3).toLowerCase().replace(/[^a-z0-9]/g, 'x')}`;
    const name = await uniqueDisplayName(env, base);
    user = { id: crypto.randomUUID(), email: claimed.email, display_name: name, newsletter_opt_in: 0 };
    await env.DB.prepare('INSERT INTO users (id, email, display_name, created_at, last_login_at) VALUES (?, ?, ?, ?, ?)')
      .bind(user.id, user.email, user.display_name, now, now).run();
    created = true;
  } else {
    await env.DB.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').bind(now, user.id).run();
  }
  // Consent is stored on the magic-link token so the checkbox state survives
  // the email hop. Subscribe only after this verified click; never unsubscribe
  // or resubscribe from a later sign-in that leaves the box unchecked.
  user = await applyNewsletterOptIn(env, user, Number(claimed.newsletter_opt_in) === 1);
  if (created) {
    // Background only: a failed or slow alert must not break or delay sign-in.
    queueSignupAlert(env, ctx, {
      displayName: user.display_name,
      email: user.email,
      signedUpAt: now,
      newsletterOptIn: Number(claimed.newsletter_opt_in) === 1,
    });
  }
  const session = await createSession(env, user.id, 'email');
  return { user, session };
}
