// Email magic-link sign-in (MVP auth provider).
import { queueSignupAlert } from '../signup-alert.js';
import { applyNewsletterOptIn, wantNewsletterOptIn } from '../newsletter.js';
import { HttpError, nowIso, randomToken, sha256Hex } from '../util.js';
import { cleanDisplayName, createSession, uniqueDisplayName } from './index.js';

export const enabled = true;
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[A-Za-z]{2,}$/;

// POST /api/auth/email/start { email, displayName, newsletterOptIn? }
// Username (the public display name) + email, no password, no emails to the player.
// New username + email creates the player and signs them in. An existing email
// signs in only when the username matches that player's display name.
export async function start(env, request, body, ctx) {
  const email = String(body.email || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw new HttpError(400, 'bad_email', 'Enter a valid email address');
  const username = cleanDisplayName(body.displayName || body.username);
  if (!username) throw new HttpError(400, 'bad_display_name', 'Username: 2–24 letters, numbers, spaces, . _ - (no email addresses)');
  // Only an explicit true counts; the sign-in checkbox is off by default.
  const newsletterOptIn = wantNewsletterOptIn(body) ? 1 : 0;
  const now = nowIso();

  let user = await env.DB.prepare(
    'SELECT id, email, display_name, newsletter_opt_in, newsletter_opt_in_at, newsletter_subscribe_status, newsletter_subscribed_at FROM users WHERE email = ?',
  ).bind(email).first();
  let created = false;
  if (user) {
    if (String(user.display_name).toLowerCase() !== username.toLowerCase()) {
      throw new HttpError(401, 'no_match', "That username and email don't match.");
    }
    await env.DB.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').bind(now, user.id).run();
  } else {
    const taken = await env.DB.prepare('SELECT id FROM users WHERE lower(display_name) = lower(?)').bind(username).first();
    if (taken) throw new HttpError(409, 'username_taken', 'That username is already taken. Try another.');
    user = { id: crypto.randomUUID(), email, display_name: username, newsletter_opt_in: 0 };
    await env.DB.prepare('INSERT INTO users (id, email, display_name, created_at, last_login_at) VALUES (?, ?, ?, ?, ?)')
      .bind(user.id, user.email, user.display_name, now, now).run();
    created = true;
  }
  // Newsletter checkbox: subscribe quietly (no email to the player); never unsubscribe.
  user = await applyNewsletterOptIn(env, user, newsletterOptIn === 1);
  if (created) {
    // Background only: a failed or slow alert must not break or delay sign-in.
    queueSignupAlert(env, ctx, {
      displayName: user.display_name,
      email: user.email,
      signedUpAt: now,
      newsletterOptIn: newsletterOptIn === 1,
    });
  }
  const session = await createSession(env, user.id, 'email');
  return { user, session };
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
