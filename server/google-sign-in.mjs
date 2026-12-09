import { createHash, randomBytes, randomUUID } from 'node:crypto';

function resolveOrigin(req, fallbackOrigin, allowDynamicOrigin) {
  if (!allowDynamicOrigin) return fallbackOrigin;
  const host = req.get('x-forwarded-host')?.split(',')[0].trim() || req.get('host');
  const proto = req.get('x-forwarded-proto')?.split(',')[0].trim() || req.protocol;
  return host ? `${proto}://${host}` : fallbackOrigin;
}

function escapeJsonForScript(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

function popupReply(res, payload, fallbackHref) {
  const serialized = escapeJsonForScript(payload);
  const safeHref = escapeJsonForScript(fallbackHref);
  res.type('html').send(
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Google sign-in</title></head><body>' +
    '<p>' + (payload.ok ? 'Signed in. Returning to your workspace…' : 'Could not complete Google sign-in. Returning to sign-in…') + '</p>' +
    '<script>' +
    'try {' +
    '  if (window.opener) {' +
    '    window.opener.postMessage(' + serialized + ', "*");' +
    '    window.close();' +
    '  } else {' +
    '    window.location.replace(' + safeHref + ');' +
    '  }' +
    '} catch (_) { window.location.replace(' + safeHref + '); }' +
    '</script>' +
    '</body></html>',
  );
}

export function mountGoogleSignIn({ app, db, origin, basePath = '', secureCookies, allowDynamicOrigin = false, config, issueSession, encodePassword, fetcher = fetch }) {
  const base = '/api/auth/google';
  const cookieName = 'scribeops_google_flow';
  const defaultCallback = new URL(basePath + base + '/callback', origin).href;
  const cookie = { httpOnly: true, secure: secureCookies, sameSite: 'lax', path: basePath + base + '/callback' };
  const pendingFlows = new Map();
  const handoffs = new Map();

  function pruneMaps() {
    const now = Date.now();
    for (const [k, v] of pendingFlows) if (v.expiresAt <= now) pendingFlows.delete(k);
    for (const [k, v] of handoffs) if (v.expiresAt <= now) handoffs.delete(k);
    while (pendingFlows.size > 1000) pendingFlows.delete(pendingFlows.keys().next().value);
    while (handoffs.size > 1000) handoffs.delete(handoffs.keys().next().value);
  }

  app.get(base, (req, res) => {
    const reqOrigin = process.env.APP_URL || resolveOrigin(req, origin, allowDynamicOrigin);
    const callbackUrl = new URL(basePath + base + '/callback', reqOrigin).href;
    res.json({ available: Boolean(config), callbackUrl });
  });
  if (!config) return;

  app.get(base + '/url', (req, res) => {
    pruneMaps();
    const mode = req.query.mode === 'signup' ? 'signup' : 'signin';
    const workspaceName = typeof req.query.workspace === 'string' ? req.query.workspace.trim().slice(0, 120) : '';
    if (mode === 'signup' && req.query.acceptTerms !== '1') {
      return res.status(400).json({ error: 'Agree to the Terms and Privacy Policy before creating a workspace with Google.' });
    }
    const reqOrigin = process.env.APP_URL || resolveOrigin(req, origin, allowDynamicOrigin);
    const redirectUri = new URL(basePath + base + '/callback', reqOrigin).href;
    const state = randomBytes(32).toString('base64url');
    const verifier = randomBytes(48).toString('base64url');
    pendingFlows.set(state, {
      verifier,
      mode,
      workspaceName,
      redirectUri,
      popup: true,
      expiresAt: Date.now() + 10 * 60 * 1000,
    });
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: mode === 'signup' ? 'openid email profile' : 'openid email',
      prompt: 'select_account',
      state,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
    });
    res.json({ url: url.href });
  });

  app.get(base + '/start', (_req, res) => {
    const state = randomBytes(32).toString('base64url');
    const verifier = randomBytes(48).toString('base64url');
    res.cookie(cookieName, state + '.' + verifier, { ...cookie, maxAge: 10 * 60 * 1000 });
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search = new URLSearchParams({
      client_id: config.clientId, redirect_uri: defaultCallback, response_type: 'code', scope: 'openid email',
      state, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
    });
    res.redirect(url.href);
  });

  app.post(base + '/complete', async (req, res) => {
    pruneMaps();
    const handoff = typeof req.body?.handoff === 'string' ? req.body.handoff : '';
    const entry = handoffs.get(handoff);
    handoffs.delete(handoff);
    if (!entry || entry.expiresAt <= Date.now()) {
      return res.status(401).json({ error: 'Google sign-in expired. Please try again.' });
    }
    await issueSession(req, res, entry.accountId);
    return res.json({ ok: true, created: entry.created });
  });

  const handleCallback = async (req, res) => {
    const failure = basePath + '/?workspace=1&google-sign-in=failed';
    res.clearCookie(cookieName, cookie);
    const cookieFlow = req.get('cookie')?.match(/(?:^|;\s*)scribeops_google_flow=([\w-]{43})\.([\w-]{64})(?:;|$)/);
    const { code, state } = req.query;
    const storedFlow = typeof state === 'string' ? pendingFlows.get(state) : undefined;
    if (typeof state === 'string') pendingFlows.delete(state);

    const useCookie = Boolean(cookieFlow && state === cookieFlow[1]);
    const useStored = Boolean(!useCookie && storedFlow && storedFlow.expiresAt > Date.now());
    const flow = useCookie
      ? { verifier: cookieFlow[2], mode: 'signin', workspaceName: '', redirectUri: defaultCallback, popup: false }
      : useStored ? storedFlow : null;

    const failCallback = (message) => flow?.popup
      ? popupReply(res, { type: 'SCRIBEOPS_GOOGLE_AUTH', ok: false, error: message }, failure)
      : res.redirect(failure);

    if (!flow || typeof code !== 'string' || !code || code.length > 4096) {
      return failCallback('Google sign-in could not be verified. Please try again.');
    }

    try {
      const token = await fetcher('https://oauth2.googleapis.com/token', {
        method: 'POST',
        body: new URLSearchParams({
          code, client_id: config.clientId, client_secret: config.clientSecret, redirect_uri: flow.redirectUri,
          grant_type: 'authorization_code', code_verifier: flow.verifier,
        }),
        signal: AbortSignal.timeout(7000),
      });
      if (!token.ok) return failCallback('Google sign-in token exchange failed.');
      const { access_token: accessToken } = await token.json();
      if (typeof accessToken !== 'string' || !accessToken) return failCallback('Missing Google access token.');
      const identity = await fetcher('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { Authorization: 'Bearer ' + accessToken },
        signal: AbortSignal.timeout(7000),
      });
      if (!identity.ok) return failCallback('Could not read your Google profile.');
      const profile = await identity.json();
      const email = typeof profile.email === 'string' ? profile.email.trim().toLowerCase() : '';
      const validDomain = /^[a-z0-9.]+@gmail\.com$/.test(email) || (typeof profile.hd === 'string' && profile.hd.length > 0 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));
      if (profile.email_verified !== true || !validDomain) {
        return failCallback('Use a verified Gmail or Google Workspace account.');
      }

      let accountId = '';
      let created = false;
      if (flow.mode === 'signup') {
        const [existing] = await db.execute(
          'SELECT a.id, v.verified_at IS NOT NULL AS emailVerified FROM accounts a LEFT JOIN email_verifications v ON v.account_id=a.id WHERE a.email=?',
          [email],
        );
        if (existing.length) {
          if (!existing[0].emailVerified) {
            return failCallback('An account with this email already exists. Sign in with your password and verify your email first.');
          }
          accountId = existing[0].id;
        } else if (typeof encodePassword === 'function' && typeof db.getConnection === 'function') {
          const passwordHash = await encodePassword(randomBytes(32).toString('base64url'));
          const displayName = (typeof profile.name === 'string' && profile.name.trim().slice(0, 120)) || email.split('@')[0].slice(0, 120);
          const workspaceTitle = flow.workspaceName || `${displayName}'s Workspace`.slice(0, 120);
          const connection = await db.getConnection();
          accountId = randomUUID();
          const workspaceId = randomUUID();
          try {
            await connection.beginTransaction();
            await connection.execute('INSERT INTO accounts (id, email, password_hash) VALUES (?, ?, ?)', [accountId, email, passwordHash]);
            await connection.execute('INSERT INTO account_details (account_id, display_name) VALUES (?, ?)', [accountId, displayName]);
            await connection.execute('INSERT INTO email_verifications (account_id, verified_at) VALUES (?, UTC_TIMESTAMP())', [accountId]);
            await connection.execute('INSERT INTO workspaces (id, name, memory) VALUES (?, ?, ?)', [workspaceId, workspaceTitle, '']);
            await connection.execute('INSERT INTO memberships VALUES (?, ?, ?)', [accountId, workspaceId, 'owner']);
            await connection.commit();
            created = true;
          } catch (err) {
            await connection.rollback();
            throw err;
          } finally {
            connection.release();
          }
        } else {
          return failCallback('Account creation with Google is unavailable.');
        }
      } else {
        // Legacy and sign-in mode: ScribeOps must already have a verified matching account.
        const [accounts] = await db.execute(
          'SELECT a.id FROM accounts a JOIN email_verifications v ON v.account_id=a.id WHERE a.email=? AND v.verified_at IS NOT NULL',
          [email],
        );
        if (!accounts.length) {
          return failCallback('No ScribeOps workspace was found for this Google account yet. Switch to Create a workspace to start free.');
        }
        accountId = accounts[0].id;
      }

      if (flow.popup) {
        pruneMaps();
        const handoff = randomBytes(32).toString('base64url');
        handoffs.set(handoff, { accountId, created, expiresAt: Date.now() + 60_000 });
        return popupReply(res, { type: 'SCRIBEOPS_GOOGLE_AUTH', ok: true, handoff, created }, basePath + '/?workspace=1');
      }
      await issueSession(req, res, accountId);
      return res.redirect(basePath + '/?workspace=1');
    } catch {
      return failCallback('Google sign-in could not be completed. Please try again.');
    }
  };

  app.get([base + '/callback', base + '/callback/'], handleCallback);
}
