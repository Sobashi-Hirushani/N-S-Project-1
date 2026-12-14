import { createHash } from 'node:crypto';

export function computeSaveRequestHash({ kind, title, content, status = 'draft', reportPayload = null }) {
  return createHash('sha256')
    .update(JSON.stringify({
      kind,
      title,
      content,
      status,
      reportPayload: reportPayload ?? null,
    }))
    .digest('hex');
}

export async function createDocumentAtomic(
  db,
  getLimits,
  {
    id,
    workspaceId,
    kind,
    title,
    content,
    status = 'draft',
    reportPayload = null,
    idempotencyKey = null,
    requestHash = null,
  },
) {
  const limits = await getLimits(workspaceId);
  const expectedHash = requestHash ?? computeSaveRequestHash({ kind, title, content, status, reportPayload });
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    // Serialize creations within the workspace so concurrent requests cannot claim the same final slot or race idempotency keys.
    if (limits.trial || idempotencyKey || reportPayload) {
      await connection.execute('SELECT id FROM workspaces WHERE id=? FOR UPDATE', [workspaceId]);
    }
    if (idempotencyKey) {
      const [existing] = await connection.execute(
        'SELECT request_hash AS requestHash, response_json AS responseJson FROM document_save_idempotency WHERE workspace_id=? AND idempotency_key=?',
        [workspaceId, idempotencyKey],
      );
      if (existing.length) {
        await connection.rollback();
        if (existing[0].requestHash !== expectedHash) {
          return { outcome: 'idempotency_conflict' };
        }
        return { outcome: 'replayed', document: JSON.parse(existing[0].responseJson) };
      }
    }
    if (limits.trial) {
      const isReport = kind === 'report';
      const [rows] = await connection.execute(
        "SELECT COUNT(*) AS used FROM documents WHERE workspace_id=? AND (kind='report')=?",
        [workspaceId, isReport],
      );
      if (Number(rows[0].used) >= (isReport ? limits.reports : limits.operations)) {
        await connection.rollback();
        return { outcome: 'trial_limit' };
      }
    }

    let savedReport = null;
    if (reportPayload) {
      savedReport = structuredClone(reportPayload);
      if (savedReport.clientId) {
        const [clients] = await connection.execute(
          "SELECT label FROM memory_profiles WHERE workspace_id=? AND id=? AND profile_type='client'",
          [workspaceId, savedReport.clientId],
        );
        if (!clients.length) {
          await connection.rollback();
          return { outcome: 'missing_client' };
        }
        savedReport.clientName = clients[0].label;
      }
    }

    if (status === 'draft') {
      await connection.execute(
        'INSERT INTO documents (id, workspace_id, kind, title, content) VALUES (?, ?, ?, ?, ?)',
        [id, workspaceId, kind, title, content],
      );
    } else {
      await connection.execute(
        'INSERT INTO documents (id, workspace_id, kind, title, content, status) VALUES (?, ?, ?, ?, ?, ?)',
        [id, workspaceId, kind, title, content, status],
      );
    }

    if (savedReport) {
      await connection.execute(
        'INSERT INTO client_reports (document_id, payload, revision) VALUES (?, ?, 1)',
        [id, JSON.stringify(savedReport)],
      );
    }

    const document = {
      id,
      kind,
      title,
      content,
      status,
      revision: 0,
      archived: false,
      ...(savedReport ? { reportRevision: 1, reportPayload: savedReport } : {}),
    };

    if (idempotencyKey) {
      await connection.execute(
        'INSERT INTO document_save_idempotency (workspace_id, idempotency_key, request_hash, document_id, response_json) VALUES (?, ?, ?, ?, ?)',
        [workspaceId, idempotencyKey, expectedHash, id, JSON.stringify(document)],
      );
    }

    await connection.commit();
    return { outcome: 'created', document };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function insertDocument(db, getLimits, options) {
  const result = await createDocumentAtomic(db, getLimits, options);
  return result.outcome === 'created' || result.outcome === 'replayed';
}

export function trialDocumentLimitMessage(kind) {
  return kind === 'report' ? 'You have reached the report limit for your free trial.' : 'You have reached the operations document limit for your free trial.';
}
