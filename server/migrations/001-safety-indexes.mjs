export async function migrateSafetyIndexes(db) {
  const indexes = [
    ['documents', 'documents_workspace_status_updated', 'workspace_id, status, updated_at'],
    ['documents', 'documents_workspace_kind_updated', 'workspace_id, kind, updated_at'],
    ['draft_usage', 'draft_usage_workspace_month', 'workspace_id, created_at'],
  ];
  for (const [table, name, columns] of indexes) {
    const [existing] = await db.execute(
      'SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name=? AND index_name=? LIMIT 1',
      [table, name],
    );
    if (!existing.length) await db.query('CREATE INDEX ' + name + ' ON ' + table + ' (' + columns + ')');
  }
}
