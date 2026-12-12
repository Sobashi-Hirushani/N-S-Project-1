import { cleanLogo, parseLogo } from './editor-settings.mjs';
import { boundedOperation, resourceRateLimit } from './resource-limits.mjs';
import { jsonColumn } from './json-column.mjs';
import { randomUUID } from 'node:crypto';
import { limitProfileField, maxSelectedProfiles, memoryProfileTypes } from '../src/memory-fields.ts';

const profileIdPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const columns = 'id, label, notes, profile_type AS type, context, revision';

function profileInput(body) {
  const { label, notes = '', type = 'general', context = {} } = body ?? {};
  if (typeof label !== 'string' || !label.trim() || label.length > 120 ||
      typeof notes !== 'string' || notes.length > 4000 || typeof type !== 'string' ||
      !Object.hasOwn(memoryProfileTypes, type) || !context || typeof context !== 'object' || Array.isArray(context)) return null;
  const fields = memoryProfileTypes[type].fields;
  const normalized = {};
  for (const [key, value] of Object.entries(context)) {
    if (!Object.hasOwn(fields, key) || typeof value !== 'string' || value.length > limitProfileField) return null;
    if (value.trim()) normalized[key] = value.trim();
  }
  return { label: label.trim(), notes, type, context: normalized };
}

function invalid(res) {
  return res.status(400).json({ error: 'Enter a profile name and use the profile type’s supported fields and lengths.' });
}

export function mountMemoryProfiles({ workspace, db, requireWriteAccess, getLimits }) {
  workspace.get('/profiles', async (req, res) => {
    const [profiles] = await db.execute('SELECT ' + columns + ', EXISTS (SELECT 1 FROM client_profile_logos WHERE profile_id=memory_profiles.id) AS hasLogo FROM memory_profiles WHERE workspace_id=? ORDER BY label',
      [req.workspace.id]);
    res.json(profiles.map((profile) => {
      const safeType = Object.hasOwn(memoryProfileTypes, profile.type) ? profile.type : 'general';
      const parsedContext = jsonColumn(profile.context);
      return {
        ...profile,
        type: safeType,
        hasLogo: safeType === 'client' && Boolean(profile.hasLogo),
        context: parsedContext && typeof parsedContext === 'object' && !Array.isArray(parsedContext) ? parsedContext : {},
      };
    }));
  });

  workspace.get('/profiles/:id/logo', async (req, res) => {
    if (!profileIdPattern.test(req.params.id)) return res.sendStatus(404);
    const [[logo]] = await db.execute(
      "SELECT l.png FROM client_profile_logos l JOIN memory_profiles p ON p.id=l.profile_id WHERE p.workspace_id=? AND p.id=? AND p.profile_type='client'",
      [req.workspace.id, req.params.id],
    );
    if (!logo) return res.sendStatus(404);
    res.set('Cache-Control', 'private, no-store').type('png').send(logo.png);
  });

  workspace.put('/profiles/:id/logo', resourceRateLimit(12), requireWriteAccess, parseLogo, boundedOperation(1)(async (req, res) => {
    if (req.workspace.role !== 'owner') return res.sendStatus(403);
    if (!profileIdPattern.test(req.params.id)) return res.sendStatus(404);
    let png;
    try { png = cleanLogo(req.body); }
    catch (error) { return res.status(400).json({ error: error.message }); }
    const [result] = await db.execute(
      "INSERT INTO client_profile_logos (profile_id, png) SELECT id, ? FROM memory_profiles WHERE workspace_id=? AND id=? AND profile_type='client' ON DUPLICATE KEY UPDATE png=?",
      [png, req.workspace.id, req.params.id, png],
    );
    return res.sendStatus(result.affectedRows ? 204 : 404);
  }));

  workspace.delete('/profiles/:id/logo', requireWriteAccess, async (req, res) => {
    if (req.workspace.role !== 'owner') return res.sendStatus(403);
    if (!profileIdPattern.test(req.params.id)) return res.sendStatus(404);
    await db.execute(
      'DELETE l FROM client_profile_logos l JOIN memory_profiles p ON p.id=l.profile_id WHERE p.workspace_id=? AND p.id=?',
      [req.workspace.id, req.params.id],
    );
    return res.sendStatus(204);
  });

  workspace.post('/profiles', requireWriteAccess, async (req, res) => {
    if (req.workspace.role !== 'owner') return res.sendStatus(403);
    const profile = profileInput(req.body);
    if (!profile) return invalid(res);
    const workspaceId = req.workspace.id;
    const { profiles: cap } = await getLimits(workspaceId);
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute('SELECT id FROM workspaces WHERE id=? FOR UPDATE', [workspaceId]);
      const [rows] = await connection.execute('SELECT COUNT(*) AS count FROM memory_profiles WHERE workspace_id=?', [workspaceId]);
      if (cap !== null && rows[0].count >= cap) return res.status(409).json({ error: 'The workspace has reached its profile limit.' });
      const id = randomUUID();
      await connection.execute('INSERT INTO memory_profiles (id, workspace_id, label, notes, profile_type, context) VALUES (?, ?, ?, ?, ?, ?)',
        [id, workspaceId, profile.label, profile.notes, profile.type, JSON.stringify(profile.context)]);
      await connection.commit();
      return res.status(201).json({ id, ...profile, revision: 0 });
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'That profile already exists.' });
      throw error;
    } finally {
      try { await connection.rollback(); } finally { connection.release(); }
    }
  });

  workspace.put('/profiles/:id', requireWriteAccess, async (req, res) => {
    if (req.workspace.role !== 'owner') return res.sendStatus(403);
    const { id } = req.params;
    const { revision } = req.body ?? {};
    const profile = profileInput(req.body);
    if (!profileIdPattern.test(id)) return res.sendStatus(404);
    if (!profile || !Number.isInteger(revision) || revision < 0 || revision >= 4294967295) return invalid(res);
    try {
      const [result] = await db.execute(
        'UPDATE memory_profiles SET label=?, notes=?, profile_type=?, context=?, revision=revision+1 WHERE workspace_id=? AND id=? AND revision=?',
        [profile.label, profile.notes, profile.type, JSON.stringify(profile.context), req.workspace.id, id, revision],
      );
      if (result.affectedRows) return res.json({ id, ...profile, revision: revision + 1 });
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'That profile already exists.' });
      throw error;
    }
    const [existing] = await db.execute('SELECT id FROM memory_profiles WHERE workspace_id=? AND id=?', [req.workspace.id, id]);
    if (!existing.length) return res.sendStatus(404);
    return res.status(409).json({ error: 'This profile changed. Reload it before saving.' });
  });

  workspace.delete('/profiles/:id', requireWriteAccess, async (req, res) => {
    if (req.workspace.role !== 'owner') return res.sendStatus(403);
    const [result] = await db.execute('DELETE FROM memory_profiles WHERE workspace_id=? AND id=?',
      [req.workspace.id, req.params.id]);
    return res.sendStatus(result.affectedRows ? 204 : 404);
  });
}

export async function resolveDraftContext(db, workspace, body) {
  const { profileId, profileIds, useMemory } = body;
  const ids = profileIds ?? (profileId ? [profileId] : []);
  if (!Array.isArray(ids) || ids.length > maxSelectedProfiles ||
      ids.some((id) => typeof id !== 'string' || !profileIdPattern.test(id)) ||
      new Set(ids.map((id) => id.toLowerCase())).size !== ids.length) {
    return { status: 400, error: 'Choose up to three different Business Memory profiles.' };
  }
  const chunks = [];
  const applied = [];
  if (useMemory === true && workspace.memory.trim()) {
    chunks.push(workspace.memory);
    applied.push({ label: 'Workspace guidance', type: 'workspace', fields: [] });
  }
  if (ids.length) {
    const [profiles] = await db.execute(
      'SELECT ' + columns + ' FROM memory_profiles WHERE workspace_id=? AND id IN (' + ids.map(() => '?').join(',') + ')',
      [workspace.id, ...ids],
    );
    if (profiles.length !== ids.length) return { status: 404, error: 'Business Memory profile not found.' };
    const byId = new Map(profiles.map((profile) => [profile.id, profile]));
    for (const id of ids) {
      const profile = byId.get(id.toLowerCase());
      const schema = memoryProfileTypes[profile.type] ?? memoryProfileTypes.general;
      const context = jsonColumn(profile.context);
      const fields = Object.entries(schema.fields)
        .filter(([key]) => context?.[key])
        .map(([key, label]) => [label, context[key]]);
      chunks.push([schema.label + ' profile: ' + profile.label, profile.notes,
        ...fields.map(([label, value]) => label + ': ' + value)].filter(Boolean).join('\n'));
      applied.push({ id: profile.id, label: profile.label, type: profile.type, fields: fields.map(([label]) => label) });
    }
  }
  const memory = chunks.join('\n\n');
  if (memory.length > 10500) return { status: 400, error: 'Select less Business Memory so the draft fits the editor.' };
  return { memory, applied };
}
