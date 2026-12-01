// Pluggable auth. Each provider signs a user in and then calls createSession();
// everything downstream only sees the bearer session, so adding X sign-in later
// is a new provider file plus a route, with no change to picks or scoring.
//
// Sessions are bearer tokens (Authorization: Bearer <token>) kept in the page's
// localStorage instead of a cookie: the page (github.io) and Worker
// (workers.dev) are different sites, and Safari/iOS block third-party cookies.
// Once a custom domain puts both on one site, an HttpOnly cookie can replace this.
import { AUTH, DISPLAY_NAME } from '../config.js';
import { HttpError, nowIso, randomToken, sha256Hex } from '../util.js';
import * as email from './email.js';
import * as x from './x.js';

export const PROVIDERS = { email, x };

export function enabledProviders() {
  return AUTH.providers.filter(p => PROVIDERS[p] && PROVIDERS[p].enabled !== false);
}

export async function createSession(env, userId, provider) {
  const token = randomToken(32);
  const now = Date.now();
  const expires = nowIso(now + AUTH.sessionDays * 86400000);
  await env.DB.prepare('INSERT INTO sessions (id, user_id, provider, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(await sha256Hex(token), userId, provider, nowIso(now), expires, nowIso(now)).run();
  return { token, expiresAt: expires };
}

export function bearer(request) {
  const h = request.headers.get('Authorization') || '';
  const m = /^Bearer\s+([A-Za-z0-9_-]{20,200})$/.exec(h.trim());
  return m ? m[1] : null;
}

export async function currentUser(env, request) {
  const token = bearer(request);
  if (!token) return null;
  const id = await sha256Hex(token);
  const row = await env.DB.prepare(
    `SELECT u.id, u.email, u.display_name, s.expires_at, s.id AS session_id
       FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?`).bind(id).first();
  if (!row || row.expires_at <= nowIso()) return null;
  return row;
}

export async function requireUser(env, request) {
  const u = await currentUser(env, request);
  if (!u) throw new HttpError(401, 'auth_required', 'Sign in to make picks');
  return u;
}

export async function logout(env, request) {
  const token = bearer(request);
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(await sha256Hex(token)).run();
}

export function cleanDisplayName(raw) {
  const s = String(raw || '').trim().replace(/\s+/g, ' ');
  if (s.length < DISPLAY_NAME.min || s.length > DISPLAY_NAME.max || !DISPLAY_NAME.pattern.test(s)) return null;
  if (s.includes('@') && s.indexOf('@') > 0) return null; // looks like an email; keep emails private
  return s;
}

// Find a free display name, suffixing -2, -3 ... on collision.
export async function uniqueDisplayName(env, wanted, exceptUserId = null) {
  for (let i = 1; i < 50; i++) {
    const name = i === 1 ? wanted : `${wanted.slice(0, DISPLAY_NAME.max - 3)}-${i}`;
    const row = await env.DB.prepare('SELECT id FROM users WHERE lower(display_name) = lower(?)').bind(name).first();
    if (!row || row.id === exceptUserId) return name;
  }
  return `${wanted.slice(0, 12)}-${randomToken(3)}`;
}

export function publicUser(u) {
  if (!u) return null;
  const [local, domain] = String(u.email || '').split('@');
  return {
    id: u.id,
    displayName: u.display_name,
    // Only ever returned to the signed-in user themself.
    emailHint: u.email ? `${local.slice(0, 1)}…@${domain}` : null,
  };
}
