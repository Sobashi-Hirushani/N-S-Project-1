export function utcBillingMonth(now = new Date()) {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  return {
    start: new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10),
    resetAt: new Date(Date.UTC(year, month + 1, 1)).toISOString(),
  };
}

const bucket = 'account_id=? AND month_start=? AND kind=?';

function allowance(kind, used, pending, limit, resetAt) {
  return { kind, used: Number(used), remaining: Math.max(0, limit - Number(used) - Number(pending)), limit, resetAt };
}

export async function businessDraftUsage(db, accountId, limits, month = utcBillingMonth()) {
  const [rows] = await db.execute(`SELECT b.kind, b.used, COUNT(r.id) AS pending
    FROM business_draft_months b LEFT JOIN business_draft_reservations r
      ON r.account_id=b.account_id AND r.month_start=b.month_start AND r.kind=b.kind AND r.expires_at>UTC_TIMESTAMP()
    WHERE b.account_id=? AND b.month_start=? GROUP BY b.kind, b.used`, [accountId, month.start]);
  return ['operations', 'report'].map(kind => {
    const row = rows.find(item => item.kind === kind);
    const limit = kind === 'report' ? limits.reports : limits.operations;
    return allowance(kind, row?.used ?? 0, row?.pending ?? 0, limit, month.resetAt);
  });
}

// The caller owns the transaction, including the deployment-wide provider budget.
export async function reserveBusinessDraft(connection, { id, accountId, kind, month, limit }) {
  const key = [accountId, month.start, kind];
  await connection.execute('INSERT INTO business_draft_months (account_id, month_start, kind) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE used=used', key);
  const [[row]] = await connection.execute('SELECT used FROM business_draft_months WHERE ' + bucket + ' FOR UPDATE', key);
  await connection.execute('DELETE FROM business_draft_reservations WHERE ' + bucket + ' AND expires_at<=UTC_TIMESTAMP()', key);
  const [[pending]] = await connection.execute('SELECT COUNT(*) AS count FROM business_draft_reservations WHERE ' + bucket, key);
  const usage = allowance(kind, row.used, pending.count, limit, month.resetAt);
  if (usage.remaining === 0) return usage;
  await connection.execute(`INSERT INTO business_draft_reservations (id, account_id, month_start, kind, expires_at)
    VALUES (?, ?, ?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 2 MINUTE))`, [id, ...key]);
  return null;
}

export async function settleBusinessDraft(connection, { id, accountId, kind, month }, completed) {
  const key = [accountId, month.start, kind];
  await connection.execute('SELECT used FROM business_draft_months WHERE ' + bucket + ' FOR UPDATE', key);
  const [[reservation]] = await connection.execute('SELECT expires_at>UTC_TIMESTAMP() AS live FROM business_draft_reservations WHERE id=? AND ' + bucket + ' FOR UPDATE', [id, ...key]);
  await connection.execute('DELETE FROM business_draft_reservations WHERE id=? AND ' + bucket, [id, ...key]);
  if (!completed || !reservation?.live) return false;
  await connection.execute('UPDATE business_draft_months SET used=used+1 WHERE ' + bucket, key);
  return true;
}
