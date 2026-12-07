import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { test } from 'node:test';
import { createPool } from 'mysql2/promise';
import { createApp } from './app.mjs';

const databaseUrl = process.env.SAFETY_TEST_DATABASE_URL;

test('email ownership, AI quota recovery, and tenant-scoped document pagination', { skip: !databaseUrl }, async (t) => {
  const publicKeyFile = process.env.SAFETY_TEST_DATABASE_KEY;
  const db = createPool({
    uri: databaseUrl,
    connectionLimit: 5,
    ...(publicKeyFile && { serverPublicKey: await readFile(publicKeyFile, 'utf8') }),
  });
  t.after(() => db.end());

  const origin = 'http://127.0.0.1:4173';
  const messages = new Map();
  let drafts = 0;
  const [[budget]] = await db.execute('SELECT attempts FROM gemini_daily_budget WHERE budget_date=UTC_DATE()');
  const priorAttempts = budget?.attempts ?? 0;
  const app = createApp({
    db, origin, secureCookies: false, businessMonthlyAiLimit: 1, geminiDailyLimit: priorAttempts + 2,
    ai: { key: 'test', model: 'test' },
    sendVerification: async ({ email, token }) => { messages.set(email, token); },
    draftFetch: async () => {
      drafts += 1;
      if (drafts === 1) return new Response('', { status: 503 });
      return Response.json({ candidates: [{ content: { parts: [{
        text: JSON.stringify({ sections: [{ heading: 'Review', body: 'Check the workflow.' }] }),
      }] } }] });
    },
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  async function request(path, cookie, body, method = body === undefined ? 'GET' : 'POST') {
    return fetch('http://127.0.0.1:' + server.address().port + '/api' + path, {
      method,
      headers: { origin, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(cookie && { cookie }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  assert.deepEqual(await (await request('/pricing')).json(), { businessMonthlyAiLimit: 1, paymentsEnabled: false });
  const accounts = [];
  try {
    for (const workspace of ['Document owner', 'Separate tenant']) {
      const email = randomUUID() + '@example.test';
      const credentials = { email, password: 'Synthetic test password 123!' };
      const registered = await request('/auth/register', '', { ...credentials, workspace });
      assert.equal(registered.status, 201);
      accounts.push({ email });
      const login = await request('/auth/login', '', credentials);
      assert.equal(login.status, 200);
      const cookie = login.headers.get('set-cookie').split(';')[0];
      const session = await (await request('/workspaces', cookie)).json();
      assert.equal(session.emailVerified, false);
      Object.assign(accounts.at(-1), { cookie, id: session.workspaces[0].id });
    }
    const [owner, outsider] = accounts;
    const path = '/workspaces/' + owner.id;
    const ai = { kind: 'sop', useAi: true, brief: 'Review the process.' };
    assert.equal((await request(path + '/drafting', owner.cookie, ai)).status, 403);
    assert.equal((await request(path + '/drafting', owner.cookie, { ...ai, useAi: false })).status, 200);
    assert.equal((await request('/auth/email-verification', owner.cookie, {})).status, 204);
    const code = { token: messages.get(owner.email) };
    const confirm = '/auth/email-verification/confirm';
    assert.equal((await request(confirm, outsider.cookie, code)).status, 400);
    assert.equal((await request(confirm, owner.cookie, code)).status, 204);
    assert.equal((await request(confirm, owner.cookie, code)).status, 400);
    assert.equal((await (await request('/workspaces', owner.cookie)).json()).emailVerified, true);
    const privacy = '/auth/privacy';
    assert.equal((await request(privacy, owner.cookie, { allowGemini: false }, 'PUT')).status, 200);
    assert.deepEqual(await (await request(path + '/drafting', owner.cookie)).json(), { ai: false });
    assert.equal((await request(path + '/drafting', owner.cookie, ai)).status, 403);
    assert.equal((await request(privacy, owner.cookie, { allowGemini: true }, 'PUT')).status, 200);


    assert.equal((await request(path + '/drafting', owner.cookie, ai)).status, 502);
    const outcomes = await Promise.all([
      request(path + '/drafting', owner.cookie, ai),
      request(path + '/drafting', owner.cookie, { ...ai, kind: 'report' }),
    ]);
    assert.deepEqual(outcomes.map((result) => result.status).sort(), [200, 429]);
    assert.equal(drafts, 2);
    const [[currentBudget]] = await db.execute('SELECT attempts FROM gemini_daily_budget WHERE budget_date=UTC_DATE()');
    assert.equal(currentBudget.attempts, priorAttempts + 2);
    const billing = await (await request(path + '/billing', owner.cookie)).json();
    assert.deepEqual(billing.usage.counters.find(({ key }) => key === 'ai'), { key: 'ai', used: 1, limit: 1 });
    assert.equal((await request('/auth/email-verification', outsider.cookie, {})).status, 204);
    assert.equal((await request(confirm, outsider.cookie, { token: messages.get(outsider.email) })).status, 204);
    const capacity = await request('/workspaces/' + outsider.id + '/drafting', outsider.cookie, ai);
    assert.equal(capacity.status, 429);
    assert.match((await capacity.json()).error, /daily Gemini limit/);
    assert.equal(drafts, 2);

    for (let index = 0; index < 26; index += 1) {
      await db.execute('INSERT INTO documents (id, workspace_id, kind, title, content) VALUES (?, ?, ?, ?, ?)',
        [randomUUID(), owner.id, 'report', 'Budget % ' + index, '']);
    }
    const page = async (query) => (await request(path + query, owner.cookie)).json();
    assert.equal((await page('?kind=report&status=draft&search=%25')).documentPage.hasNext, true);
    assert.equal((await page('?page=2')).documents.length, 1);
    assert.equal((await page('?kind=sop')).documents.length, 0);
    assert.equal((await request(path + '?search=Budget', outsider.cookie)).status, 404);
    assert.equal((await request(path + '?page=0', owner.cookie)).status, 400);
  } finally {
    for (const { id, email } of accounts) {
      if (id) await db.execute('DELETE FROM workspaces WHERE id=?', [id]);
      await db.execute('DELETE FROM accounts WHERE email=?', [email]);
    }
  }
});
