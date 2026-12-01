// X (Twitter) OAuth 2.0 sign-in: placeholder for phase 2.
//
// Plan: GET /api/auth/x/start -> redirect to X with PKCE; GET /api/auth/x/callback
// exchanges the code, upserts users.x_user_id + display_name (@handle), then
// calls createSession(env, userId, 'x') exactly like the email provider.
// Needs X_CLIENT_ID / X_CLIENT_SECRET secrets and the callback URL registered on X.
export const enabled = false;
