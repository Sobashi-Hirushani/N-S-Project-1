import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { createPool } from 'mysql2/promise';
import { PNG } from 'pngjs';
import { createApp } from './app.mjs';

const uri = process.env.SAFETY_TEST_DATABASE_URL;
test('trial limits and read-only access work with payments off', { skip: !uri }, async t => {
  const db = createPool({ uri });
  const origin = 'http://trial.example.test';
  const email = 'trial-' + randomUUID() + '@example.test';
  let workspaceId;
  const server = createApp({ db, origin, secureCookies: false, trialEnabled: true }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    try {
      if (workspaceId) await db.execute('DELETE FROM workspaces WHERE id=?', [workspaceId]);
      await db.execute('DELETE FROM accounts WHERE email=?', [email]);
    } finally { await db.end(); }
  });

  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  let cookie = '';
  const request = (path, method = 'GET', payload) => fetch(base + path, {
    method, headers: { Origin: origin, Cookie: cookie, ...(payload && { 'Content-Type': 'application/json' }) },
    body: payload && JSON.stringify(payload),
  });
  assert.equal((await (await request('/pricing')).json()).paymentsEnabled, false);
  const account = await request('/auth/register', 'POST', { email, workspace: 'Trial test', password: 'A temporary password 27!' });
  assert.equal(account.status, 201);
  cookie = account.headers.get('set-cookie').split(';')[0];
  workspaceId = (await (await request('/workspaces')).json()).workspaces[0].id;
  const path = '/workspaces/' + workspaceId;
  const billing = await (await request(path + '/billing')).json();
  assert.equal(billing.available, false);
  assert.equal(billing.editable, true);
  assert.ok(billing.trialEnds > Date.now());
  const results = await Promise.all(Array.from({ length: 4 }, (_, index) =>
    request(path + '/documents', 'POST', { kind: 'sop', title: 'Trial document ' + index })));
  assert.deepEqual(results.map(response => response.status).sort(), [201, 201, 201, 409]);
  const documentId = (await results.find(response => response.status === 201).json()).id;
  const firstSave = await request(path + '/documents/' + documentId, 'PUT', {
    title: 'Trial document', content: 'Test content', status: 'approved', revision: 0,
  });
  assert.equal(firstSave.status, 200);
  const client = await request(path + '/profiles', 'POST', { label: 'Trial client', type: 'client' });
  assert.equal(client.status, 201);
  const { id: clientId } = await client.json();
  const logoPath = path + '/profiles/' + clientId + '/logo';
  const logo = PNG.sync.write(new PNG({ width: 19, height: 7 }));
  const uploadLogo = () => fetch(base + logoPath, {
    method: 'PUT', headers: { Origin: origin, Cookie: cookie, 'Content-Type': 'image/png' }, body: logo,
  });
  assert.equal((await uploadLogo()).status, 204);
  assert.equal((await request(logoPath)).status, 200);
  const report = await request(path + '/documents', 'POST', { kind: 'report', title: 'Trial client report' });
  assert.equal(report.status, 201);
  const reportPath = path + '/documents/' + (await report.json()).id;
  assert.equal((await request(reportPath + '/report', 'PUT', {
    revision: 0,
    payload: {
      clientId, clientName: '', period: { start: '2026-01-01', end: '2026-01-31' }, comparison: null,
      source: 'Manual entry', comparisonSource: '',
      metrics: [{ metric: 'Clicks', unit: 'count', current: '2', previous: '' }],
    },
  })).status, 200);
  assert.equal((await request(reportPath, 'PUT', {
    title: 'Trial client report', content: 'Test content', status: 'approved', revision: 0,
  })).status, 200);
  const trialPdf = await request(reportPath + '/pdf');
  assert.equal(trialPdf.status, 200);
  assert.doesNotMatch(Buffer.from(await trialPdf.arrayBuffer()).toString('latin1'), /\/Width 19\s+\/Height 7/);
  await db.execute('UPDATE accounts SET created_at=DATE_SUB(UTC_TIMESTAMP(), INTERVAL 8 DAY) WHERE email=?', [email]);
  assert.equal((await (await request(path + '/billing')).json()).editable, false);
  assert.equal((await uploadLogo()).status, 403);
  assert.equal((await request(path + '/documents', 'POST', { kind: 'report', title: 'Expired trial' })).status, 403);
  assert.equal((await request(path + '/documents/' + documentId)).status, 200);
  assert.equal((await request(path + '/documents/' + documentId + '/pdf')).status, 200);
  assert.equal((await request(path + '/documents/' + documentId, 'DELETE')).status, 204);
});
