export async function insertDocument(db, getLimits, { id, workspaceId, kind, title, content }) {
  const sql = 'INSERT INTO documents (id, workspace_id, kind, title, content) VALUES (?, ?, ?, ?, ?)';
  const args = [id, workspaceId, kind, title, content];
  const limits = await getLimits(workspaceId);
  if (!limits.trial) {
    await db.execute(sql, args);
    return true;
  }

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    // Serialize creations within the workspace so concurrent requests cannot claim the same final slot.
    await connection.execute('SELECT id FROM workspaces WHERE id=? FOR UPDATE', [workspaceId]);
    const isReport = kind === 'report';
    const [rows] = await connection.execute(
      "SELECT COUNT(*) AS used FROM documents WHERE workspace_id=? AND (kind='report')=?",
      [workspaceId, isReport],
    );
    if (Number(rows[0].used) >= (isReport ? limits.reports : limits.operations)) {
      await connection.rollback();
      return false;
    }
    await connection.execute(sql, args);
    await connection.commit();
    return true;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export function trialDocumentLimitMessage(kind) {
  return kind === 'report' ? 'You have reached the report limit for your free trial.' : 'You have reached the operations document limit for your free trial.';
}
