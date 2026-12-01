// Pluggable magic-link mailer. Pick a provider with the MAIL_PROVIDER var.
//
//   cloudflare (default) Cloudflare Email Service via the `EMAIL` send_email binding
//              (wrangler.jsonc). No API key. The sender domain must be onboarded to
//              Email Sending, and sending to arbitrary recipients needs the Workers
//              Paid plan (Workers Free only delivers to verified destination addresses).
//              Under `wrangler dev` the binding is simulated: the email is logged and
//              saved to a local file, not sent.
//   console    Logs the link with console.log only. Local dev / emergency fallback.
//
// Add another provider by adding a function to PROVIDERS with the same signature.
import { envValue, GAME } from './config.js';
import { HttpError } from './util.js';

const PROVIDERS = {
  async cloudflare(env, msg) {
    if (!env.EMAIL || typeof env.EMAIL.send !== 'function') {
      throw new HttpError(503, 'mail_unavailable', 'Email sign-in is not set up yet. Try again later.');
    }
    try {
      const res = await env.EMAIL.send({
        to: msg.to,
        from: { email: envValue(env, 'MAIL_FROM_EMAIL'), name: envValue(env, 'MAIL_FROM_NAME') },
        subject: msg.subject,
        text: msg.text,
        html: msg.html,
      });
      return { delivered: true, provider: 'cloudflare', messageId: res && res.messageId };
    } catch (err) {
      const code = err && err.code;
      console.error(JSON.stringify({ event: 'mail_error', provider: 'cloudflare', code, message: String(err && err.message) }));
      if (code === 'E_RATE_LIMIT_EXCEEDED' || code === 'E_DAILY_LIMIT_EXCEEDED') {
        throw new HttpError(429, 'mail_rate_limited', 'We are sending a lot of sign-in emails right now. Try again in a few minutes.');
      }
      if (code === 'E_VALIDATION_ERROR' || err instanceof TypeError) {
        throw new HttpError(400, 'bad_email', 'That email address could not be used. Check it and try again.');
      }
      // E_SENDER_DOMAIN_NOT_AVAILABLE, E_SENDER_NOT_VERIFIED, E_RECIPIENT_NOT_ALLOWED
      // (Workers Free plan + unverified recipient), and anything else: setup problem.
      throw new HttpError(503, 'mail_unavailable', 'We could not send your sign-in email. Try again later.');
    }
  },

  async console(env, msg) {
    console.log(JSON.stringify({ event: 'magic_link', to: msg.to, link: msg.link }));
    return { delivered: false, provider: 'console' };
  },
};

export function magicLinkMessage(to, link, minutes) {
  const subject = `Your ${GAME.name} sign-in link`;
  const text = `Tap to sign in to ${GAME.brand} ${GAME.name}:\n\n${link}\n\nThis link works once and expires in ${minutes} minutes. If you did not ask for it, ignore this email.`;
  const safe = link.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const html = `<p>Tap to sign in to <strong>${GAME.brand} ${GAME.name}</strong>:</p><p><a href="${safe}">Sign in and make your picks</a></p><p style="color:#6b6880;font-size:13px">This link works once and expires in ${minutes} minutes. If you did not ask for it, ignore this email.</p>`;
  return { to, link, subject, text, html };
}

export async function sendMail(env, msg) {
  const name = String(envValue(env, 'MAIL_PROVIDER')).toLowerCase();
  const provider = PROVIDERS[name];
  if (!provider) throw new Error(`Unknown MAIL_PROVIDER "${name}"`);
  return provider(env, msg);
}
