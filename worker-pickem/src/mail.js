// Pluggable magic-link mailer. Pick a provider with the MAIL_PROVIDER var.
//
//   resend   (default) Resend HTTPS API. Needs the RESEND_API_KEY secret
//            (`npx wrangler secret put RESEND_API_KEY`) and a sender on a domain
//            verified in Resend (thefivethatscore.com).
//   console  Logs the link with console.log only. Local dev / emergency fallback.
//
// Add another provider by adding a function to PROVIDERS with the same signature.
import { envValue, GAME } from './config.js';
import { HttpError } from './util.js';

export function fromHeader(env) {
  return `${envValue(env, 'MAIL_FROM_NAME')} <${envValue(env, 'MAIL_FROM_EMAIL')}>`;
}

const PROVIDERS = {
  async resend(env, msg) {
    if (!env.RESEND_API_KEY) {
      console.error(JSON.stringify({ event: 'mail_error', provider: 'resend', code: 'missing_api_key' }));
      throw new HttpError(503, 'mail_unavailable', 'Email sign-in is not set up yet. Try again later.');
    }
    const base = String(envValue(env, 'RESEND_API_URL')).replace(/\/+$/, '');
    let res;
    try {
      res = await fetch(`${base}/emails`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: fromHeader(env), to: [msg.to], subject: msg.subject, text: msg.text, html: msg.html }),
      });
    } catch (err) {
      console.error(JSON.stringify({ event: 'mail_error', provider: 'resend', code: 'network', message: String(err && err.message) }));
      throw new HttpError(503, 'mail_unavailable', 'We could not send your sign-in email. Try again later.');
    }
    const body = await res.json().catch(() => ({}));
    if (res.ok) return { delivered: true, provider: 'resend', messageId: body.id || null };

    // Resend error body: { statusCode, name, message }. Never log the API key.
    console.error(JSON.stringify({ event: 'mail_error', provider: 'resend', status: res.status, code: body.name, message: body.message }));
    if (res.status === 429) {
      const quota = body.name === 'daily_quota_exceeded' || body.name === 'monthly_quota_exceeded';
      throw new HttpError(429, 'mail_rate_limited', quota
        ? 'We have hit our sign-in email limit for now. Try again later (the daily limit resets at 6 PM CT).'
        : 'We are sending a lot of sign-in emails right now. Try again in a minute.');
    }
    if (res.status === 400 || res.status === 422) {
      throw new HttpError(400, 'bad_email', 'That email address could not be used. Check it and try again.');
    }
    // 401/403 (key or domain problem), 5xx, anything else: setup/outage on our side.
    throw new HttpError(503, 'mail_unavailable', 'We could not send your sign-in email. Try again later.');
  },

  async console(env, msg) {
    console.log(JSON.stringify({ event: 'magic_link', to: msg.to, link: msg.link }));
    return { delivered: false, provider: 'console' };
  },
};

export function magicLinkMessage(to, link, minutes) {
  const subject = `Your sign-in link for ${GAME.name}`;
  const text = `Tap to sign in to ${GAME.name} from ${GAME.brand}:\n\n${link}\n\nThis link works once and expires in ${minutes} minutes. If you did not ask for it, ignore this email.`;
  const safe = link.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const html = `<p>Tap to sign in to <strong>${GAME.name}</strong> from ${GAME.brand}:</p><p><a href="${safe}">Sign in and make your picks</a></p><p style="color:#6b6880;font-size:13px">This link works once and expires in ${minutes} minutes. If you did not ask for it, ignore this email.</p>`;
  return { to, link, subject, text, html };
}

export async function sendMail(env, msg) {
  const name = String(envValue(env, 'MAIL_PROVIDER')).toLowerCase();
  const provider = PROVIDERS[name];
  if (!provider) throw new Error(`Unknown MAIL_PROVIDER "${name}"`);
  return provider(env, msg);
}
