import { businessDraftUsage } from './business-draft-usage.mjs';

export async function workspaceUsage(db, workspaceId, limits, accountId) {
  const [counts] = await db.execute(
    'SELECT (SELECT COUNT(*) FROM memberships WHERE workspace_id=?) AS seats,' +
      ' (SELECT COUNT(*) FROM memory_profiles WHERE workspace_id=?) AS profiles',
    [workspaceId, workspaceId],
  );
  const [used] = await db.execute(
    limits.trial
      ? "SELECT IF(kind='report','report','operations') AS kind, COUNT(*) AS count FROM documents WHERE workspace_id=? GROUP BY 1"
      : "SELECT kind, COUNT(*) AS count FROM draft_usage WHERE workspace_id=? AND created_at>=DATE_FORMAT(UTC_TIMESTAMP(), '%Y-%m-01') GROUP BY kind",
    [workspaceId],
  );
  const usage = Object.fromEntries(used.map(({ kind, count }) => [kind, Number(count)]));
  const counters = [
    { key: 'seats', used: counts[0].seats, limit: limits.seats },
    { key: 'profiles', used: counts[0].profiles, limit: limits.profiles },
  ];
  if (limits.id === 'business') {
    const allowance = await businessDraftUsage(db, accountId, limits);
    return {
      counters: [...counters, ...allowance.map(item => ({ ...item, key: item.kind === 'report' ? 'reports' : item.kind }))],
      resetDate: allowance[0].resetAt.slice(0, 10), trial: false, perAccount: true,
    };
  }
  if (limits.monthlyAi !== undefined) {
    counters.push({ key: 'ai', used: (usage.operations ?? 0) + (usage.report ?? 0), limit: limits.monthlyAi });
  } else {
    counters.push({ key: 'operations', used: usage.operations ?? 0, limit: limits.operations },
      { key: 'reports', used: usage.report ?? 0, limit: limits.reports });
  }
  const now = new Date();
  const resetDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString().slice(0, 10);
  return { counters, resetDate: limits.trial ? null : resetDate, trial: limits.trial === true };
}
