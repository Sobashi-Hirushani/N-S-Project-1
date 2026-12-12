import { jsonColumn } from './json-column.mjs';
import { documentGuides, maxGuideFieldLength } from '../src/guides.ts';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export async function loadGuide(db, workspaceId, documentId) {
  if (typeof documentId !== 'string' || !uuid.test(documentId)) return null;
  const [rows] = await db.execute(
    'SELECT d.kind, d.archived_at IS NOT NULL AS archived, g.fields, g.step, g.revision FROM documents d LEFT JOIN document_guides g ON g.document_id=d.id WHERE d.workspace_id=? AND d.id=?',
    [workspaceId, documentId],
  );
  const row = rows[0];
  if (!row || !Object.hasOwn(documentGuides, row.kind)) return null;
  return { kind: row.kind, archived: Boolean(row.archived), fields: jsonColumn(row.fields) ?? {}, step: Math.min(row.step ?? 0, documentGuides[row.kind].steps.length - 1), revision: row.revision ?? 0 };
}

export function guideFields(kind, fields) {
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) return null;
  const allowed = new Set(documentGuides[kind].steps.flatMap((step) => step.fields.map(({ key }) => key)));
  const output = {};
  for (const [key, value] of Object.entries(fields)) {
    if (!allowed.has(key) || typeof value !== 'string' || value.length > maxGuideFieldLength) return null;
    if (value.trim()) output[key] = value.trim();
  }
  return output;
}

export function compileGuide(guide) {
  const steps = documentGuides[guide.kind].steps;
  const definitions = steps.flatMap(({ fields }) => fields);
  if (definitions.some(({ key, required }) => required && !guide.fields[key]?.trim())) return null;
  if (guide.kind === 'sop') {
    const values = Object.fromEntries(definitions.map(({ key, label }) => [key, guide.fields[key] ? label + ': ' + guide.fields[key] : '']));
    return [
      ['subject', 'prompt', 'department', 'roles', 'experience', 'purpose', 'scope'],
      ['prerequisites', 'resources'],
      ['procedure', 'decisions'],
      ['exceptions'],
      ['quality', 'governance', 'approval'],
    ].map(keys => keys.map(key => values[key]).filter(Boolean).join('\n'));
  }
  const sections = steps.slice(0, 4).map(({ fields }) => fields
    .filter(({ key }) => key !== 'exceptions' && guide.fields[key])
    .map(({ key, label }) => label + ': ' + guide.fields[key]).join('\n'));
  return [...sections.slice(0, 3), guide.fields.exceptions ?? '', sections[3]];
}

export function mountDocumentGuides({ workspace, db, requireWriteAccess }) {
  workspace.get('/documents/:id/guide', async (req, res) => {
    const guide = await loadGuide(db, req.workspace.id, req.params.id);
    return guide ? res.json(guide) : res.sendStatus(404);
  });

  workspace.put('/documents/:id/guide', requireWriteAccess, async (req, res) => {
    if (req.workspace.role === 'viewer') return res.sendStatus(403);
    const documentId = req.params.id;
    const guide = await loadGuide(db, req.workspace.id, documentId);
    if (!guide) return res.sendStatus(404);
    if (guide.archived) return res.status(409).json({ error: 'Restore the document before editing its guide.' });
    const { fields, step, revision } = req.body ?? {};
    const validFields = guideFields(guide.kind, fields);
    if (!validFields || !Number.isInteger(step) || step < 0 || step >= documentGuides[guide.kind].steps.length ||
        !Number.isInteger(revision) || revision < 0 || revision >= 4294967295) {
      return res.status(400).json({ error: 'Use supported guide fields, progress and revision.' });
    }

    if (revision === 0) {
      try {
        const [created] = await db.execute(
          'INSERT INTO document_guides (document_id, fields, step, revision) SELECT id, ?, ?, 1 FROM documents WHERE workspace_id=? AND id=? AND archived_at IS NULL',
          [JSON.stringify(validFields), step, req.workspace.id, documentId],
        );
        if (!created.affectedRows) return res.sendStatus(404);
      } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
          return res.status(409).json({ error: 'This guide changed. Reload the document before saving.' });
        }
        throw error;
      }
    } else {
      const [saved] = await db.execute(
        'UPDATE document_guides g JOIN documents d ON d.id=g.document_id SET g.fields=?, g.step=?, g.revision=g.revision+1 WHERE d.workspace_id=? AND d.id=? AND d.archived_at IS NULL AND g.revision=?',
        [JSON.stringify(validFields), step, req.workspace.id, documentId, revision],
      );
      if (!saved.affectedRows) return res.status(409).json({ error: 'This guide changed. Reload the document before saving.' });
    }
    return res.json({ ...guide, fields: validFields, step, revision: revision + 1 });
  });
}
