import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import express from 'express';
import { mountGoogleSignIn } from './google-sign-in.mjs';

test('Google sign-in requires matching state and a verified Gmail account', async t => {
  const app = express();
  let requests = 0;
  let email = 'person@gmail.com';
  let signedIn = '';
  mountGoogleSignIn({
    app, origin: 'https://scribeops.example.test', secureCookies: true,
    config: { clientId: 'test-client', clientSecret: 'test-secret' },
    db: { execute: async (_sql, [address]) => {
      assert.equal(address, 'person@gmail.com');
      return [[{ id: 'account-1' }]];
    } },
    issueSession: async (_req, _res, id) => { signedIn = id; },
    fetcher: async (url, options) => {
      requests++;
      if (url.endsWith('/token')) {
        assert.ok(options.body.get('code_verifier'));
        return Response.json({ access_token: 'test-token' });
      }
      return Response.json({ email, email_verified: true });
    },
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = 'http://127.0.0.1:' + server.address().port + '/api/auth/google';
  const start = await fetch(url + '/start', { redirect: 'manual' });
  const auth = new URL(start.headers.get('location'));
  const cookie = start.headers.get('set-cookie').split(';')[0];
  const callback = state => fetch(url + '/callback?code=test&state=' + state, {
    redirect: 'manual', headers: { Cookie: cookie },
  });
  assert.equal(auth.searchParams.get('code_challenge_method'), 'S256');
  assert.match((await callback('wrong')).headers.get('location'), /failed/);
  assert.equal(requests, 0);
  email = 'person@example.com';
  assert.match((await callback(auth.searchParams.get('state'))).headers.get('location'), /failed/);
  assert.equal(signedIn, '');
  email = 'person@gmail.com';
  assert.equal((await callback(auth.searchParams.get('state'))).headers.get('location'), '/?workspace=1');
  assert.equal(signedIn, 'account-1');
});
