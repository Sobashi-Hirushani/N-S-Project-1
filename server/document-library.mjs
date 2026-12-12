import { randomUUID } from 'node:crypto';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const fail = (res, status, error) => res.status(status).json({ error });
const columns = 'id, title, kind, content, status, revision, archived_at IS NOT NULL AS archived';

export async function readDocument(db, workspaceId, id) {
  if (!uuid.test(id)) return null;
  const [rows] = await db.execute('SELECT ' + columns + ' FROM documents WHERE workspace_id=? AND id=?',
    [workspaceId, id]);
  return rows[0] ? { ...rows[0], archived: Boolean(rows[0].archived) } : null;
}

export async function updateDocument(db, workspaceId, id, revision, changes) {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute('SELECT ' + columns + ' FROM documents WHERE workspace_id=? AND id=? FOR UPDATE',
      [workspaceId, id]);
    const previous = rows[0];
    if (!previous) return { status: 404 };
    if (previous.revision !== revision || (previous.archived && changes.archived === undefined)) return { status: 409 };
    if (previous.status === 'approved' && changes.status !== undefined &&
      (changes.status === 'needs-review' || changes.status === 'approved' && (changes.title !== previous.title || changes.content !== previous.content))) {
      return { status: 409 };
    }
    const next = { ...previous, ...changes, archived: changes.archived ?? Boolean(previous.archived), revision: revision + 1 };
    await connection.execute(
      'INSERT INTO document_versions (document_id, revision, title, content, status, archived, saved_at) SELECT id, revision, title, content, status, archived_at IS NOT NULL, updated_at FROM documents WHERE workspace_id=? AND id=?',
      [workspaceId, id],
    );
    await connection.execute(
      'UPDATE documents SET title=?, content=?, status=?, archived_at=IF(?, COALESCE(archived_at, UTC_TIMESTAMP()), NULL), revision=? WHERE workspace_id=? AND id=?',
      [next.title, next.content, next.status, next.archived, next.revision, workspaceId, id],
    );
    await connection.commit();
    return { status: 200, document: next };
  } finally {
    try { await connection.rollback(); } finally { connection.release(); }
  }
}

export function mountDocumentLibrary({ workspace, db, requireWriteAccess }) {
  workspace.get('/documents/:id/revisions', async (req, res) => {
    if (!uuid.test(req.params.id)) return res.sendStatus(404);
    const document = await readDocument(db, req.workspace.id, req.params.id);
    if (!document) return res.sendStatus(404);
    const [revisions] = await db.execute(
      'SELECT v.revision, v.title, v.status, v.archived, v.saved_at AS savedAt FROM document_versions v JOIN documents d ON d.id=v.document_id WHERE d.workspace_id=? AND d.id=? ORDER BY v.revision DESC LIMIT 50',
      [req.workspace.id, req.params.id],
    );
    return res.json(revisions);
  });

  workspace.get('/documents/:id/revisions/:revision', async (req, res) => {
    if (!uuid.test(req.params.id) || !/^\d{1,10}$/.test(req.params.revision)) return res.sendStatus(404);
    const [rows] = await db.execute(
      'SELECT v.revision, v.title, v.content, v.status, v.archived, v.saved_at AS savedAt FROM document_versions v JOIN documents d ON d.id=v.document_id WHERE d.workspace_id=? AND d.id=? AND v.revision=?',
      [req.workspace.id, req.params.id, Number(req.params.revision)],
    );
    return rows.length ? res.json(rows[0]) : res.sendStatus(404);
  });

  workspace.post('/documents/:id/revisions/:revision/restore', requireWriteAccess, async (req, res) => {
    if (req.workspace.role === 'viewer') return res.sendStatus(403);
    if (!uuid.test(req.params.id) || !/^\d{1,10}$/.test(req.params.revision)) return res.sendStatus(404);
    const current = req.body?.currentRevision;
    if (!Number.isInteger(current) || current < 0 || current >= 4294967295) return fail(res, 400, 'Reopen the document before restoring a revision.');
    const [rows] = await db.execute(
      'SELECT v.title, v.content FROM document_versions v JOIN documents d ON d.id=v.document_id WHERE d.workspace_id=? AND d.id=? AND v.revision=?',
      [req.workspace.id, req.params.id, Number(req.params.revision)],
    );
    if (!rows.length) return res.sendStatus(404);
    const result = await updateDocument(db, req.workspace.id, req.params.id, current, { ...rows[0], status: 'draft' });
    if (result.status !== 200) return fail(res, result.status, 'This document changed or is archived. Reopen it before restoring.');
    return res.json(result.document);
  });

  workspace.put('/documents/:id/archive', requireWriteAccess, async (req, res) => {
    if (req.workspace.role !== 'owner') return fail(res, 403, 'Only owners can archive or restore documents.');
    if (!uuid.test(req.params.id)) return res.sendStatus(404);
    const { archived, revision } = req.body ?? {};
    if (typeof archived !== 'boolean' || !Number.isInteger(revision) || revision < 0 || revision >= 4294967295) {
      return fail(res, 400, 'Choose an archive status and valid document revision.');
    }
    const result = await updateDocument(db, req.workspace.id, req.params.id, revision, { archived });
    if (result.status === 404) return res.sendStatus(404);
    if (result.status === 409) return fail(res, 409, 'This document changed. Reopen it before archiving or restoring.');
    return res.json(result.document);
  });

  workspace.delete('/documents/:id/revisions/:revision', requireWriteAccess, async (req, res) => {
    if (req.workspace.role === 'viewer') return fail(res, 403, 'Editors and owners can delete revisions.');
    const docId = req.params.id;
    const revNum = Number(req.params.revision);
    if (!uuid.test(docId) || !Number.isInteger(revNum) || revNum < 0 || revNum > 4294967294) {
      return fail(res, 404, 'Revision not found.');
    }
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const [docs] = await connection.execute(
        'SELECT id, revision, status FROM documents WHERE workspace_id=? AND id=? FOR UPDATE',
        [req.workspace.id, docId],
      );
      const doc = docs[0];
      if (!doc) {
        await connection.rollback();
        return fail(res, 404, 'Document not found.');
      }
      if (doc.revision === revNum) {
        await connection.rollback();
        return fail(res, 400, 'Cannot delete the current active revision.');
      }
      const [versions] = await connection.execute(
        'SELECT revision, status FROM document_versions WHERE document_id=? ORDER BY revision DESC',
        [docId],
      );
      if (versions.length <= 1) {
        await connection.rollback();
        return fail(res, 400, 'Cannot delete the only remaining version.');
      }
      const targetVersion = versions.find(v => v.revision === revNum);
      if (!targetVersion) {
        await connection.rollback();
        return fail(res, 404, 'Revision not found.');
      }
      const latestApproved = versions.find(v => v.status === 'approved');
      if (latestApproved && latestApproved.revision === revNum) {
        await connection.rollback();
        return fail(res, 400, 'Cannot delete the latest approved version.');
      }
      await connection.execute('DELETE FROM document_versions WHERE document_id=? AND revision=?', [docId, revNum]);
      await connection.commit();
      return res.sendStatus(204);
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  });

  workspace.get('/templates', async (req, res) => {
    const [items] = await db.execute(
      'SELECT id, title, kind FROM document_templates WHERE workspace_id=? ORDER BY title, id LIMIT 200', [req.workspace.id]);
    return res.json(items);
  });

  workspace.get('/templates/:id', async (req, res) => {
    if (!uuid.test(req.params.id)) return res.sendStatus(404);
    const [[item]] = await db.execute(
      'SELECT id, title, kind, content FROM document_templates WHERE workspace_id=? AND id=?',
      [req.workspace.id, req.params.id]);
    return item ? res.json(item) : res.sendStatus(404);
  });

  workspace.post('/templates', requireWriteAccess, async (req, res) => {
    if (req.workspace.role === 'viewer') return res.sendStatus(403);
    const { documentId, title, content } = req.body ?? {};
    if (content !== undefined && (typeof content !== 'string' || content.length > 16000)) {
      return fail(res, 400, 'Enter template text of up to 16,000 characters.');
    }
    if (typeof documentId !== 'string' || typeof title !== 'string' || !title.trim() || title.length > 160) {
      return fail(res, 400, 'Enter a template title and source document.');
    }
    const source = await readDocument(db, req.workspace.id, documentId);
    if (!source) return res.sendStatus(404);
    const id = randomUUID();
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute('SELECT id FROM workspaces WHERE id=? FOR UPDATE', [req.workspace.id]);
      const [count] = await connection.execute('SELECT COUNT(*) AS total FROM document_templates WHERE workspace_id=?', [req.workspace.id]);
      if (count[0].total >= 200) return fail(res, 409, 'This workspace has reached its limit of 200 templates.');
      await connection.execute('INSERT INTO document_templates (id, workspace_id, title, kind, content) VALUES (?, ?, ?, ?, ?)',
        [id, req.workspace.id, title.trim(), source.kind, content ?? source.content]);
      await connection.commit();
      return res.status(201).json({ id, title: title.trim(), kind: source.kind });
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') return fail(res, 409, 'A template with that name already exists.');
      throw error;
    } finally {
      try { await connection.rollback(); } finally { connection.release(); }
    }
  });

  workspace.delete('/templates/:id', requireWriteAccess, async (req, res) => {
    if (req.workspace.role !== 'owner') return res.sendStatus(403);
    if (!uuid.test(req.params.id)) return res.sendStatus(404);
    const [result] = await db.execute('DELETE FROM document_templates WHERE workspace_id=? AND id=?',
      [req.workspace.id, req.params.id]);
    return res.sendStatus(result.affectedRows ? 204 : 404);
  });
}
