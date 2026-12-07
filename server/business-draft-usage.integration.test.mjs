import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { createPool } from 'mysql2/promise';
import { businessDraftUsage, reserveBusinessDraft, settleBusinessDraft, utcBillingMonth } from './business-draft-usage.mjs';
import { createBilling, plans } from './billing.mjs';
import { migrateBusinessDraftUsage } from './migrations/005-business-draft-usage.mjs';

const uri = process.env.SAFETY_TEST_DATABASE_URL;
test('Business draft limits isolate accounts and kinds, reserve atomically, and preserve month and plan history', { skip: !uri }, async () => {
  const db = createPool({ uri, timezone: 'Z' });
  const accounts = [randomUUID(), randomUUID()];
  const workspaces = [randomUUID(), randomUUID()];
  const month = utcBillingMonth(new Date('2026-12-31T23:59:59.999Z'));
  const nextMonth = utcBillingMonth(new Date('2027-01-01T00:00:00.000Z'));
  const plan = plans.find(item => item.id === 'business');
  const billing = createBilling({ db, config: { mode: 'sandbox' } });
  const request = (accountId, kind = 'operations', period = month, workspaceId = workspaces[0]) => ({
    id: randomUUID(), accountId, kind, month: period, workspaceId,
    limit: kind === 'report' ? plan.reports : plan.operations,
  });
  const transaction = async action => {
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const result = await action(connection);
      await connection.commit();
      return result;
    } finally {
      await connection.rollback();
      connection.release();
    }
  };
  const reserve = item => transaction(connection => reserveBusinessDraft(connection, item));
  const settle = (item, completed) => transaction(connection => settleBusinessDraft(connection, item, completed));
  try {
    await migrateBusinessDraftUsage(db);
    await migrateBusinessDraftUsage(db);
    for (const id of accounts) await db.execute('INSERT INTO accounts (id, email, password_hash) VALUES (?, ?, ?)', [id, id + '@example.test', 'fixture']);
    for (const id of workspaces) {
      await db.execute('INSERT INTO workspaces (id, name, memory) VALUES (?, ?, ?)', [id, 'Quota fixture', '']);
      await db.execute('INSERT INTO memberships (account_id, workspace_id, role) VALUES (?, ?, ?)', [accounts[0], id, 'owner']);
      await db.execute(`INSERT INTO paddle_workspace_billing (workspace_id, checkout_ref, requested_plan, subscription_id, plan, status, period_end_ms)
        VALUES (?, ?, 'business', ?, 'business', 'active', ?)`, [id, randomUUID(), randomUUID(), Date.now() + 86_400_000]);
    }
    await db.execute("INSERT INTO memberships VALUES (?, ?, 'editor')", [accounts[1], workspaces[0]]);
    await db.execute("INSERT INTO business_draft_months VALUES (?, ?, 'operations', 499)", [accounts[0], month.start]);
    const operations = [request(accounts[0]), request(accounts[0], 'operations', month, workspaces[1])];
    assert.deepEqual(await Promise.all(workspaces.map(async id => (await billing.getLimits(id)).id)), ['business', 'business']);
    const results = await Promise.all(operations.map(reserve));
    assert.equal(results.filter(result => !result).length, 1);
    assert.deepEqual(results.find(Boolean), { kind: 'operations', used: 499, remaining: 0, limit: 500, resetAt: '2027-01-01T00:00:00.000Z' });
    const admitted = operations[results.indexOf(null)];
    assert.equal(await settle(admitted, false), false);
    const replacement = request(accounts[0]);
    assert.equal(await reserve(replacement), null);
    await db.execute('UPDATE business_draft_reservations SET expires_at=UTC_TIMESTAMP() WHERE id=?', [replacement.id]);
    assert.equal(await settle(replacement, true), false);
    const last = request(accounts[0]);
    assert.equal(await reserve(last), null);
    assert.equal(await reserve(request(accounts[0], 'report')), null);
    assert.equal(await reserve(request(accounts[1])), null);
    assert.equal(await reserve(request(accounts[0], 'operations', nextMonth)), null);
    assert.equal(await settle(last, true), true);
    assert.equal(await settle(last, true), false);
    assert.equal((await businessDraftUsage(db, accounts[0], plan, month))[0].used, 500);
    assert.equal((await businessDraftUsage(db, accounts[0], plan, nextMonth))[0].used, 0);
    await db.execute("UPDATE paddle_workspace_billing SET plan='starter' WHERE workspace_id=?", [workspaces[0]]);
    assert.equal((await billing.getLimits(workspaces[0])).id, 'starter');
    await db.execute("UPDATE paddle_workspace_billing SET plan='business' WHERE workspace_id=?", [workspaces[0]]);
    assert.equal((await billing.getLimits(workspaces[0])).id, 'business');
    assert.equal((await reserve(request(accounts[0]))).remaining, 0);
  } finally {
    for (const id of workspaces) await db.execute('DELETE FROM workspaces WHERE id=?', [id]);
    for (const id of accounts) await db.execute('DELETE FROM accounts WHERE id=?', [id]);
    await db.end();
  }
});
