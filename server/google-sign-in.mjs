import { createHash, randomBytes } from 'node:crypto';

export function mountGoogleSignIn({ app, db, origin, basePath = '', secureCookies, config, issueSession, fetcher = fetch }) {
  const base = '/api/auth/google';
  const cookieName = 'scribeops_google_flow';
  const callback = new URL(basePath + base + '/callback', origin).href;
  const cookie = { httpOnly: true, secure: secureCookies, sameSite: 'lax', path: basePath + base + '/callback' };
  const scopes = 'openid email';

  app.get(base, (_req, res) => res.json({ available: Boolean(config) }));
  if (!config) return;

  app.get(base + '/start', (_req, res) => {
    const state = randomBytes(32).toString('base64url');
    const verifier = randomBytes(48).toString('base64url');
    res.cookie(cookieName, state + '.' + verifier, { ...cookie, maxAge: 10 * 60 * 1000 });
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search = new URLSearchParams({
      client_id: config.clientId, redirect_uri: callback, response_type: 'code', scope: scopes,
      state, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
    });
    res.redirect(url.href);
  });

  app.get(base + '/callback', async (req, res) => {
    const failure = basePath + '/?workspace=1&google-sign-in=failed';
    res.clearCookie(cookieName, cookie);
    const flow = req.get('cookie')?.match(/(?:^|;\s*)scribeops_google_flow=([\w-]{43})\.([\w-]{64})(?:;|$)/);
    const { code, state } = req.query;
    if (!flow || state !== flow[1] || typeof code !== 'string' || !code || code.length > 4096) {
      return res.redirect(failure);
    }
    try {
      const token = await fetcher('https://oauth2.googleapis.com/token', {
        method: 'POST',
        body: new URLSearchParams({
          code, client_id: config.clientId, client_secret: config.clientSecret, redirect_uri: callback,
          grant_type: 'authorization_code', code_verifier: flow[2],
        }),
        signal: AbortSignal.timeout(7000),
      });
      if (!token.ok) return res.redirect(failure);
      const { access_token: accessToken } = await token.json();
      if (typeof accessToken !== 'string' || !accessToken) return res.redirect(failure);
      const identity = await fetcher('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { Authorization: 'Bearer ' + accessToken },
        signal: AbortSignal.timeout(7000),
      });
      if (!identity.ok) return res.redirect(failure);
      const profile = await identity.json();
      const email = typeof profile.email === 'string' ? profile.email.toLowerCase() : '';
      // Google can attest ownership of Gmail addresses. ScribeOps must already have verified the same address.
      if (profile.email_verified !== true || !/^[a-z0-9.]+@gmail\.com$/.test(email)) return res.redirect(failure);
      const [accounts] = await db.execute(
        'SELECT a.id FROM accounts a JOIN email_verifications v ON v.account_id=a.id WHERE a.email=? AND v.verified_at IS NOT NULL',
        [email],
      );
      if (!accounts.length) return res.redirect(failure);
      await issueSession(req, res, accounts[0].id);
      return res.redirect(basePath + '/?workspace=1');
    } catch {
      return res.redirect(failure);
    }
  });
}
