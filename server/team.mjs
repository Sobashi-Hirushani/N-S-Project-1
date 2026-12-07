import { createHash, randomBytes, randomUUID } from 'node:crypto';

const digest = (token) => createHash('sha256').update(token).digest('hex');

export function mountTeam({ workspace, app, db, authenticated, requireWriteAccess, getLimits, sendInvite }) {
  workspace.get('/team', async (req, res) => {
    if (req.workspace.role !== 'owner') return res.sendStatus(403);
    const [members] = await db.execute(
      'SELECT a.id, a.email, m.role FROM memberships m JOIN accounts a ON a.id=m.account_id WHERE m.workspace_id=? ORDER BY a.email',
      [req.workspace.id],
    );
    res.json(members);
  });

  workspace.get('/team/invitations', async (req, res) => {
    if (req.workspace.role !== 'owner') return res.sendStatus(403);
    const [invites] = await db.execute(
      'SELECT public_id AS id, email, role, expires_at AS expiresAt FROM team_invites WHERE workspace_id=? AND expires_at>UTC_TIMESTAMP() ORDER BY expires_at DESC, public_id LIMIT 50',
      [req.workspace.id],
    );
    return res.json(invites);
  });

  workspace.delete('/team/invitations/:inviteId', async (req, res) => {
    if (req.workspace.role !== 'owner') return res.sendStatus(403);
    const [result] = await db.execute('DELETE FROM team_invites WHERE workspace_id=? AND public_id=?',
      [req.workspace.id, req.params.inviteId]);
    return res.sendStatus(result.affectedRows ? 204 : 404);
  });

  workspace.put('/team/:accountId', requireWriteAccess, async (req, res) => {
    if (req.workspace.role !== 'owner') return res.sendStatus(403);
    const { role } = req.body ?? {};
    if (!['editor', 'viewer'].includes(role)) return res.status(400).json({ error: 'Choose Editor or Viewer.' });
    const [result] = await db.execute(
      "UPDATE memberships SET role=? WHERE workspace_id=? AND account_id=? AND role <> 'owner'",
      [role, req.workspace.id, req.params.accountId],
    );
    return res.sendStatus(result.affectedRows ? 204 : 404);
  });

  workspace.post('/team', requireWriteAccess, async (req, res) => {
    if (req.workspace.role !== 'owner') return res.sendStatus(403);
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const role = req.body?.role;
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !['editor', 'viewer'].includes(role)) {
      return res.status(400).json({ error: 'Enter an email and choose a workspace role.' });
    }
    const workspaceId = req.workspace.id;
    const { seats } = await getLimits(workspaceId);
    const connection = await db.getConnection();
    const token = randomBytes(32).toString('hex');
    try {
      await connection.beginTransaction();
      await connection.execute('SELECT id FROM workspaces WHERE id=? FOR UPDATE', [workspaceId]);
      await connection.execute('DELETE FROM team_invites WHERE workspace_id=? AND expires_at<=UTC_TIMESTAMP()', [workspaceId]);
      const [pending] = await connection.execute(
        'SELECT COUNT(*) AS total FROM team_invites WHERE workspace_id=?', [workspaceId],
      );
      const [members] = await connection.execute('SELECT COUNT(*) AS count FROM memberships WHERE workspace_id=?', [workspaceId]);
      if (members[0].count >= seats) return res.status(409).json({ error: 'This workspace has reached its seat limit.' });
      if (pending[0].total >= 50) return res.status(409).json({ error: 'Revoke an outstanding invitation before creating another.' });
      await connection.execute(
        'INSERT INTO team_invites (token_hash, workspace_id, email, role, expires_at, public_id) VALUES (?, ?, ?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 DAY), ?)',
        [digest(token), workspaceId, email, role, randomUUID()],
      );
      await connection.commit();
    } finally {
      try { await connection.rollback(); } finally { connection.release(); }
    }
    let emailSent = false;
    let emailQueued = false;
    if (sendInvite) {
      try {
        const result = await sendInvite({ email, token, accountId: req.account.id });
        emailQueued = result?.queued === true;
        emailSent = !emailQueued;
      }
      catch { console.error('Workspace invitation email could not be delivered'); }
    }
    return res.status(201).json({ token, emailSent, emailQueued });
  });

  workspace.delete('/team/:accountId', requireWriteAccess, async (req, res) => {
    if (req.workspace.role !== 'owner') return res.sendStatus(403);
    const [result] = await db.execute(
      "DELETE FROM memberships WHERE workspace_id=? AND account_id=? AND role <> 'owner'",
      [req.workspace.id, req.params.accountId],
    );
    return res.sendStatus(result.affectedRows ? 204 : 404);
  });

  app.post('/api/team/accept', authenticated, async (req, res) => {
    const token = req.body?.token;
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return res.sendStatus(404);
    const hash = digest(token);
    const [invites] = await db.execute(
      'SELECT workspace_id FROM team_invites WHERE token_hash=? AND email=? AND expires_at>UTC_TIMESTAMP()',
      [hash, req.account.email],
    );
    if (!invites.length) return res.status(404).json({ error: 'The invitation is expired, used, or intended for another email.' });
    const id = invites[0].workspace_id;
    const limits = await getLimits(id);
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const [workspaces] = await connection.execute('SELECT id FROM workspaces WHERE id=? FOR UPDATE', [id]);
      const [rows] = await connection.execute(
        'SELECT role FROM team_invites WHERE token_hash=? AND email=? AND expires_at>UTC_TIMESTAMP() FOR UPDATE',
        [hash, req.account.email],
      );
      if (!workspaces.length || !rows.length) return res.sendStatus(404);
      const [members] = await connection.execute('SELECT account_id FROM memberships WHERE workspace_id=? FOR UPDATE', [id]);
      if (!members.some((item) => item.account_id === req.account.id)) {
        if (members.length >= limits.seats) return res.status(409).json({ error: 'This workspace has reached its seat limit.' });
        await connection.execute('INSERT INTO memberships VALUES (?, ?, ?)', [req.account.id, id, rows[0].role]);
      }
      await connection.execute('DELETE FROM team_invites WHERE token_hash=?', [hash]);
      await connection.commit();
      return res.json({ workspaceId: id });
    } finally {
      try { await connection.rollback(); } finally { connection.release(); }
    }
  });
}
