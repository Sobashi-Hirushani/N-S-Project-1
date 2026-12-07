import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createPool } from 'mysql2/promise';
import { readFile } from 'node:fs/promises';
import { createApp } from './app.mjs';
import { verifyPaddleSignature } from './billing.mjs';

const secret = 'local-test-webhook-secret';
function signature(body, time = Date.now()) {
  const ts = Math.floor(time / 1000);
  return 'ts=' + ts + ';h1=' + createHmac('sha256', secret).update(ts + ':' + body).digest('hex');
}

test('signature checks reject changed bodies and expired timestamps', () => {
  const body = '{"event_type":"subscription.updated"}';
  assert.equal(verifyPaddleSignature(Buffer.from(body), signature(body), secret), true);
  assert.equal(verifyPaddleSignature(Buffer.from(body + ' '), signature(body), secret), false);
  assert.equal(verifyPaddleSignature(Buffer.from(body), signature(body, Date.now() - 60000), secret), false);
});

test('checkout, subscription updates, stale event handling and portal use real MySQL', {
  skip: !process.env.BILLING_TEST_DATABASE_URL,
}, async () => {
  const { BILLING_TEST_DATABASE_URL, DATABASE_SERVER_KEY_FILE } = process.env;
  const db = createPool({
    uri: BILLING_TEST_DATABASE_URL,
    ...(DATABASE_SERVER_KEY_FILE && { serverPublicKey: await readFile(DATABASE_SERVER_KEY_FILE, 'utf8') }),
  });
  const origin = 'http://127.0.0.1';
  const price = 'pri_' + '1'.repeat(26);
  const txn = 'txn_' + '2'.repeat(26);
  const sub = 'sub_' + '3'.repeat(26);
  const ctm = 'ctm_' + '4'.repeat(26);
  let checkoutRef;
  let recoveryCode;
  let verificationCode;
  let creations = 0;
  let checkoutState = 'draft';
  const app = createApp({
    db, origin, secureCookies: false,
    async sendVerification({ token }) { verificationCode = token; },
    async sendReset({ token }) { recoveryCode = token; },
    paddleConfig: { mode: 'sandbox', apiKey: 'local-only', secret, clientToken: 'test_mock', priceIds: {
      starter: price, professional: 'pri_' + '5'.repeat(26), business: 'pri_' + '6'.repeat(26),
    } },
    async paddleFetch(url, options) {
      assert.match(url, /^https:\/\/sandbox-api\.paddle\.com\//);
      if (url.endsWith('/prices/' + price)) return Response.json({ data: {
        unit_price: { amount: '1900', currency_code: 'USD' },
        billing_cycle: { interval: 'month', frequency: 1 }, status: 'active',
      } });
      if (url.endsWith('/transactions')) {
        creations += 1;
        const body = JSON.parse(options.body);
        checkoutRef = body.custom_data.checkout_ref;
        assert.deepEqual(body.items, [{ price_id: price, quantity: 1 }]);
        return Response.json({ data: { id: txn } });
      }
      if (url.endsWith('/transactions/' + txn)) return Response.json({ data: {
        id: txn, status: checkoutState, custom_data: { checkout_ref: checkoutRef },
      } });
      assert.ok(url.endsWith('/customers/' + ctm + '/portal-sessions'));
      return Response.json({ data: { urls: { general: { overview: 'https://customer-portal.paddle.com/example' } } } });
    },
  });
  const server = app.listen(0, '127.0.0.1');
  const email = randomUUID() + '@example.test';
  await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
  const base = 'http://127.0.0.1:' + server.address().port;
  let cookie;
  const read = (path) => fetch(base + path, { headers: { Cookie: cookie } });
  const write = (path, body) => fetch(base + path, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }) },
    body: JSON.stringify(body),
  });
  let id;
  try {
    const created = await write('/api/auth/register', { email, password: 'Disposable test password', workspace: 'Billing Test' });
    assert.equal(created.status, 201);
    cookie = created.headers.get('set-cookie').split(';')[0];
    ({ id } = (await (await read('/api/workspaces')).json()).workspaces[0]);
    const path = '/api/workspaces/' + id;
    const billing = await (await read(path + '/billing')).json();
    assert.equal(billing.editable, true);
    const business = billing.plans.find(({ id }) => id === 'business');
    assert.equal(business.operations, 500);
    assert.equal(business.reports, 300);
    assert.equal((await write(path + '/billing/checkout', { plan: 'starter' })).status, 403);
    assert.equal((await write('/api/auth/email-verification', {})).status, 204);
    assert.equal((await write('/api/auth/email-verification/confirm', { token: verificationCode })).status, 204);
    assert.equal((await (await write(path + '/billing/checkout', { plan: 'starter' })).json()).transactionId, txn);
    assert.equal((await (await write(path + '/billing/checkout', { plan: 'starter' })).json()).transactionId, txn);
    assert.equal(creations, 1);
    assert.equal((await write(path + '/billing/checkout', { plan: 'business' })).status, 409);
    assert.equal((await write(path + '/billing/recover', {})).status, 409);
    checkoutState = 'canceled';
    assert.equal((await write(path + '/billing/recover', {})).status, 204);
    assert.equal((await (await write(path + '/billing/checkout', { plan: 'starter' })).json()).transactionId, txn);
    assert.equal(creations, 2);

    const now = Date.now();
    const event = async (type, status, at, valid = true) => {
      const body = JSON.stringify({ event_type: 'subscription.' + type, occurred_at: new Date(at).toISOString(), data: {
        id: sub, customer_id: ctm, status, custom_data: { checkout_ref: checkoutRef },
        current_billing_period: { ends_at: new Date(now + 86400000).toISOString() },
        items: [{ quantity: 1, price: { id: price } }],
      } });
      return fetch(base + '/api/paddle/webhook', { method: 'POST', body, headers: {
        'Content-Type': 'application/json', 'Paddle-Signature': valid ? signature(body) : signature(body + ' '),
      } });
    };
    assert.equal((await event('created', 'active', now, false)).status, 401);
    assert.equal((await event('created', 'active', now)).status, 204);
    assert.equal((await (await read(path + '/billing')).json()).subscription.plan, 'starter');
    assert.equal((await (await write(path + '/billing/portal', {})).json()).url, 'https://customer-portal.paddle.com/example');
    assert.equal((await event('canceled', 'canceled', now + 1)).status, 204);
    assert.equal((await event('created', 'active', now)).status, 204);
    assert.equal((await (await read(path + '/billing')).json()).editable, false);
    assert.equal((await write(path + '/documents', { kind: 'sop', title: 'Blocked' })).status, 403);
    assert.equal((await write('/api/auth/recovery', { email })).status, 200);
    assert.match(recoveryCode, /^[a-f0-9]{64}$/);
    const reset = { token: recoveryCode, password: 'New disposable password' };
    assert.equal((await write('/api/auth/reset', reset)).status, 204);
    assert.equal((await write('/api/auth/reset', reset)).status, 400);
    assert.equal((await read('/api/workspaces')).status, 401);
    assert.equal((await write('/api/auth/login', { email, password: reset.password })).status, 200);
  } finally {
    if (id) await db.execute('DELETE FROM workspaces WHERE id = ?', [id]);
    await db.execute('DELETE FROM accounts WHERE email = ?', [email]);
    await new Promise((resolve) => server.close(resolve));
    await db.end();
  }
});
