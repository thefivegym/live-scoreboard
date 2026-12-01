// Tiny local stand-in for Resend's POST /emails, so the resend provider can be
// exercised end to end without sending mail or using a real key.
//   node scripts/mock-resend.mjs            (listens on :8799)
// Recipients starting with these local parts return Resend-style errors:
//   quota@ -> 429 daily_quota_exceeded, busy@ -> 429 rate_limit_exceeded,
//   invalid@ -> 422 validation_error, unverified@ -> 403 validation_error
// GET /_requests returns every request received (API key redacted).
import http from 'node:http';

const PORT = Number(process.env.PORT || 8799);
const log = [];
const ERRORS = {
  quota: [429, 'daily_quota_exceeded', 'You have reached your daily email sending quota.'],
  busy: [429, 'rate_limit_exceeded', 'Too many requests.'],
  invalid: [422, 'validation_error', 'Invalid `to` field.'],
  unverified: [403, 'validation_error', 'The thefivethatscore.com domain is not verified.'],
};

http.createServer((req, res) => {
  let raw = '';
  req.on('data', c => { raw += c; });
  req.on('end', () => {
    const send = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (req.method === 'GET' && req.url === '/_requests') return send(200, log);
    if (req.method !== 'POST' || req.url !== '/emails') return send(404, { statusCode: 404, name: 'not_found', message: 'nope' });
    const auth = req.headers.authorization || '';
    let body = {};
    try { body = JSON.parse(raw); } catch {}
    log.push({ auth: auth.startsWith('Bearer re_') ? 'Bearer re_***' : auth ? 'Bearer (bad)' : null, body });
    if (!auth.startsWith('Bearer ')) return send(401, { statusCode: 401, name: 'missing_api_key', message: 'Missing API key' });
    const local = String((body.to || [])[0] || '').split('@')[0];
    if (ERRORS[local]) { const [s, name, message] = ERRORS[local]; return send(s, { statusCode: s, name, message }); }
    return send(200, { id: `mock-${log.length}` });
  });
}).listen(PORT, '127.0.0.1', () => console.log(`mock resend on http://127.0.0.1:${PORT}`));
