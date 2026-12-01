# Newsletter opt-in from Pick'em sign-in

The scoreboard signup band (`newsletter.js`) posts to the public newsletter
Worker, **five-newsletter**, at `https://api.thefivethatscore.com/subscribe`:

```json
{ "email": "fan@example.com", "website": "", "source": "scoreboard" }
```

That public endpoint is a **double opt-in** form: it stores the address as
`pending` and emails a confirmation link. It also **re-adds someone who
unsubscribed** once they confirm again (the scoreboard form is how they
sign back up). Because of those two behaviors, Pick'em does not call
`/subscribe`.

Instead, after the magic-link email is verified (so the address is already
confirmed), the Pick'em Worker posts to a new admin endpoint:

```
POST https://api.thefivethatscore.com/admin/subscribe-confirmed
Authorization: Bearer $NEWSLETTER_ADMIN_TOKEN
Content-Type: application/json

{ "email": "fan@example.com", "source": "pickem" }
```

| Response `status` | Meaning |
|---|---|
| `subscribed` | New or previously pending address, now confirmed. No confirmation email. |
| `already_subscribed` | Already confirmed. No change. |
| `skipped_unsubscribed` | Previously unsubscribed. **Left unsubscribed.** |

`NEWSLETTER_ADMIN_TOKEN` is the same value as the five-newsletter Worker
secret `ADMIN_TOKEN` (not the Pick'em `ADMIN_TOKEN`). Set it on
`live-scoreboard-pickem` with `npx wrangler secret put NEWSLETTER_ADMIN_TOKEN`.
Until it is set, consent is still stored on `users` (`newsletter_opt_in`,
`newsletter_opt_in_at`) with `newsletter_subscribe_status = pending_secret`,
and the next successful sign-in retries the call.

This endpoint is **not deployed yet**. Add the handler below to
`five-newsletter` (`src/worker.js`) and deploy that Worker before (or with)
the Pick'em Worker change. The public `/subscribe` path is unchanged.

## Patch for `five-newsletter` (`src/worker.js`)

Add the handler next to the other admin routes, and register it in `fetch`:

```js
async function handleAdminSubscribeConfirmed(request, env) {
  if (!(await requireAdmin(request, env))) return json({ ok: false, error: 'unauthorized' }, 401);
  const body = await readBody(request);
  const email = normalizeEmail(body?.email);
  if (!email) return json({ ok: false, error: 'invalid_email', message: 'Please enter a valid email address.' }, 400);
  const source = String(body?.source || 'pickem').slice(0, 64);
  const existing = await env.DB.prepare('SELECT id, status FROM subscribers WHERE email = ?').bind(email).first();
  if (existing && existing.status === 'confirmed') {
    return json({ ok: true, status: 'already_subscribed' });
  }
  if (existing && existing.status === 'unsubscribed') {
    log('subscribe_confirmed_skipped_unsubscribed', { source });
    return json({ ok: true, status: 'skipped_unsubscribed' });
  }
  const now = nowIso();
  if (existing) {
    await env.DB.prepare("UPDATE subscribers SET status = 'confirmed', confirmed_at = ?, source = ? WHERE id = ?")
      .bind(now, source, existing.id).run();
  } else {
    const token = randomHex(24);
    await env.DB.prepare("INSERT INTO subscribers (email, status, token, source, created_at, confirmed_at) VALUES (?, 'confirmed', ?, ?, ?, ?)")
      .bind(email, token, source, now, now).run();
  }
  log('subscribe_confirmed_admin', { source });
  return json({ ok: true, status: 'subscribed' });
}
```

In the `fetch` router, with the other `/issues` admin routes:

```js
if (path === '/admin/subscribe-confirmed' && method === 'POST') return await handleAdminSubscribeConfirmed(request, env);
```

No new newsletter-Worker secrets are required; it reuses `ADMIN_TOKEN`.
