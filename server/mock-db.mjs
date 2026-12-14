import commercial from '../config/commercial.json' with { type: 'json' };

const TRIAL_DAYS = commercial.trial.days;

function dupError(message = 'Duplicate entry') {
  const err = new Error(message);
  err.code = 'ER_DUP_ENTRY';
  return err;
}

function nowDate() {
  return new Date();
}

function toIsoDate(d = new Date()) {
  return d.toISOString().slice(0, 10);
}

export function createMockDb() {
  const seedDate = nowDate();
  const tables = {
    accounts: new Map([
      ['00000000-0000-0000-0000-000000000001', {
        id: '00000000-0000-0000-0000-000000000001',
        email: 'admin@scribeops.test',
        password_hash: '1234567890abcdef1234567890abcdef:89b233323de65987ec88dda102b6bd54e70c945b1c835e201ecf4ac7d627df53b00d6760857ea9b3a23ce1a38a319112f73fe85bca5a659049104445706903f7',
        created_at: seedDate,
      }],
    ]), // id -> { id, email, password_hash, created_at }
    account_details: new Map([
      ['00000000-0000-0000-0000-000000000001', {
        account_id: '00000000-0000-0000-0000-000000000001',
        display_name: 'Admin User',
        terms_accepted_at: seedDate,
      }],
    ]), // account_id -> { account_id, display_name, terms_accepted_at }
    paid_plan_notifications: new Map(), // account_id -> { account_id, requested_at }
    workspaces: new Map([
      ['00000000-0000-0000-0000-000000000002', {
        id: '00000000-0000-0000-0000-000000000002',
        name: 'ScribeOps Workspace',
        memory: 'ScribeOps Operations Manual\n- Standard guidelines and templates',
        memory_revision: 0,
        memory_saved_at: null,
      }],
    ]), // id -> { id, name, memory, memory_revision, memory_saved_at }
    memberships: [
      {
        account_id: '00000000-0000-0000-0000-000000000001',
        workspace_id: '00000000-0000-0000-0000-000000000002',
        role: 'owner',
      },
    ], // { account_id, workspace_id, role }
    sessions: new Map(), // token_hash -> { token_hash, account_id, expires_at }
    documents: new Map([
      ['00000000-0000-0000-0000-000000000003', {
        id: '00000000-0000-0000-0000-000000000003',
        workspace_id: '00000000-0000-0000-0000-000000000002',
        kind: 'sop',
        title: 'New Client Kickoff SOP',
        content: '1. Goal and scope\nStandardize client onboarding kickoff within two business days.\n\n2. Steps\n- Confirm signed agreement.\n- Setup client profile in Business Memory.\n- Send kickoff invite.\n\n3. Review\nVerify dates and owners before approving.',
        status: 'approved',
        revision: 1,
        updated_at: seedDate,
        archived_at: null,
      }],
    ]), // id -> { id, workspace_id, kind, title, content, status, revision, updated_at, archived_at }
    paddle_workspace_billing: new Map(), // workspace_id -> row
    team_invites: new Map(), // token_hash -> { token_hash, workspace_id, email, role, expires_at, public_id }
    password_resets: new Map(), // token_hash -> { token_hash, account_id, expires_at }
    workspace_brands: new Map(), // workspace_id -> { workspace_id, label, color }
    draft_usage: new Map(), // id -> { id, workspace_id, kind, created_at }
    memory_profiles: new Map(), // id -> { id, workspace_id, label, notes, profile_type, context, revision }
    client_profile_logos: new Map(), // profile_id -> { profile_id, png }
    workspace_logos: new Map(), // workspace_id -> { workspace_id, png }
    email_verifications: new Map([
      ['00000000-0000-0000-0000-000000000001', {
        account_id: '00000000-0000-0000-0000-000000000001',
        token_hash: null,
        expires_at: null,
        verified_at: seedDate,
      }],
    ]), // account_id -> { account_id, token_hash, expires_at, verified_at }
    draft_reservations: new Map(), // id -> { id, workspace_id, kind, created_at, expires_at }
    document_guides: new Map(), // document_id -> { document_id, fields, step, revision }
    client_reports: new Map(), // document_id -> { document_id, payload, revision }
    document_save_idempotency: new Map(), // `${workspace_id}|${idempotency_key}` -> { workspace_id, idempotency_key, request_hash, document_id, response_json, created_at }
    document_versions: [], // { document_id, revision, title, content, status, archived, saved_at }
    document_templates: new Map(), // id -> { id, workspace_id, title, kind, content }
    account_privacy: new Map(), // account_id -> { account_id, allow_gemini }
    gemini_daily_budget: new Map(), // budget_date -> { budget_date, attempts }
    business_draft_months: new Map(), // `${account_id}|${month_start}|${kind}` -> { account_id, month_start, kind, used }
    business_draft_reservations: new Map(), // id -> { id, account_id, month_start, kind, expires_at }
    mail_outbox: new Map(),
    mail_dispatch_attempts: new Map(),
  };

  function cloneValue(val) {
    if (val === null || typeof val !== 'object') return val;
    if (val instanceof Date) return new Date(val.getTime());
    if (Buffer.isBuffer(val)) return Buffer.from(val);
    if (val instanceof Uint8Array) return new Uint8Array(val);
    if (Array.isArray(val)) return val.map(cloneValue);
    if (val instanceof Map) {
      const copy = new Map();
      for (const [k, v] of val.entries()) copy.set(k, cloneValue(v));
      return copy;
    }
    const copy = {};
    for (const [k, v] of Object.entries(val)) copy[k] = cloneValue(v);
    return copy;
  }

  function snapshotTables() {
    const snap = {};
    for (const [name, table] of Object.entries(tables)) {
      snap[name] = cloneValue(table);
    }
    return snap;
  }

  function restoreTables(snap) {
    for (const [name, table] of Object.entries(snap)) {
      tables[name] = table;
    }
  }

  function cascadeDeleteAccount(accountId) {
    tables.accounts.delete(accountId);
    tables.account_details.delete(accountId);
    tables.paid_plan_notifications.delete(accountId);
    tables.email_verifications.delete(accountId);
    tables.account_privacy.delete(accountId);
    for (const [k, s] of tables.sessions) if (s.account_id === accountId) tables.sessions.delete(k);
    for (const [k, r] of tables.password_resets) if (r.account_id === accountId) tables.password_resets.delete(k);
    for (let i = tables.memberships.length - 1; i >= 0; i--) {
      if (tables.memberships[i].account_id === accountId) tables.memberships.splice(i, 1);
    }
  }

  function cascadeDeleteWorkspace(workspaceId) {
    tables.workspaces.delete(workspaceId);
    tables.paddle_workspace_billing.delete(workspaceId);
    tables.workspace_brands.delete(workspaceId);
    tables.workspace_logos.delete(workspaceId);
    for (let i = tables.memberships.length - 1; i >= 0; i--) {
      if (tables.memberships[i].workspace_id === workspaceId) tables.memberships.splice(i, 1);
    }
    for (const [id, d] of tables.documents) {
      if (d.workspace_id === workspaceId) cascadeDeleteDocument(id);
    }
    for (const [id, p] of tables.memory_profiles) {
      if (p.workspace_id === workspaceId) {
        tables.memory_profiles.delete(id);
        tables.client_profile_logos.delete(id);
      }
    }
    for (const [id, t] of tables.document_templates) {
      if (t.workspace_id === workspaceId) tables.document_templates.delete(id);
    }
    for (const [k, inv] of tables.team_invites) {
      if (inv.workspace_id === workspaceId) tables.team_invites.delete(k);
    }
    for (const [id, u] of tables.draft_usage) if (u.workspace_id === workspaceId) tables.draft_usage.delete(id);
    for (const [id, r] of tables.draft_reservations) if (r.workspace_id === workspaceId) tables.draft_reservations.delete(id);
    for (const [k, idem] of tables.document_save_idempotency) {
      if (idem.workspace_id === workspaceId) tables.document_save_idempotency.delete(k);
    }
  }

  function cascadeDeleteDocument(documentId) {
    tables.documents.delete(documentId);
    tables.document_guides.delete(documentId);
    tables.client_reports.delete(documentId);
    for (const [k, idem] of tables.document_save_idempotency) {
      if (idem.document_id === documentId) tables.document_save_idempotency.delete(k);
    }
    for (let i = tables.document_versions.length - 1; i >= 0; i--) {
      if (tables.document_versions[i].document_id === documentId) tables.document_versions.splice(i, 1);
    }
  }

  function findAccountByEmail(email) {
    for (const acc of tables.accounts.values()) {
      if (acc.email === email) return acc;
    }
    return null;
  }

  function likeToRegex(pattern) {
    // Convert SQL LIKE with ESCAPE '!' to JS RegExp
    let regex = '^';
    for (let i = 0; i < pattern.length; i++) {
      const ch = pattern[i];
      if (ch === '!' && i + 1 < pattern.length) {
        regex += pattern[++i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      } else if (ch === '%') {
        regex += '.*';
      } else if (ch === '_') {
        regex += '.';
      } else {
        regex += ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      }
    }
    regex += '$';
    return new RegExp(regex, 'i');
  }

  async function runQuery(rawSql, params = []) {
    const sql = rawSql.replace(/\s+/g, ' ').trim();
    const now = nowDate();

    if (sql === 'SELECT 1' || sql.startsWith('SET time_zone') || sql.startsWith('CREATE ') || sql.startsWith('ALTER ')) {
      return [[], []];
    }

    // Sessions & Auth
    if (sql.startsWith('DELETE FROM sessions WHERE token_hash = ?')) {
      const existed = tables.sessions.delete(params[0]);
      return [{ affectedRows: existed ? 1 : 0 }, []];
    }
    if (sql.startsWith('DELETE FROM sessions WHERE account_id=?')) {
      let count = 0;
      for (const [k, s] of tables.sessions) {
        if (s.account_id === params[0]) { tables.sessions.delete(k); count++; }
      }
      return [{ affectedRows: count }, []];
    }
    if (sql.startsWith('INSERT INTO sessions VALUES')) {
      const [token_hash, account_id] = params;
      tables.sessions.set(token_hash, {
        token_hash,
        account_id,
        expires_at: new Date(Date.now() + 7 * 86400 * 1000),
      });
      return [{ affectedRows: 1 }, []];
    }
    if (sql.includes('FROM sessions s JOIN accounts a ON a.id = s.account_id')) {
      const sess = tables.sessions.get(params[0]);
      if (!sess || sess.expires_at <= now) return [[], []];
      const acc = tables.accounts.get(sess.account_id);
      if (!acc) return [[], []];
      const ver = tables.email_verifications.get(acc.id);
      const priv = tables.account_privacy.get(acc.id);
      return [[{
        id: acc.id,
        email: acc.email,
        emailVerified: ver?.verified_at ? 1 : 0,
        allowGemini: priv ? (priv.allow_gemini ? 1 : 0) : 1,
      }], []];
    }

    // Account registration & login
    if (sql.startsWith('INSERT INTO accounts') || sql.startsWith('INSERT IGNORE INTO accounts')) {
      const [id, email, password_hash] = params;
      if (!sql.includes('IGNORE') && findAccountByEmail(email)) throw dupError('Duplicate email');
      if (!findAccountByEmail(email)) {
        tables.accounts.set(id, { id, email, password_hash, created_at: now });
      }
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('INSERT INTO account_details') || sql.startsWith('INSERT IGNORE INTO account_details')) {
      const [account_id, display_name] = params;
      if (!tables.account_details.has(account_id)) {
        tables.account_details.set(account_id, { account_id, display_name, terms_accepted_at: now });
      }
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('INSERT INTO workspaces') || sql.startsWith('INSERT IGNORE INTO workspaces')) {
      const [id, name, memory] = params;
      if (!tables.workspaces.has(id)) {
        tables.workspaces.set(id, { id, name, memory, memory_revision: 0, memory_saved_at: null });
      }
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('INSERT INTO memberships') || sql.startsWith('INSERT IGNORE INTO memberships')) {
      const [account_id, workspace_id, role] = params;
      if (!tables.memberships.some(m => m.account_id === account_id && m.workspace_id === workspace_id)) {
        tables.memberships.push({ account_id, workspace_id, role });
      }
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('SELECT id, password_hash FROM accounts WHERE email = ?')) {
      const acc = findAccountByEmail(params[0]);
      return [acc ? [{ id: acc.id, password_hash: acc.password_hash }] : [], []];
    }
    if (sql.startsWith('SELECT id FROM accounts WHERE email=?')) {
      const acc = findAccountByEmail(params[0]);
      return [acc ? [{ id: acc.id }] : [], []];
    }
    if (sql.startsWith('SELECT password_hash FROM accounts WHERE id=?')) {
      const acc = tables.accounts.get(params[0]);
      return [acc ? [{ password_hash: acc.password_hash }] : [], []];
    }
    if (sql.startsWith('SELECT id FROM accounts WHERE id=?')) {
      const acc = tables.accounts.get(params[0]);
      return [acc ? [{ id: acc.id }] : [], []];
    }
    if (sql.startsWith('UPDATE accounts SET password_hash=? WHERE id=?')) {
      const acc = tables.accounts.get(params[1]);
      if (!acc) return [{ affectedRows: 0 }, []];
      acc.password_hash = params[0];
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('DELETE FROM accounts WHERE id=?')) {
      const existed = tables.accounts.has(params[0]);
      if (existed) cascadeDeleteAccount(params[0]);
      return [{ affectedRows: existed ? 1 : 0 }, []];
    }
    if (sql.startsWith('SELECT a.id FROM accounts a JOIN email_verifications v')) {
      const acc = findAccountByEmail(params[0]);
      const ver = acc ? tables.email_verifications.get(acc.id) : null;
      return [acc && ver?.verified_at ? [{ id: acc.id }] : [], []];
    }
    if (sql.startsWith('SELECT a.id, v.verified_at IS NOT NULL AS emailVerified FROM accounts a LEFT JOIN email_verifications v')) {
      const acc = findAccountByEmail(params[0]);
      const ver = acc ? tables.email_verifications.get(acc.id) : null;
      return [acc ? [{ id: acc.id, emailVerified: ver?.verified_at ? 1 : 0 }] : [], []];
    }

    // Account recovery & verification & privacy & export & deletion
    if (sql.startsWith('INSERT INTO password_resets VALUES')) {
      const [token_hash, account_id] = params;
      tables.password_resets.set(token_hash, {
        token_hash, account_id, expires_at: new Date(Date.now() + 30 * 60 * 1000),
      });
      return [{ affectedRows: 1 }, []];
    }
    if (sql.includes('FROM password_resets WHERE token_hash=?')) {
      const r = tables.password_resets.get(params[0]);
      return [r && r.expires_at > now ? [{ account_id: r.account_id }] : [], []];
    }
    if (sql.startsWith('DELETE FROM password_resets WHERE account_id=?')) {
      let count = 0;
      for (const [k, r] of tables.password_resets) {
        if (r.account_id === params[0]) { tables.password_resets.delete(k); count++; }
      }
      return [{ affectedRows: count }, []];
    }
    if (sql.startsWith('INSERT IGNORE INTO email_verifications') || sql.startsWith('INSERT INTO email_verifications')) {
      const accountId = params[0];
      const isVerified = sql.includes('verified_at') || sql.includes('UTC_TIMESTAMP');
      if (!tables.email_verifications.has(accountId)) {
        tables.email_verifications.set(accountId, { account_id: accountId, token_hash: null, expires_at: null, verified_at: isVerified ? now : null });
      } else if (isVerified) {
        tables.email_verifications.get(accountId).verified_at = now;
      }
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('UPDATE email_verifications SET token_hash=?, expires_at=')) {
      const [hash, accountId] = params;
      const ver = tables.email_verifications.get(accountId);
      const minCutoff = new Date(Date.now() + 29 * 60 * 1000);
      if (!ver || ver.verified_at || (ver.expires_at && ver.expires_at > minCutoff)) {
        return [{ affectedRows: 0 }, []];
      }
      ver.token_hash = hash;
      ver.expires_at = new Date(Date.now() + 30 * 60 * 1000);
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('UPDATE email_verifications SET token_hash=NULL, expires_at=NULL WHERE account_id=? AND token_hash=?')) {
      const ver = tables.email_verifications.get(params[0]);
      if (!ver || ver.token_hash !== params[1]) return [{ affectedRows: 0 }, []];
      ver.token_hash = null;
      ver.expires_at = null;
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('UPDATE email_verifications SET verified_at=UTC_TIMESTAMP(), token_hash=NULL, expires_at=NULL')) {
      const [accountId, hash] = params;
      const ver = tables.email_verifications.get(accountId);
      if (!ver || ver.token_hash !== hash || !ver.expires_at || ver.expires_at <= now || ver.verified_at) {
        return [{ affectedRows: 0 }, []];
      }
      ver.verified_at = now;
      ver.token_hash = null;
      ver.expires_at = null;
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('INSERT INTO account_privacy')) {
      const [account_id, allow_gemini] = params;
      tables.account_privacy.set(account_id, { account_id, allow_gemini: Boolean(allow_gemini) });
      return [{ affectedRows: 1 }, []];
    }

    // Account export queries
    if (sql.startsWith('SELECT d.display_name AS displayName')) {
      const acc = tables.accounts.get(params[0]);
      if (!acc) return [[], []];
      const det = tables.account_details.get(acc.id);
      const notif = tables.paid_plan_notifications.get(acc.id);
      return [[{
        displayName: det?.display_name ?? null,
        termsAcceptedAt: det?.terms_accepted_at ?? null,
        paidPlanEmailRequestedAt: notif?.requested_at ?? null,
      }], []];
    }
    if (sql.includes("FROM memberships m JOIN workspaces w ON w.id=m.workspace_id WHERE m.account_id=? AND m.role='owner'")) {
      const rows = tables.memberships
        .filter(m => m.account_id === params[0] && m.role === 'owner')
        .map(m => tables.workspaces.get(m.workspace_id))
        .filter(Boolean)
        .map(w => ({ id: w.id, name: w.name, memory: w.memory }));
      return [rows, []];
    }
    if (sql.includes("FROM documents d JOIN memberships m ON m.workspace_id=d.workspace_id WHERE m.account_id=? AND m.role='owner'")) {
      const owned = new Set(tables.memberships.filter(m => m.account_id === params[0] && m.role === 'owner').map(m => m.workspace_id));
      const rows = [...tables.documents.values()].filter(d => owned.has(d.workspace_id));
      return [rows, []];
    }
    if (sql.includes("FROM memory_profiles p JOIN memberships m ON m.workspace_id=p.workspace_id WHERE m.account_id=? AND m.role='owner'")) {
      const owned = new Set(tables.memberships.filter(m => m.account_id === params[0] && m.role === 'owner').map(m => m.workspace_id));
      const rows = [...tables.memory_profiles.values()].filter(p => owned.has(p.workspace_id))
        .map(p => ({ workspace_id: p.workspace_id, label: p.label, notes: p.notes, type: p.profile_type, context: p.context, revision: p.revision }));
      return [rows, []];
    }
    if (sql.includes("FROM document_guides g JOIN documents d")) {
      const owned = new Set(tables.memberships.filter(m => m.account_id === params[0] && m.role === 'owner').map(m => m.workspace_id));
      const rows = [];
      for (const g of tables.document_guides.values()) {
        const d = tables.documents.get(g.document_id);
        if (d && owned.has(d.workspace_id)) rows.push({ workspace_id: d.workspace_id, document_id: d.id, fields: g.fields, step: g.step, revision: g.revision });
      }
      return [rows, []];
    }
    if (sql.includes("FROM client_reports r JOIN documents d ON d.id=r.document_id JOIN memberships m")) {
      const owned = new Set(tables.memberships.filter(m => m.account_id === params[0] && m.role === 'owner').map(m => m.workspace_id));
      const rows = [];
      for (const r of tables.client_reports.values()) {
        const d = tables.documents.get(r.document_id);
        if (d && owned.has(d.workspace_id)) rows.push({ workspace_id: d.workspace_id, document_id: d.id, payload: r.payload, revision: r.revision });
      }
      return [rows, []];
    }
    if (sql.includes("FROM document_templates t JOIN memberships m")) {
      const owned = new Set(tables.memberships.filter(m => m.account_id === params[0] && m.role === 'owner').map(m => m.workspace_id));
      const rows = [...tables.document_templates.values()].filter(t => owned.has(t.workspace_id))
        .map(t => ({ workspace_id: t.workspace_id, title: t.title, kind: t.kind, content: t.content }));
      return [rows, []];
    }
    if (sql.includes("FROM document_versions v JOIN documents d ON d.id=v.document_id JOIN memberships m")) {
      const owned = new Set(tables.memberships.filter(m => m.account_id === params[0] && m.role === 'owner').map(m => m.workspace_id));
      const rows = [];
      for (const v of tables.document_versions) {
        const d = tables.documents.get(v.document_id);
        if (d && owned.has(d.workspace_id)) rows.push({ workspace_id: d.workspace_id, ...v });
      }
      return [rows, []];
    }
    if (sql.includes("FROM workspace_brands b JOIN memberships m")) {
      const owned = new Set(tables.memberships.filter(m => m.account_id === params[0] && m.role === 'owner').map(m => m.workspace_id));
      const rows = [...tables.workspace_brands.values()].filter(b => owned.has(b.workspace_id));
      return [rows, []];
    }
    if (sql.includes("FROM paddle_workspace_billing b JOIN memberships m")) {
      const owned = new Set(tables.memberships.filter(m => m.account_id === params[0] && m.role === 'owner').map(m => m.workspace_id));
      const rows = [...tables.paddle_workspace_billing.values()].filter(b =>
        owned.has(b.workspace_id) && (b.transaction_id != null || b.subscription_id != null) && (b.status == null || b.status !== 'canceled'));
      return [rows, []];
    }
    if (sql.startsWith('DELETE w FROM workspaces w JOIN memberships m')) {
      const owned = tables.memberships.filter(m => m.account_id === params[0] && m.role === 'owner').map(m => m.workspace_id);
      for (const wid of owned) cascadeDeleteWorkspace(wid);
      return [{ affectedRows: owned.length }, []];
    }

    // Workspaces
    if (sql.startsWith('SELECT w.id, w.name, m.role FROM memberships m JOIN workspaces w ON w.id = m.workspace_id WHERE m.account_id = ?')) {
      const rows = tables.memberships
        .filter(m => m.account_id === params[0])
        .map(m => {
          const w = tables.workspaces.get(m.workspace_id);
          return w ? { id: w.id, name: w.name, role: m.role } : null;
        })
        .filter(Boolean)
        .sort((a, b) => a.name.localeCompare(b.name));
      return [rows, []];
    }
    if (sql.startsWith('SELECT w.id, w.name, w.memory, w.memory_revision AS memoryRevision')) {
      const [accountId, workspaceId] = params;
      const m = tables.memberships.find(item => item.account_id === accountId && item.workspace_id === workspaceId);
      const w = m ? tables.workspaces.get(workspaceId) : null;
      return [w ? [{
        id: w.id, name: w.name, memory: w.memory, memoryRevision: w.memory_revision, memorySavedAt: w.memory_saved_at, role: m.role,
      }] : [], []];
    }
    if (sql.startsWith('SELECT id FROM workspaces WHERE id=?')) {
      const w = tables.workspaces.get(params[0]);
      return [w ? [{ id: w.id }] : [], []];
    }
    if (sql.startsWith('UPDATE workspaces SET memory = ?, memory_revision = memory_revision + 1')) {
      const [memory, savedAt, id, revision] = params;
      const w = tables.workspaces.get(id);
      if (!w || w.memory_revision !== revision) return [{ affectedRows: 0 }, []];
      w.memory = memory;
      w.memory_revision += 1;
      w.memory_saved_at = savedAt;
      return [{ affectedRows: 1 }, []];
    }

    // Paid plan notifications
    if (sql.startsWith('SELECT account_id FROM paid_plan_notifications')) {
      const row = tables.paid_plan_notifications.get(params[0]);
      return [row ? [{ account_id: row.account_id }] : [], []];
    }
    if (sql.startsWith('INSERT IGNORE INTO paid_plan_notifications')) {
      if (!tables.paid_plan_notifications.has(params[0])) {
        tables.paid_plan_notifications.set(params[0], { account_id: params[0], requested_at: now });
      }
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('DELETE FROM paid_plan_notifications')) {
      const existed = tables.paid_plan_notifications.delete(params[0]);
      return [{ affectedRows: existed ? 1 : 0 }, []];
    }

    // Billing & usage
    if (sql.includes('FROM workspaces w LEFT JOIN paddle_workspace_billing b')) {
      const wid = params[1];
      const w = tables.workspaces.get(wid);
      if (!w) return [[], []];
      const b = tables.paddle_workspace_billing.get(wid) ?? {};
      const ownerAccount = tables.memberships.filter(m => m.workspace_id === wid && m.role === 'owner')
        .map(m => tables.accounts.get(m.account_id)).find(Boolean);
      const isTestAdmin = ownerAccount?.email === 'admin@scribeops.test';
      const owners = tables.memberships.filter(m => m.workspace_id === wid && m.role === 'owner')
        .map(m => tables.accounts.get(m.account_id)?.created_at).filter(Boolean);
      const minCreated = owners.length ? new Date(Math.min(...owners.map(d => d.getTime()))) : now;
      const trial_ends_ms = isTestAdmin ? Date.now() + 1000 * 86400 * 365 * 10 : minCreated.getTime() + TRIAL_DAYS * 86400 * 1000;
      return [[{
        workspace_id: b.workspace_id ?? null,
        checkout_ref: b.checkout_ref ?? null,
        requested_plan: b.requested_plan ?? null,
        transaction_id: b.transaction_id ?? null,
        subscription_id: b.subscription_id ?? null,
        customer_id: b.customer_id ?? null,
        plan: b.plan ?? null,
        status: b.status ?? null,
        period_end_ms: b.period_end_ms ?? null,
        event_time_ms: b.event_time_ms ?? 0,
        trial_ends_ms,
      }], []];
    }
    if (sql.startsWith('SELECT (SELECT COUNT(*) FROM memberships WHERE workspace_id=?) AS seats')) {
      const wid = params[0];
      const seats = tables.memberships.filter(m => m.workspace_id === wid).length;
      const profiles = [...tables.memory_profiles.values()].filter(p => p.workspace_id === wid).length;
      return [[{ seats, profiles }], []];
    }
    if (sql.startsWith("SELECT IF(kind='report','report','operations') AS kind, COUNT(*) AS count FROM documents")) {
      const wid = params[0];
      const counts = { operations: 0, report: 0 };
      for (const d of tables.documents.values()) {
        if (d.workspace_id === wid) counts[d.kind === 'report' ? 'report' : 'operations']++;
      }
      return [Object.entries(counts).filter(([, c]) => c > 0).map(([kind, count]) => ({ kind, count })), []];
    }
    if (sql.startsWith('SELECT kind, COUNT(*) AS count FROM draft_usage WHERE workspace_id=?')) {
      const wid = params[0];
      const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
      const counts = { operations: 0, report: 0 };
      for (const u of tables.draft_usage.values()) {
        if (u.workspace_id === wid && u.created_at >= monthStart) counts[u.kind] = (counts[u.kind] ?? 0) + 1;
      }
      return [Object.entries(counts).filter(([, c]) => c > 0).map(([kind, count]) => ({ kind, count })), []];
    }

    // Brand & logos
    if (sql.startsWith('SELECT label, color FROM workspace_brands WHERE workspace_id=?')) {
      const b = tables.workspace_brands.get(params[0]);
      return [b ? [{ label: b.label, color: b.color }] : [], []];
    }
    if (sql.startsWith('INSERT INTO workspace_brands VALUES')) {
      const [workspace_id, label, color] = params;
      tables.workspace_brands.set(workspace_id, { workspace_id, label, color });
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('SELECT png FROM workspace_logos WHERE workspace_id=?')) {
      const l = tables.workspace_logos.get(params[0]);
      return [l ? [{ png: l.png }] : [], []];
    }
    if (sql.startsWith('INSERT INTO workspace_logos VALUES')) {
      const [workspace_id, png] = params;
      tables.workspace_logos.set(workspace_id, { workspace_id, png });
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('DELETE FROM workspace_logos WHERE workspace_id=?')) {
      tables.workspace_logos.delete(params[0]);
      return [{ affectedRows: 1 }, []];
    }

    // Documents list, summary, CRUD, versions, archive
    if (sql.startsWith('SELECT COUNT(*) AS total FROM documents WHERE ') ||
        sql.startsWith('SELECT id, title, kind, status, revision, updated_at AS updatedAt, archived_at IS NOT NULL AS archived FROM documents WHERE ') ||
        sql.startsWith('SELECT id, title, kind, status, revision, archived_at IS NOT NULL AS archived FROM documents WHERE ')) {
      const isCount = sql.startsWith('SELECT COUNT(*)');
      const wid = params[0];
      let pIdx = 1;
      const wantArchived = sql.split('WHERE')[1]?.includes('archived_at IS NOT NULL') ?? false;
      let searchRegex = null;
      if (sql.includes("title LIKE ? ESCAPE '!'")) searchRegex = likeToRegex(params[pIdx++]);
      let kindFilter = null;
      if (sql.includes('kind = ?')) kindFilter = params[pIdx++];
      let statusFilter = null;
      if (sql.includes('status = ?')) statusFilter = params[pIdx++];
      let clientFilter = null;
      if (sql.includes('FROM client_reports r JOIN memory_profiles p')) clientFilter = params[pIdx++];

      let list = [...tables.documents.values()].filter(d => {
        if (d.workspace_id !== wid) return false;
        if (wantArchived ? d.archived_at == null : d.archived_at != null) return false;
        if (searchRegex && !searchRegex.test(d.title)) return false;
        if (kindFilter && d.kind !== kindFilter) return false;
        if (statusFilter && d.status !== statusFilter) return false;
        if (clientFilter) {
          const rep = tables.client_reports.get(d.id);
          const payload = rep ? (typeof rep.payload === 'string' ? JSON.parse(rep.payload) : rep.payload) : null;
          if (!payload || payload.clientId !== clientFilter) return false;
        }
        return true;
      });
      if (isCount) return [[{ total: list.length }], []];
      const limit = params[pIdx++];
      const offset = params[pIdx];
      if (sql.includes('ORDER BY title, id')) {
        list.sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
      } else {
        list.sort((a, b) => b.updated_at.getTime() - a.updated_at.getTime() || a.id.localeCompare(b.id));
      }
      return [list.slice(offset, offset + limit).map(d => ({
        id: d.id, title: d.title, kind: d.kind, status: d.status, revision: d.revision, updatedAt: d.updated_at.toISOString(), archived: d.archived_at ? 1 : 0,
      })), []];
    }
    if (sql.startsWith("SELECT COUNT(*) AS total, COUNT(IF(status='draft'")) {
      const docs = [...tables.documents.values()].filter(d => d.workspace_id === params[0] && d.archived_at == null);
      return [[{
        total: docs.length,
        drafts: docs.filter(d => d.status === 'draft').length,
        approved: docs.filter(d => d.status === 'approved').length,
      }], []];
    }
    if (sql.startsWith('SELECT id, title, status FROM documents WHERE workspace_id=? AND archived_at IS NULL ORDER BY updated_at DESC')) {
      const docs = [...tables.documents.values()]
        .filter(d => d.workspace_id === params[0] && d.archived_at == null)
        .sort((a, b) => b.updated_at.getTime() - a.updated_at.getTime() || a.id.localeCompare(b.id))
        .slice(0, 5)
        .map(d => ({ id: d.id, title: d.title, status: d.status }));
      return [docs, []];
    }
    if (sql.startsWith("SELECT COUNT(*) AS used FROM documents WHERE workspace_id=? AND (kind='report')=?")) {
      const [wid, isReport] = params;
      const used = [...tables.documents.values()].filter(d => d.workspace_id === wid && (d.kind === 'report') === Boolean(isReport)).length;
      return [[{ used }], []];
    }
    if (sql.startsWith('INSERT INTO documents (id, workspace_id, kind, title, content, status)')) {
      const [id, workspace_id, kind, title, content, status] = params;
      tables.documents.set(id, {
        id, workspace_id, kind, title, content, status, revision: 0, updated_at: now, archived_at: null,
      });
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('INSERT INTO documents (id, workspace_id, kind, title, content)')) {
      const [id, workspace_id, kind, title, content] = params;
      tables.documents.set(id, {
        id, workspace_id, kind, title, content, status: 'draft', revision: 0, updated_at: now, archived_at: null,
      });
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('SELECT request_hash AS requestHash, response_json AS responseJson FROM document_save_idempotency WHERE workspace_id=? AND idempotency_key=?')) {
      const row = tables.document_save_idempotency.get(`${params[0]}|${params[1]}`);
      return [row ? [{ requestHash: row.request_hash, responseJson: row.response_json }] : [], []];
    }
    if (sql.startsWith('INSERT INTO document_save_idempotency')) {
      const [workspace_id, idempotency_key, request_hash, document_id, response_json] = params;
      const key = `${workspace_id}|${idempotency_key}`;
      if (tables.document_save_idempotency.has(key)) throw dupError('Duplicate idempotency key');
      tables.document_save_idempotency.set(key, {
        workspace_id, idempotency_key, request_hash, document_id, response_json, created_at: now,
      });
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('SELECT kind, title, content FROM documents WHERE id = ? AND workspace_id = ? AND status = ?')) {
      const d = tables.documents.get(params[0]);
      return [d && d.workspace_id === params[1] && d.status === params[2] ? [{ kind: d.kind, title: d.title, content: d.content }] : [], []];
    }
    if (sql.startsWith('SELECT id, title, kind, content, status, revision, archived_at IS NOT NULL AS archived FROM documents WHERE workspace_id=? AND id=?')) {
      const d = tables.documents.get(params[1]);
      if (!d || d.workspace_id !== params[0]) return [[], []];
      return [[{
        id: d.id, title: d.title, kind: d.kind, content: d.content, status: d.status, revision: d.revision, archived: d.archived_at ? 1 : 0,
      }], []];
    }
    if (sql.startsWith('DELETE FROM documents WHERE id = ? AND workspace_id = ?')) {
      const d = tables.documents.get(params[0]);
      if (!d || d.workspace_id !== params[1]) return [{ affectedRows: 0 }, []];
      cascadeDeleteDocument(d.id);
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('INSERT INTO document_versions (document_id, revision, title, content, status, archived, saved_at)')) {
      const [wid, id] = params;
      const d = tables.documents.get(id);
      if (d && d.workspace_id === wid) {
        tables.document_versions.push({
          document_id: d.id, revision: d.revision, title: d.title, content: d.content,
          status: d.status, archived: d.archived_at ? 1 : 0, saved_at: d.updated_at,
        });
        return [{ affectedRows: 1 }, []];
      }
      return [{ affectedRows: 0 }, []];
    }
    if (sql.startsWith('UPDATE documents SET title=?, content=?, status=?, archived_at=')) {
      const [title, content, status, archived, revision, wid, id] = params;
      const d = tables.documents.get(id);
      if (!d || d.workspace_id !== wid) return [{ affectedRows: 0 }, []];
      d.title = title;
      d.content = content;
      d.status = status;
      d.archived_at = archived ? (d.archived_at ?? now) : null;
      d.revision = revision;
      d.updated_at = now;
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('SELECT v.revision, v.title, v.status, v.archived, v.saved_at AS savedAt FROM document_versions')) {
      const [wid, docId] = params;
      const d = tables.documents.get(docId);
      if (!d || d.workspace_id !== wid) return [[], []];
      const rows = tables.document_versions.filter(v => v.document_id === docId)
        .sort((a, b) => b.revision - a.revision)
        .slice(0, 50)
        .map(v => ({ revision: v.revision, title: v.title, status: v.status, archived: v.archived, savedAt: v.saved_at }));
      return [rows, []];
    }
    if (sql.startsWith('SELECT v.revision, v.title, v.content, v.status, v.archived, v.saved_at AS savedAt FROM document_versions')) {
      const [wid, docId, rev] = params;
      const d = tables.documents.get(docId);
      if (!d || d.workspace_id !== wid) return [[], []];
      const v = tables.document_versions.find(item => item.document_id === docId && item.revision === rev);
      return [v ? [{ revision: v.revision, title: v.title, content: v.content, status: v.status, archived: v.archived, savedAt: v.saved_at }] : [], []];
    }
    if (sql.startsWith('SELECT v.title, v.content FROM document_versions')) {
      const [wid, docId, rev] = params;
      const d = tables.documents.get(docId);
      if (!d || d.workspace_id !== wid) return [[], []];
      const v = tables.document_versions.find(item => item.document_id === docId && item.revision === rev);
      return [v ? [{ title: v.title, content: v.content }] : [], []];
    }

    // Templates
    if (sql.startsWith('SELECT kind, content FROM document_templates WHERE workspace_id=? AND id=?')) {
      const t = tables.document_templates.get(params[1]);
      return [t && t.workspace_id === params[0] ? [{ kind: t.kind, content: t.content }] : [], []];
    }
    if (sql.startsWith('SELECT id, title, kind FROM document_templates WHERE workspace_id=?')) {
      const rows = [...tables.document_templates.values()]
        .filter(t => t.workspace_id === params[0])
        .sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id))
        .slice(0, 200)
        .map(t => ({ id: t.id, title: t.title, kind: t.kind }));
      return [rows, []];
    }
    if (sql.startsWith('SELECT id, title, kind, content FROM document_templates WHERE workspace_id=? AND id=?')) {
      const t = tables.document_templates.get(params[1]);
      return [t && t.workspace_id === params[0] ? [{ id: t.id, title: t.title, kind: t.kind, content: t.content }] : [], []];
    }
    if (sql.startsWith('SELECT COUNT(*) AS total FROM document_templates WHERE workspace_id=?')) {
      const total = [...tables.document_templates.values()].filter(t => t.workspace_id === params[0]).length;
      return [[{ total }], []];
    }
    if (sql.startsWith('INSERT INTO document_templates')) {
      const [id, workspace_id, title, kind, content] = params;
      if ([...tables.document_templates.values()].some(t => t.workspace_id === workspace_id && t.title.toLowerCase() === title.toLowerCase())) {
        throw dupError('Duplicate template');
      }
      tables.document_templates.set(id, { id, workspace_id, title, kind, content });
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('DELETE FROM document_templates WHERE workspace_id=? AND id=?')) {
      const t = tables.document_templates.get(params[1]);
      if (!t || t.workspace_id !== params[0]) return [{ affectedRows: 0 }, []];
      tables.document_templates.delete(t.id);
      return [{ affectedRows: 1 }, []];
    }

    // Memory profiles
    if (sql.startsWith('SELECT id, label FROM memory_profiles WHERE workspace_id=?')) {
      const rows = [...tables.memory_profiles.values()]
        .filter(p => p.workspace_id === params[0] && p.profile_type === 'client')
        .sort((a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id))
        .map(p => ({ id: p.id, label: p.label }));
      return [rows, []];
    }
    if (sql.startsWith('SELECT id, label, notes, profile_type AS type, context, revision, EXISTS')) {
      const rows = [...tables.memory_profiles.values()]
        .filter(p => p.workspace_id === params[0])
        .sort((a, b) => a.label.localeCompare(b.label))
        .map(p => ({
          id: p.id, label: p.label, notes: p.notes, type: p.profile_type,
          context: p.context, revision: p.revision, hasLogo: tables.client_profile_logos.has(p.id) ? 1 : 0,
        }));
      return [rows, []];
    }
    if (sql.startsWith('SELECT label FROM memory_profiles WHERE workspace_id=? AND id=?')) {
      const p = tables.memory_profiles.get(params[1]);
      return [p && p.workspace_id === params[0] && p.profile_type === 'client' ? [{ label: p.label }] : [], []];
    }
    if (sql.startsWith('SELECT l.png FROM client_profile_logos')) {
      const p = tables.memory_profiles.get(params[1]);
      if (!p || p.workspace_id !== params[0] || p.profile_type !== 'client') return [[], []];
      const logo = tables.client_profile_logos.get(p.id);
      return [logo ? [{ png: logo.png }] : [], []];
    }
    if (sql.startsWith('INSERT INTO client_profile_logos')) {
      const [png, wid, pid] = params;
      const p = tables.memory_profiles.get(pid);
      if (!p || p.workspace_id !== wid || p.profile_type !== 'client') return [{ affectedRows: 0 }, []];
      tables.client_profile_logos.set(pid, { profile_id: pid, png });
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('DELETE l FROM client_profile_logos')) {
      const p = tables.memory_profiles.get(params[1]);
      if (!p || p.workspace_id !== params[0]) return [{ affectedRows: 0 }, []];
      const existed = tables.client_profile_logos.delete(params[1]);
      return [{ affectedRows: existed ? 1 : 0 }, []];
    }
    if (sql.startsWith('SELECT COUNT(*) AS count FROM memory_profiles WHERE workspace_id=?')) {
      const count = [...tables.memory_profiles.values()].filter(p => p.workspace_id === params[0]).length;
      return [[{ count }], []];
    }
    if (sql.startsWith('INSERT INTO memory_profiles')) {
      const [id, workspace_id, label, notes, profile_type, context] = params;
      if ([...tables.memory_profiles.values()].some(p => p.workspace_id === workspace_id && p.label.toLowerCase() === label.toLowerCase())) {
        throw dupError('Duplicate profile');
      }
      tables.memory_profiles.set(id, { id, workspace_id, label, notes, profile_type, context, revision: 0 });
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('UPDATE memory_profiles SET label=?, notes=?, profile_type=?, context=?, revision=revision+1')) {
      const [label, notes, profile_type, context, wid, id, revision] = params;
      const p = tables.memory_profiles.get(id);
      if (!p || p.workspace_id !== wid || p.revision !== revision) return [{ affectedRows: 0 }, []];
      if ([...tables.memory_profiles.values()].some(other => other.id !== id && other.workspace_id === wid && other.label.toLowerCase() === label.toLowerCase())) {
        throw dupError('Duplicate profile');
      }
      p.label = label; p.notes = notes; p.profile_type = profile_type; p.context = context; p.revision += 1;
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('SELECT id FROM memory_profiles WHERE workspace_id=? AND id=?')) {
      const p = tables.memory_profiles.get(params[1]);
      return [p && p.workspace_id === params[0] ? [{ id: p.id }] : [], []];
    }
    if (sql.startsWith('DELETE FROM memory_profiles WHERE workspace_id=? AND id=?')) {
      const p = tables.memory_profiles.get(params[1]);
      if (!p || p.workspace_id !== params[0]) return [{ affectedRows: 0 }, []];
      tables.memory_profiles.delete(p.id);
      tables.client_profile_logos.delete(p.id);
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('SELECT id, label, notes, profile_type AS type, context, revision FROM memory_profiles WHERE workspace_id=? AND id IN')) {
      const [wid, ...ids] = params;
      const idSet = new Set(ids.map(x => x.toLowerCase()));
      const rows = [...tables.memory_profiles.values()]
        .filter(p => p.workspace_id === wid && idSet.has(p.id.toLowerCase()))
        .map(p => ({ id: p.id, label: p.label, notes: p.notes, type: p.profile_type, context: p.context, revision: p.revision }));
      return [rows, []];
    }

    // Document guides
    if (sql.startsWith('SELECT d.kind, d.archived_at IS NOT NULL AS archived, g.fields, g.step, g.revision FROM documents d LEFT JOIN document_guides')) {
      const [wid, docId] = params;
      const d = tables.documents.get(docId);
      if (!d || d.workspace_id !== wid) return [[], []];
      const g = tables.document_guides.get(docId);
      return [[{ kind: d.kind, archived: d.archived_at ? 1 : 0, fields: g?.fields ?? null, step: g?.step ?? null, revision: g?.revision ?? null }], []];
    }
    if (sql.startsWith('INSERT INTO document_guides')) {
      const [fields, step, wid, docId] = params;
      const d = tables.documents.get(docId);
      if (!d || d.workspace_id !== wid || d.archived_at != null) return [{ affectedRows: 0 }, []];
      if (tables.document_guides.has(docId)) throw dupError('Duplicate guide');
      tables.document_guides.set(docId, { document_id: docId, fields, step, revision: 1 });
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('UPDATE document_guides g JOIN documents d')) {
      const [fields, step, wid, docId, revision] = params;
      const d = tables.documents.get(docId);
      const g = tables.document_guides.get(docId);
      if (!d || d.workspace_id !== wid || d.archived_at != null || !g || g.revision !== revision) return [{ affectedRows: 0 }, []];
      g.fields = fields; g.step = step; g.revision += 1;
      return [{ affectedRows: 1 }, []];
    }

    // Client reports
    if (sql.startsWith('SELECT l.png FROM client_reports r JOIN memory_profiles p')) {
      const [wid, docId] = params;
      const r = tables.client_reports.get(docId);
      const payload = r ? (typeof r.payload === 'string' ? JSON.parse(r.payload) : r.payload) : null;
      const p = payload?.clientId ? tables.memory_profiles.get(payload.clientId) : null;
      if (!p || p.workspace_id !== wid || p.profile_type !== 'client') return [[], []];
      const logo = tables.client_profile_logos.get(p.id);
      return [logo ? [{ png: logo.png }] : [], []];
    }
    if (sql.startsWith("SELECT d.archived_at IS NOT NULL AS archived, d.status, r.payload, r.revision FROM documents d LEFT JOIN client_reports")) {
      const [wid, docId] = params;
      const d = tables.documents.get(docId);
      if (!d || d.workspace_id !== wid || d.kind !== 'report') return [[], []];
      const r = tables.client_reports.get(docId);
      return [[{ archived: d.archived_at ? 1 : 0, status: d.status, payload: r?.payload ?? null, revision: r?.revision ?? null }], []];
    }
    if (sql.startsWith('INSERT INTO client_reports (document_id, payload, revision) VALUES')) {
      const [docId, payload] = params;
      const d = tables.documents.get(docId);
      if (!d || d.archived_at != null || d.kind !== 'report') return [{ affectedRows: 0 }, []];
      if (tables.client_reports.has(docId)) throw dupError('Duplicate report');
      tables.client_reports.set(docId, { document_id: docId, payload, revision: 1 });
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('INSERT INTO client_reports')) {
      const [payload, wid, docId] = params;
      const d = tables.documents.get(docId);
      if (!d || d.workspace_id !== wid || d.archived_at != null || d.status === 'approved' || d.kind !== 'report') return [{ affectedRows: 0 }, []];
      if (tables.client_reports.has(docId)) throw dupError('Duplicate report');
      tables.client_reports.set(docId, { document_id: docId, payload, revision: 1 });
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('UPDATE client_reports r JOIN documents d')) {
      const [payload, wid, docId, revision] = params;
      const d = tables.documents.get(docId);
      const r = tables.client_reports.get(docId);
      if (!d || d.workspace_id !== wid || d.archived_at != null || d.status === 'approved' || !r || r.revision !== revision) return [{ affectedRows: 0 }, []];
      r.payload = payload; r.revision += 1;
      return [{ affectedRows: 1 }, []];
    }

    // Team & invitations
    if (sql.startsWith('SELECT a.id, a.email, m.role FROM memberships m JOIN accounts a')) {
      const rows = tables.memberships.filter(m => m.workspace_id === params[0])
        .map(m => {
          const a = tables.accounts.get(m.account_id);
          return a ? { id: a.id, email: a.email, role: m.role } : null;
        }).filter(Boolean).sort((a, b) => a.email.localeCompare(b.email));
      return [rows, []];
    }
    if (sql.startsWith('SELECT public_id AS id, email, role, expires_at AS expiresAt FROM team_invites')) {
      const rows = [...tables.team_invites.values()]
        .filter(inv => inv.workspace_id === params[0] && inv.expires_at > now)
        .map(inv => ({ id: inv.public_id, email: inv.email, role: inv.role, expiresAt: inv.expires_at }));
      return [rows, []];
    }
    if (sql.startsWith('DELETE FROM team_invites WHERE workspace_id=? AND public_id=?')) {
      for (const [k, inv] of tables.team_invites) {
        if (inv.workspace_id === params[0] && inv.public_id === params[1]) {
          tables.team_invites.delete(k);
          return [{ affectedRows: 1 }, []];
        }
      }
      return [{ affectedRows: 0 }, []];
    }
    if (sql.startsWith('DELETE FROM team_invites WHERE workspace_id=? AND expires_at<=UTC_TIMESTAMP()')) {
      let count = 0;
      for (const [k, inv] of tables.team_invites) {
        if (inv.workspace_id === params[0] && inv.expires_at <= now) { tables.team_invites.delete(k); count++; }
      }
      return [{ affectedRows: count }, []];
    }
    if (sql.startsWith('SELECT COUNT(*) AS total FROM team_invites WHERE workspace_id=?')) {
      const total = [...tables.team_invites.values()].filter(inv => inv.workspace_id === params[0]).length;
      return [[{ total }], []];
    }
    if (sql.startsWith('SELECT COUNT(*) AS count FROM memberships WHERE workspace_id=?')) {
      const count = tables.memberships.filter(m => m.workspace_id === params[0]).length;
      return [[{ count }], []];
    }
    if (sql.startsWith('INSERT INTO team_invites')) {
      const [token_hash, workspace_id, email, role, public_id] = params;
      tables.team_invites.set(token_hash, {
        token_hash, workspace_id, email, role, public_id, expires_at: new Date(Date.now() + 7 * 86400 * 1000),
      });
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith("UPDATE memberships SET role=? WHERE workspace_id=? AND account_id=? AND role <> 'owner'")) {
      const [role, wid, aid] = params;
      const m = tables.memberships.find(item => item.workspace_id === wid && item.account_id === aid && item.role !== 'owner');
      if (!m) return [{ affectedRows: 0 }, []];
      m.role = role;
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith("DELETE FROM memberships WHERE workspace_id=? AND account_id=? AND role <> 'owner'")) {
      const idx = tables.memberships.findIndex(item => item.workspace_id === params[0] && item.account_id === params[1] && item.role !== 'owner');
      if (idx === -1) return [{ affectedRows: 0 }, []];
      tables.memberships.splice(idx, 1);
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('SELECT workspace_id FROM team_invites WHERE token_hash=? AND email=?')) {
      const inv = tables.team_invites.get(params[0]);
      return [inv && inv.email === params[1] && inv.expires_at > now ? [{ workspace_id: inv.workspace_id }] : [], []];
    }
    if (sql.startsWith('SELECT role FROM team_invites WHERE token_hash=? AND email=?')) {
      const inv = tables.team_invites.get(params[0]);
      return [inv && inv.email === params[1] && inv.expires_at > now ? [{ role: inv.role }] : [], []];
    }
    if (sql.startsWith('SELECT account_id FROM memberships WHERE workspace_id=?')) {
      return [tables.memberships.filter(m => m.workspace_id === params[0]).map(m => ({ account_id: m.account_id })), []];
    }
    if (sql.startsWith('DELETE FROM team_invites WHERE token_hash=?')) {
      const existed = tables.team_invites.delete(params[0]);
      return [{ affectedRows: existed ? 1 : 0 }, []];
    }

    // AI drafting & reservations & daily budget
    if (sql.startsWith('DELETE FROM draft_reservations WHERE workspace_id=? AND expires_at<=UTC_TIMESTAMP()')) {
      let count = 0;
      for (const [k, r] of tables.draft_reservations) {
        if (r.workspace_id === params[0] && r.expires_at <= now) { tables.draft_reservations.delete(k); count++; }
      }
      return [{ affectedRows: count }, []];
    }
    if (sql.startsWith('SELECT (SELECT COUNT(*) FROM draft_usage WHERE ')) {
      const [wid, allKinds, kindKey, isTrial] = params;
      const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
      const match = item => item.workspace_id === wid && (allKinds || item.kind === kindKey) && (isTrial || item.created_at >= monthStart);
      const u = [...tables.draft_usage.values()].filter(match).length;
      const r = [...tables.draft_reservations.values()].filter(match).length;
      return [[{ count: u + r }], []];
    }
    if (sql.startsWith('INSERT INTO gemini_daily_budget')) {
      const today = toIsoDate(now);
      if (!tables.gemini_daily_budget.has(today)) tables.gemini_daily_budget.set(today, { budget_date: today, attempts: 0 });
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('UPDATE gemini_daily_budget SET attempts=attempts+1')) {
      const today = toIsoDate(now);
      const row = tables.gemini_daily_budget.get(today);
      if (!row || row.attempts >= params[0]) return [{ affectedRows: 0 }, []];
      row.attempts += 1;
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('INSERT INTO draft_reservations VALUES')) {
      const [id, workspace_id, kind] = params;
      tables.draft_reservations.set(id, { id, workspace_id, kind, created_at: now, expires_at: new Date(Date.now() + 120_000) });
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('DELETE FROM draft_reservations WHERE id=? AND workspace_id=?')) {
      const r = tables.draft_reservations.get(params[0]);
      if (!r || r.workspace_id !== params[1]) return [{ affectedRows: 0 }, []];
      tables.draft_reservations.delete(params[0]);
      return [{ affectedRows: 1 }, []];
    }
    if (sql.startsWith('INSERT INTO draft_usage (id, workspace_id, kind, created_at)')) {
      const [id, wid] = params;
      const r = tables.draft_reservations.get(id);
      if (!r || r.workspace_id !== wid || r.expires_at <= now) return [{ affectedRows: 0 }, []];
      tables.draft_usage.set(id, { id: r.id, workspace_id: r.workspace_id, kind: r.kind, created_at: r.created_at });
      return [{ affectedRows: 1 }, []];
    }

    return [[], []];
  }

  return {
    isMock: true,
    on() {},
    async query(sql, params) { return runQuery(sql, params); },
    async execute(sql, params) { return runQuery(sql, params); },
    async getConnection() {
      let txSnapshot = null;
      let txDepth = 0;
      return {
        async beginTransaction() {
          if (txDepth === 0) txSnapshot = snapshotTables();
          txDepth += 1;
        },
        async commit() {
          txDepth = 0;
          txSnapshot = null;
        },
        async rollback() {
          if (txSnapshot) restoreTables(txSnapshot);
          txDepth = 0;
          txSnapshot = null;
        },
        release() {
          if (txSnapshot) {
            restoreTables(txSnapshot);
            txSnapshot = null;
            txDepth = 0;
          }
        },
        async query(sql, params) { return runQuery(sql, params); },
        async execute(sql, params) { return runQuery(sql, params); },
      };
    },
    async end() {},
  };
}
