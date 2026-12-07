import { jsonColumn } from './json-column.mjs';
import { randomBytes } from 'node:crypto';

export function mountAccount({ app, db, authenticated, credentials, digest, encodePassword, passwordMatches, sendReset, clearSession }) {
  app.get('/api/auth/recovery', (_req, res) => res.json({ available: Boolean(sendReset) }));
  app.post('/api/auth/recovery', async (req, res) => {
    if (!sendReset) return res.status(503).json({ error: 'Email recovery is unavailable on this installation.' });
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const generic = { message: 'If the email is registered, password reset instructions will be sent.' };
    if (email.length > 254) return res.json(generic);
    const [accounts] = await db.execute('SELECT id FROM accounts WHERE email=?', [email]);
    if (accounts.length) {
      const token = randomBytes(32).toString('hex');
      await db.execute(
        'INSERT INTO password_resets VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 30 MINUTE))',
        [digest(token), accounts[0].id],
      );
      try { await sendReset({ email, token, accountId: accounts[0].id }); } catch { console.error('Password recovery mail delivery failed'); }
    }
    res.json(generic);
  });

  app.post('/api/auth/reset', async (req, res) => {
    const token = req.body?.token;
    const valid = credentials({ email: 'reset@example.test', password: req.body?.password });
    if (!valid || typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) {
      return res.status(400).json({ error: 'Use a valid recovery code and a password of at least 12 characters.' });
    }
    if (req.body.passwordConfirmation !== undefined && req.body.passwordConfirmation !== valid.password) {
      return res.status(400).json({ error: 'The passwords do not match.' });
    }
    const hash = digest(token);
    const [candidates] = await db.execute(
      'SELECT account_id FROM password_resets WHERE token_hash=? AND expires_at>UTC_TIMESTAMP()', [hash],
    );
    if (!candidates.length) return res.status(400).json({ error: 'This recovery code is expired or invalid.' });
    const password = await encodePassword(valid.password);
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const id = candidates[0].account_id;
      await connection.execute('SELECT id FROM accounts WHERE id=? FOR UPDATE', [id]);
      const [rows] = await connection.execute(
        'SELECT account_id FROM password_resets WHERE token_hash=? AND expires_at>UTC_TIMESTAMP() FOR UPDATE', [hash],
      );
      if (!rows.length) return res.status(400).json({ error: 'This recovery code is expired or invalid.' });
      await connection.execute('UPDATE accounts SET password_hash=? WHERE id=?', [password, id]);
      await connection.execute('DELETE FROM password_resets WHERE account_id=?', [id]);
      await connection.execute('DELETE FROM sessions WHERE account_id=?', [id]);
      await connection.commit();
      clearSession(res);
      return res.sendStatus(204);
    } finally {
      try { await connection.rollback(); } finally { connection.release(); }
    }
  });

  app.get('/api/auth/export', authenticated, async (req, res) => {
    const [details] = await db.execute(
      'SELECT d.display_name AS displayName, d.terms_accepted_at AS termsAcceptedAt, n.requested_at AS paidPlanEmailRequestedAt FROM accounts a LEFT JOIN account_details d ON d.account_id=a.id LEFT JOIN paid_plan_notifications n ON n.account_id=a.id WHERE a.id=?',
      [req.account.id],
    );
    const [owned] = await db.execute(
      "SELECT w.id, w.name, w.memory FROM memberships m JOIN workspaces w ON w.id=m.workspace_id WHERE m.account_id=? AND m.role='owner'",
      [req.account.id],
    );
    const [documents] = await db.execute(
      "SELECT d.workspace_id, d.id, d.kind, d.title, d.content, d.status, d.updated_at, d.archived_at FROM documents d JOIN memberships m ON m.workspace_id=d.workspace_id WHERE m.account_id=? AND m.role='owner'",
      [req.account.id],
    );
    const [profiles] = await db.execute(
      "SELECT p.workspace_id, p.label, p.notes, p.profile_type AS type, p.context, p.revision FROM memory_profiles p JOIN memberships m ON m.workspace_id=p.workspace_id WHERE m.account_id=? AND m.role='owner'",
      [req.account.id],
    );
    const [guides] = await db.execute(
      "SELECT d.workspace_id, d.id AS document_id, g.fields, g.step, g.revision FROM document_guides g JOIN documents d ON d.id=g.document_id JOIN memberships m ON m.workspace_id=d.workspace_id WHERE m.account_id=? AND m.role='owner'",
      [req.account.id],
    );
    const [reports] = await db.execute(
      "SELECT d.workspace_id, d.id AS document_id, r.payload, r.revision FROM client_reports r JOIN documents d ON d.id=r.document_id JOIN memberships m ON m.workspace_id=d.workspace_id WHERE m.account_id=? AND m.role='owner'",
      [req.account.id],
    );
    const [templates] = await db.execute(
      "SELECT t.workspace_id, t.title, t.kind, t.content FROM document_templates t JOIN memberships m ON m.workspace_id=t.workspace_id WHERE m.account_id=? AND m.role='owner'",
      [req.account.id],
    );
    const [revisions] = await db.execute(
      "SELECT d.workspace_id, d.id AS document_id, v.revision, v.title, v.content, v.status, v.archived, v.saved_at FROM document_versions v JOIN documents d ON d.id=v.document_id JOIN memberships m ON m.workspace_id=d.workspace_id WHERE m.account_id=? AND m.role='owner'",
      [req.account.id],
    );
    const [branding] = await db.execute(
      "SELECT b.workspace_id, b.label, b.color FROM workspace_brands b JOIN memberships m ON m.workspace_id=b.workspace_id WHERE m.account_id=? AND m.role='owner'",
      [req.account.id],
    );
    res.attachment('scribeops-account-export.json').json({ email: req.account.email, accountDetails: details[0], privacy: { allowGemini: req.account.allowGemini }, workspaces: owned, documents,
      guides: guides.map((item) => ({ ...item, fields: jsonColumn(item.fields) })),
      reports: reports.map((item) => ({ ...item, payload: jsonColumn(item.payload) })),
      templates, revisions, profiles: profiles.map((item) => ({ ...item, context: jsonColumn(item.context) })), branding });
  });

  app.post('/api/auth/delete', authenticated, async (req, res) => {
    const valid = credentials({ email: req.account.email, password: req.body?.password });
    const [rows] = await db.execute('SELECT password_hash FROM accounts WHERE id=?', [req.account.id]);
    if (req.body?.confirm !== 'DELETE' || !valid || !rows.length || !await passwordMatches(valid.password, rows[0].password_hash)) {
      return res.status(400).json({ error: 'Confirm deletion with your password and the word DELETE.' });
    }
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const [bills] = await connection.execute(
        "SELECT b.workspace_id FROM paddle_workspace_billing b JOIN memberships m ON m.workspace_id=b.workspace_id WHERE m.account_id=? AND m.role='owner' AND (b.transaction_id IS NOT NULL OR b.subscription_id IS NOT NULL) AND (b.status IS NULL OR b.status <> 'canceled') FOR UPDATE",
        [req.account.id],
      );
      if (bills.length) return res.status(409).json({ error: 'Resolve or cancel the workspace subscription before deleting the account.' });
      await connection.execute(
        "DELETE w FROM workspaces w JOIN memberships m ON m.workspace_id=w.id WHERE m.account_id=? AND m.role='owner'",
        [req.account.id],
      );
      await connection.execute('DELETE FROM accounts WHERE id=?', [req.account.id]);
      await connection.commit();
      clearSession(res);
      return res.sendStatus(204);
    } finally {
      try { await connection.rollback(); } finally { connection.release(); }
    }
  });
}
