export async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export function randomToken(bytes = 32) {
  const a = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// Constant-time comparison of two strings (hash first so lengths match).
export async function safeEqual(a, b) {
  const [ha, hb] = await Promise.all([a, b].map(s =>
    crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(s)))));
  return crypto.subtle.timingSafeEqual(ha, hb);
}

export class HttpError extends Error {
  constructor(status, code, message, extra) {
    super(message || code);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

export const nowIso = (ms = Date.now()) => new Date(ms).toISOString();

export async function readJson(request) {
  const len = Number(request.headers.get('Content-Length') || 0);
  if (len > 32 * 1024) throw new HttpError(413, 'too_large');
  try {
    return await request.json();
  } catch {
    throw new HttpError(400, 'bad_json', 'Body must be JSON');
  }
}
