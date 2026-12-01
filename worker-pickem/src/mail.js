// Pluggable magic-link mailer. Pick a provider with the MAIL_PROVIDER var.
//
//   console  (default) Logs the link with console.log. Local dev only: no email leaves the Worker.
//   resend   Sends through Resend's HTTP API. Needs `wrangler secret put RESEND_API_KEY`
//            and a verified sender domain in MAIL_FROM. (Not configured yet.)
//
// Add another provider by adding a function to PROVIDERS with the same signature.
import { envValue, GAME } from './config.js';

const PROVIDERS = {
  async console(env, msg) {
    console.log(JSON.stringify({ event: 'magic_link', to: msg.to, link: msg.link }));
    return { delivered: false, provider: 'console' };
  },

  async resend(env, msg) {
    if (!env.RESEND_API_KEY) throw new Error('RESEND_API_KEY is not set');
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: envValue(env, 'MAIL_FROM'), to: [msg.to], subject: msg.subject, text: msg.text, html: msg.html }),
    });
    if (!res.ok) throw new Error(`resend: HTTP ${res.status}`);
    return { delivered: true, provider: 'resend' };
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
