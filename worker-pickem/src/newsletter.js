// Optional subscribe to The Five That Score Weekly after a verified sign-in.
//
// The newsletter is a sibling Worker (`five-newsletter`) at
// https://api.thefivethatscore.com. Its public POST /subscribe is the
// scoreboard form: double opt-in, and it will re-add someone who
// unsubscribed once they confirm again. We do not call that from Pick'em.
//
// After the magic link is verified (email already confirmed) we POST
// /admin/subscribe-confirmed with secret NEWSLETTER_ADMIN_TOKEN (the
// five-newsletter ADMIN_TOKEN). That endpoint confirms immediately and
// leaves unsubscribed addresses alone. See docs/newsletter-opt-in.md.
import { nowIso } from './util.js';

export const NEWSLETTER_DEFAULT_URL = 'https://api.thefivethatscore.com';
export const TERMINAL_STATUSES = new Set([
  'subscribed',
  'already_subscribed',
  'skipped_unsubscribed',
]);

export function wantNewsletterOptIn(body) {
  return !!(body && body.newsletterOptIn === true);
}

export function newsletterBaseUrl(env) {
  return String(env?.NEWSLETTER_URL || NEWSLETTER_DEFAULT_URL).replace(/\/+$/, '');
}

export function shouldAttemptSubscribe(user) {
  if (!user || !user.email) return false;
  if (!Number(user.newsletter_opt_in)) return false;
  return !TERMINAL_STATUSES.has(String(user.newsletter_subscribe_status || ''));
}

function mapSubscribeResponse(res, data) {
  const skipped = data.status === 'skipped_unsubscribed' || data.skipped === 'unsubscribed';
  if (skipped) return { ok: true, status: 'skipped_unsubscribed' };
  if (data.status === 'already_subscribed') return { ok: true, status: 'already_subscribed' };
  if (res.ok && (data.ok || data.status === 'subscribed')) return { ok: true, status: 'subscribed' };
  if (res.status === 401 || res.status === 403) return { ok: false, status: 'failed', error: 'unauthorized' };
  return { ok: false, status: 'failed', error: data.error || `http_${res.status}` };
}

// Never throws: a newsletter hiccup must not block sign-in.
export async function subscribeConfirmed(env, email, { fetchImpl = fetch, timeoutMs = 5000 } = {}) {
  if (!env?.NEWSLETTER_ADMIN_TOKEN) {
    return { ok: false, status: 'pending_secret', error: 'missing_secret' };
  }
  const url = `${newsletterBaseUrl(env)}/admin/subscribe-confirmed`;
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.NEWSLETTER_ADMIN_TOKEN}`,
      },
      body: JSON.stringify({ email, source: 'pickem' }),
      signal: ac.signal,
    });
    const data = await res.json().catch(() => ({}));
    return mapSubscribeResponse(res, data);
  } catch (err) {
    const aborted = err && (err.name === 'AbortError' || /aborted/i.test(String(err)));
    return { ok: false, status: 'failed', error: aborted ? 'timeout' : 'network' };
  } finally {
    clearTimeout(timer);
  }
}

export async function persistConsent(env, user, now) {
  if (Number(user.newsletter_opt_in)) return user;
  await env.DB.prepare(
    `UPDATE users SET newsletter_opt_in = 1,
        newsletter_opt_in_at = COALESCE(newsletter_opt_in_at, ?),
        newsletter_subscribe_status = CASE
          WHEN newsletter_subscribe_status IS NULL OR newsletter_subscribe_status = '' THEN 'pending'
          ELSE newsletter_subscribe_status
        END
      WHERE id = ?`,
  ).bind(now, user.id).run();
  return {
    ...user,
    newsletter_opt_in: 1,
    newsletter_opt_in_at: user.newsletter_opt_in_at || now,
    newsletter_subscribe_status: user.newsletter_subscribe_status || 'pending',
  };
}

// Record an explicit opt-in (first time only) and, if needed, call the
// newsletter Worker. Safe to call on every verified sign-in.
export async function applyNewsletterOptIn(env, user, optedInNow, opts = {}) {
  try {
    const now = opts.now || nowIso();
    let u = user;
    if (optedInNow) u = await persistConsent(env, u, now);
    if (!shouldAttemptSubscribe(u)) return u;
    const result = await subscribeConfirmed(env, u.email, opts);
    const subscribedAt = (result.status === 'subscribed' || result.status === 'already_subscribed') ? now : null;
    await env.DB.prepare(
      'UPDATE users SET newsletter_subscribe_status = ?, newsletter_subscribed_at = COALESCE(?, newsletter_subscribed_at) WHERE id = ?',
    ).bind(result.status, subscribedAt, u.id).run();
    return {
      ...u,
      newsletter_subscribe_status: result.status,
      newsletter_subscribed_at: subscribedAt || u.newsletter_subscribed_at,
    };
  } catch {
    return user;
  }
}
