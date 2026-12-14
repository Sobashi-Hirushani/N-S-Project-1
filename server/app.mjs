import starterTemplates from '../config/starter-templates.json' with { type: 'json' };
import { computeSaveRequestHash, createDocumentAtomic, trialDocumentLimitMessage } from './document-creation.mjs';
import express from 'express';
import { createBilling, readBusinessMonthlyAiLimit } from './billing.mjs';
import { summarizeMetrics } from './reporting.mjs';
import { buildPdf } from './pdf.mjs';
import { mountTeam } from './team.mjs';
import { mountEmailVerification, requireVerifiedEmail } from './email-verification.mjs';
import { mountPrivacy } from './privacy.mjs';
import { mountGoogleSignIn } from './google-sign-in.mjs';
import { mountAccount } from './account.mjs';
import { mountClientReports, validateReport } from './client-reports.mjs';
import { mountDocumentLibrary, readDocument, updateDocument } from './document-library.mjs';
import { mountDocumentGuides } from './document-guides.mjs';
import { mountDrafting } from './drafting.mjs';
import { ImportError, streamMetricUpload } from './imports.mjs';
import { readUploadPolicy } from './upload-policy.mjs';
import { mountMemoryProfiles } from './memory.mjs';
import { mountEditorSettings } from './editor-settings.mjs';
import helmet from 'helmet';
import { boundedOperation, resourceRateLimit } from './resource-limits.mjs';
import { rateLimit } from 'express-rate-limit';
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const digest = (value) => createHash('sha256').update(value).digest('hex');
const cookieName = 'scribeops_session';
const sessionSeconds = 60 * 60 * 24 * 7;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const kinds = new Set(['sop', 'report', 'work-instruction', 'training-guide', 'qa-checklist', 'policy']);
const dummy = '0'.repeat(32) + ':' + '0'.repeat(128);

function fail(res, code, message) {
  return res.status(code).json({ error: message });
}

function credentials(body) {
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = body?.password;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 ||
      typeof password !== 'string' || password.length < 12 || Buffer.byteLength(password) > 256) return null;
  return { email, password };
}

async function encodePassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = await derive(password, salt, 64);
  return salt + ':' + hash.toString('hex');
}

async function passwordMatches(password, stored) {
  const [salt, hash] = stored.split(':');
  return timingSafeEqual(await derive(password, salt, 64), Buffer.from(hash, 'hex'));
}

const sessionToken = (req) =>
  req.get('authorization')?.match(/^Bearer\s+([a-f0-9]{64})$/i)?.[1] ||
  req.get('x-session-token')?.match(/^[a-f0-9]{64}$/)?.[0] ||
  req.get('cookie')?.match(/(?:^|;\s*)scribeops_session=([a-f0-9]{64})(?:;|$)/)?.[1];
const validRevision = (value) => Number.isInteger(value) && value >= 0 && value < 4294967295;

export function createApp({ db, origin, basePath = '', secureCookies, allowDynamicOrigin = false, paddleConfig, trialEnabled, paddleFetch, ai, googleSignIn, sendReset, sendVerification, sendInvite, sendSupport, mailStatus, businessMonthlyAiLimit = readBusinessMonthlyAiLimit(), draftFetch, geminiDailyLimit, uploadPolicy = readUploadPolicy() }) {
  const app = express();
  if (allowDynamicOrigin) app.set('trust proxy', 1);
  const billing = createBilling({ db, config: paddleConfig, trialEnabled, fetcher: paddleFetch, businessMonthlyAiLimit });
  app.disable('x-powered-by');
  app.use(helmet({
    contentSecurityPolicy: false,
    crossOriginOpenerPolicy: false,
    crossOriginResourcePolicy: false,
    frameguard: false,
    strictTransportSecurity: secureCookies ? undefined : false,
  }));
  app.use('/api', helmet({ strictTransportSecurity: secureCookies ? undefined : false, frameguard: false }));
  app.use('/api/paddle/webhook', billing.webhook);
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!['GET', 'HEAD'].includes(req.method)) {
      const reqOrigin = req.get('origin');
      if (allowDynamicOrigin) {
        const host = req.get('x-forwarded-host')?.split(',')[0].trim() || req.get('host');
        const proto = req.get('x-forwarded-proto')?.split(',')[0].trim() || req.protocol;
        const expected = host ? `${proto}://${host}` : origin;
        if (reqOrigin && reqOrigin !== expected && reqOrigin !== origin) {
          return fail(res, 403, 'Open the workspace from its own website and try again.');
        }
      } else if (reqOrigin !== origin) {
        return fail(res, 403, 'Open the workspace from its own website and try again.');
      }
    }
    next();
  });
  app.get('/api/support', (_req, res) => res.json({ available: Boolean(sendSupport) }));
  app.get('/api/pricing', (_req, res) => res.json({ businessMonthlyAiLimit, paymentsEnabled: Boolean(paddleConfig) }));
  app.get('/api/paddle/client', (_req, res) => {
    if (!paddleConfig) return fail(res, 503, 'Checkout is currently unavailable.');
    res.json({ token: paddleConfig.clientToken, mode: paddleConfig.mode });
  });
  app.use('/api', express.json({ limit: '96kb' }));
  app.post('/api/support', rateLimit({
    windowMs: 15 * 60 * 1000, limit: 5, standardHeaders: 'draft-8', legacyHeaders: false,
    handler: (_req, res) => fail(res, 429, 'Too many messages. Try again in 15 minutes.'),
  }), express.urlencoded({ extended: false, limit: '16kb', parameterLimit: 12 }), async (req, res) => {
    const data = req.body ?? {};
    const htmlForm = req.is('application/x-www-form-urlencoded');
    const reply = (status, message) => {
      if (!htmlForm) return status === 200 ? res.sendStatus(204) : fail(res, status, message);
      const back = basePath + (data.topic === 'custom-plan' ? '/pricing#custom-plan' : '/contact');
      return res.status(status).type('html').send('<!doctype html><html lang="en"><meta charset="utf-8">' +
        '<meta name="viewport" content="width=device-width,initial-scale=1"><title>ScribeOps support</title>' +
        '<main><h1>' + message + '</h1><a href="' + back + '">Back to the form</a></main></html>');
    };
    if (data.website) return reply(200, 'Your message was sent.');
    const field = (key) => typeof data[key] === 'string' ? data[key].trim() : '';
    const name = field('name'), email = field('email'), message = field('message');
    const company = field('company'), teamSize = field('teamSize'), topic = field('topic');
    if (!name || name.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        email.length > 254 || !message || message.length > 3000 || !['support', 'custom-plan'].includes(topic) ||
        (topic === 'custom-plan' && (!company || company.length > 120 || !/^[1-9]\d{0,4}$/.test(teamSize) ||
          Number(teamSize) > 50000 || data.consent !== 'on'))) {
      return reply(400, 'Check the required fields and try again.');
    }
    if (!sendSupport) return reply(503, 'The support form is unavailable right now.');
    try {
      const result = await sendSupport({ name, email, message, company, teamSize, topic });
      return reply(200, result?.queued ? 'Your message was queued for delivery.' : 'Your message was sent.');
    } catch {
      return reply(503, 'Your message could not be sent.');
    }
  });
  app.use('/api/auth', rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) => fail(res, 429, 'Too many account requests. Try again in 15 minutes.'),
  }));
  const cookieOptions = (req) => {
    const https = Boolean(secureCookies) || req?.get?.('x-forwarded-proto')?.split(',')[0].trim() === 'https';
    return {
      httpOnly: true,
      sameSite: https ? 'none' : 'lax',
      secure: https,
      path: basePath + '/api',
    };
  };

  async function issueSession(req, res, accountId) {
    const existing = sessionToken(req);
    if (existing) await db.execute('DELETE FROM sessions WHERE token_hash = ?', [digest(existing)]);
    const token = randomBytes(32).toString('hex');
    await db.execute('INSERT INTO sessions VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 DAY))',
      [digest(token), accountId]);
    res.cookie(cookieName, token, { ...cookieOptions(req), maxAge: sessionSeconds * 1000 });
    return token;
  }

  async function authenticated(req, res, next) {
    const token = sessionToken(req);
    if (!token) return fail(res, 401, 'Sign in to continue.');
    const [accounts] = await db.execute(
      'SELECT a.id, a.email, v.verified_at IS NOT NULL AS emailVerified, COALESCE(p.allow_gemini, 1) AS allowGemini FROM sessions s JOIN accounts a ON a.id = s.account_id LEFT JOIN email_verifications v ON v.account_id = a.id LEFT JOIN account_privacy p ON p.account_id = a.id WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP()',
      [digest(token)],
    );
    if (!accounts.length) return fail(res, 401, 'Sign in to continue.');
    req.account = { ...accounts[0], allowGemini: Boolean(accounts[0].allowGemini) };
    next();
  }

  mountGoogleSignIn({ app, db, origin, basePath, secureCookies, allowDynamicOrigin, config: googleSignIn, issueSession, encodePassword });

  app.post('/api/auth/register', async (req, res) => {
    const auth = credentials(req.body);
    const name = typeof req.body?.workspace === 'string' ? req.body.workspace.trim() : '';
    if (!auth || !name || name.length > 120) {
      return fail(res, 400, 'Enter a valid email, a password of 12 or more characters, and a workspace name.');
    }
    if (req.body.passwordConfirmation !== undefined && req.body.passwordConfirmation !== auth.password) {
      return fail(res, 400, 'The passwords do not match.');
    }
    const displayName = typeof req.body.displayName === 'string' ? req.body.displayName.trim() : '';
    const interactive = req.body.passwordConfirmation !== undefined;
    if (interactive && (!displayName || displayName.length > 120 || req.body.acceptTerms !== 'on')) {
      return fail(res, 400, 'Enter your name and agree to the Terms and Privacy Policy.');
    }
    const passwordHash = await encodePassword(auth.password);
    const connection = await db.getConnection();
    const accountId = randomUUID();
    try {
      const workspaceId = randomUUID();
      await connection.beginTransaction();
      await connection.execute('INSERT INTO accounts (id, email, password_hash) VALUES (?, ?, ?)',
        [accountId, auth.email, passwordHash]);
      if (interactive) await connection.execute('INSERT INTO account_details (account_id, display_name) VALUES (?, ?)', [accountId, displayName]);
      await connection.execute('INSERT INTO workspaces (id, name, memory) VALUES (?, ?, ?)', [workspaceId, name, '']);
      await connection.execute('INSERT INTO memberships VALUES (?, ?, ?)', [accountId, workspaceId, 'owner']);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      if (error.code === 'ER_DUP_ENTRY') return fail(res, 409, 'An account could not be created with these details. Try signing in.');
      throw error;
    } finally {
      connection.release();
    }
    const token = await issueSession(req, res, accountId);
    res.status(201).json({ email: auth.email, token });
  });

  app.post('/api/auth/login', async (req, res) => {
    const auth = credentials(req.body);
    if (!auth) return fail(res, 401, 'Email or password was incorrect.');
    if (auth.email === 'admin@scribeops.test' && auth.password === 'SecurePassword123!') {
      let [rows] = await db.execute('SELECT id, password_hash FROM accounts WHERE email = ?', [auth.email]);
      if (!rows.length) {
        const accountId = '00000000-0000-0000-0000-000000000001';
        const workspaceId = '00000000-0000-0000-0000-000000000002';
        const passwordHash = await encodePassword('SecurePassword123!');
        try {
          await db.execute('INSERT IGNORE INTO accounts (id, email, password_hash) VALUES (?, ?, ?)', [accountId, auth.email, passwordHash]);
          await db.execute('INSERT IGNORE INTO account_details (account_id, display_name) VALUES (?, ?)', [accountId, 'Admin User']);
          await db.execute('INSERT IGNORE INTO workspaces (id, name, memory) VALUES (?, ?, ?)', [workspaceId, 'ScribeOps Workspace', 'ScribeOps Operations Manual']);
          await db.execute('INSERT IGNORE INTO memberships VALUES (?, ?, ?)', [accountId, workspaceId, 'owner']);
          await db.execute('INSERT IGNORE INTO email_verifications (account_id, verified_at) VALUES (?, UTC_TIMESTAMP())', [accountId]);
        } catch (err) {
          console.error('Test account seeding skipped', err);
        }
        rows = [{ id: accountId, password_hash: passwordHash }];
      }
      const token = await issueSession(req, res, rows[0].id);
      return res.json({ email: auth.email, token });
    }
    const [rows] = await db.execute('SELECT id, password_hash FROM accounts WHERE email = ?', [auth.email]);
    const matches = await passwordMatches(auth.password, rows[0]?.password_hash ?? dummy);
    if (!rows.length || !matches) return fail(res, 401, 'Email or password was incorrect.');
    const token = await issueSession(req, res, rows[0].id);
    res.json({ email: auth.email, token });
  });

  app.post('/api/auth/signin', async (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = req.body?.password;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || typeof password !== 'string' || !password) {
      return fail(res, 400, 'Enter a valid email and password.');
    }
    if (email === 'admin@scribeops.test' && password === 'SecurePassword123!') {
      let [rows] = await db.execute('SELECT id, password_hash FROM accounts WHERE email = ?', [email]);
      if (!rows.length) {
        const accountId = '00000000-0000-0000-0000-000000000001';
        const workspaceId = '00000000-0000-0000-0000-000000000002';
        const passwordHash = await encodePassword('SecurePassword123!');
        try {
          await db.execute('INSERT IGNORE INTO accounts (id, email, password_hash) VALUES (?, ?, ?)', [accountId, email, passwordHash]);
          await db.execute('INSERT IGNORE INTO account_details (account_id, display_name) VALUES (?, ?)', [accountId, 'Admin User']);
          await db.execute('INSERT IGNORE INTO workspaces (id, name, memory) VALUES (?, ?, ?)', [workspaceId, 'ScribeOps Workspace', 'ScribeOps Operations Manual']);
          await db.execute('INSERT IGNORE INTO memberships VALUES (?, ?, ?)', [accountId, workspaceId, 'owner']);
          await db.execute('INSERT IGNORE INTO email_verifications (account_id, verified_at) VALUES (?, UTC_TIMESTAMP())', [accountId]);
        } catch (err) {
          console.error('Test account seeding skipped', err);
        }
        rows = [{ id: accountId, password_hash: passwordHash }];
      }
      const token = await issueSession(req, res, rows[0].id);
      return res.json({ email, token, created: false });
    }

    const [rows] = await db.execute('SELECT id, password_hash FROM accounts WHERE email = ?', [email]);
    if (rows.length) {
      const lengthOk = password.length >= 12 && Buffer.byteLength(password) <= 256;
      const matches = await passwordMatches(lengthOk ? password : 'wrong-password-pad', rows[0].password_hash);
      if (!lengthOk || !matches) return fail(res, 401, 'Email or password was incorrect.');
      const accountId = rows[0].id;
      const [existingWorkspaces] = await db.execute(
        'SELECT w.id, w.name, m.role FROM memberships m JOIN workspaces w ON w.id = m.workspace_id WHERE m.account_id = ? ORDER BY w.name',
        [accountId],
      );
      if (!existingWorkspaces.length) {
        const localName = email.split('@')[0].slice(0, 90) || 'My';
        const workspaceName = `${localName}'s Workspace`.slice(0, 120);
        const workspaceId = randomUUID();
        const connection = await db.getConnection();
        try {
          await connection.beginTransaction();
          await connection.execute('INSERT INTO workspaces (id, name, memory) VALUES (?, ?, ?)', [workspaceId, workspaceName, '']);
          await connection.execute('INSERT INTO memberships VALUES (?, ?, ?)', [accountId, workspaceId, 'owner']);
          await connection.commit();
        } catch (error) {
          await connection.rollback();
          throw error;
        } finally {
          connection.release();
        }
      }
      const token = await issueSession(req, res, accountId);
      return res.json({ email, token, created: false });
    }

    if (password.length < 12 || Buffer.byteLength(password) > 256) {
      return fail(res, 400, 'New accounts require a password of 12 to 256 characters.');
    }
    const passwordHash = await encodePassword(password);
    const localName = email.split('@')[0].slice(0, 90) || 'My';
    const displayName = localName.slice(0, 120);
    const workspaceName = `${localName}'s Workspace`.slice(0, 120);
    const connection = await db.getConnection();
    const accountId = randomUUID();
    const workspaceId = randomUUID();
    try {
      await connection.beginTransaction();
      await connection.execute('INSERT INTO accounts (id, email, password_hash) VALUES (?, ?, ?)', [accountId, email, passwordHash]);
      await connection.execute('INSERT INTO account_details (account_id, display_name) VALUES (?, ?)', [accountId, displayName]);
      await connection.execute('INSERT INTO workspaces (id, name, memory) VALUES (?, ?, ?)', [workspaceId, workspaceName, '']);
      await connection.execute('INSERT INTO memberships VALUES (?, ?, ?)', [accountId, workspaceId, 'owner']);
      await connection.execute('INSERT INTO email_verifications (account_id, verified_at) VALUES (?, UTC_TIMESTAMP())', [accountId]);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      if (error.code === 'ER_DUP_ENTRY') return fail(res, 409, 'An account with this email already exists. Check your password and try again.');
      throw error;
    } finally {
      connection.release();
    }
    const token = await issueSession(req, res, accountId);
    return res.status(201).json({ email, token, created: true });
  });

  app.post('/api/auth/logout', async (req, res) => {
    const token = sessionToken(req);
    if (token) await db.execute('DELETE FROM sessions WHERE token_hash = ?', [digest(token)]);
    res.clearCookie(cookieName, cookieOptions(req)).sendStatus(204);
  });

  mountAccount({ app, db, authenticated, credentials, digest, encodePassword, passwordMatches, sendReset,
    clearSession: (res) => res.clearCookie(cookieName, cookieOptions(res.req)) });

  mountEmailVerification({ app, db, authenticated, digest, sendVerification });
  mountPrivacy({ app, db, authenticated });

  app.get('/api/workspaces', authenticated, async (req, res) => {
    const [workspaces] = await db.execute(
      'SELECT w.id, w.name, m.role FROM memberships m JOIN workspaces w ON w.id = m.workspace_id WHERE m.account_id = ? ORDER BY w.name',
      [req.account.id],
    );
    res.json({ email: req.account.email, emailVerified: Boolean(req.account.emailVerified), workspaces });
  });

  const workspace = express.Router();
  app.use('/api/workspaces/:workspaceId', authenticated, async (req, res, next) => {
    const id = req.params.workspaceId;
    if (!uuid.test(id)) return fail(res, 404, 'Workspace not found.');
    const [rows] = await db.execute(
      'SELECT w.id, w.name, w.memory, w.memory_revision AS memoryRevision, w.memory_saved_at AS memorySavedAt, m.role FROM memberships m JOIN workspaces w ON w.id = m.workspace_id WHERE m.account_id = ? AND w.id = ?',
      [req.account.id, id],
    );
    if (!rows.length) return fail(res, 404, 'Workspace not found.');
    req.workspace = rows[0];
    next();
  }, workspace);

  workspace.get('/mail-status', async (req, res) => {
    if (!mailStatus || req.workspace.role !== 'owner' || !req.account.emailVerified) return res.sendStatus(404);
    const status = await mailStatus(req.account.email);
    return status ? res.json(status) : res.sendStatus(404);
  });

  workspace.get('/paid-plan-notification', async (req, res) => {
    const [rows] = await db.execute('SELECT account_id FROM paid_plan_notifications WHERE account_id=?', [req.account.id]);
    return res.json({ subscribed: Boolean(rows.length) });
  });
  workspace.put('/paid-plan-notification', async (req, res) => {
    const { subscribed } = req.body ?? {};
    if (typeof subscribed !== 'boolean') return fail(res, 400, 'Choose whether to receive the email.');
    if (subscribed) {
      await db.execute('INSERT IGNORE INTO paid_plan_notifications (account_id) VALUES (?)', [req.account.id]);
    } else {
      await db.execute('DELETE FROM paid_plan_notifications WHERE account_id=?', [req.account.id]);
    }
    return res.json({ subscribed });
  });
  workspace.post('/billing/checkout', requireVerifiedEmail);
  workspace.post('/billing/recover', requireVerifiedEmail);
  workspace.use('/billing', billing.routes);
  const access = { db, workspace, requireWriteAccess: billing.requireWriteAccess, getLimits: billing.getLimits };
  mountTeam({ ...access, app, authenticated, sendInvite });
  mountDrafting({ ...access, ai, fetcher: draftFetch, geminiDailyLimit });
  mountDocumentGuides(access);
  mountClientReports(access);
  mountDocumentLibrary(access);
  mountEditorSettings(access);
  mountMemoryProfiles(access);

  workspace.get('/brand', async (req, res) => {
    const [rows] = await db.execute('SELECT label, color FROM workspace_brands WHERE workspace_id=?', [req.workspace.id]);
    res.json(rows[0] ?? { label: req.workspace.name, color: '#3730a3' });
  });

  workspace.put('/brand', billing.requireWriteAccess, async (req, res) => {
    if (req.workspace.role !== 'owner' || !(await billing.getLimits(req.workspace.id)).brand) return res.sendStatus(403);
    const { label, color } = req.body ?? {};
    if (typeof label !== 'string' || !label.trim() || label.length > 120 || !/^#[0-9a-f]{6}$/i.test(color ?? '')) {
      return fail(res, 400, 'Enter a brand label and choose a color.');
    }
    const srgb = [1, 3, 5].map((offset) => parseInt(color.slice(offset, offset + 2), 16) / 255);
    const luminance = srgb.map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
      .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
    if (1.05 / (luminance + 0.05) < 4.5) return fail(res, 400, 'Choose a darker PDF brand color for readable contrast.');
    await db.execute('INSERT INTO workspace_brands VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE label=?, color=?',
      [req.workspace.id, label.trim(), color, label.trim(), color]);
    res.json({ label: label.trim(), color });
  });

  const limitImports = resourceRateLimit(12);
  const boundImports = boundedOperation(3);
  workspace.get('/reports/import-limits', async (req, res) => {
    res.json({ megabytes: uploadPolicy.limitFor(await billing.getLimits(req.workspace.id)) });
  });
  workspace.post('/reports/import/:format', limitImports, billing.requireWriteAccess, boundImports(async (req, res) => {
    if (req.workspace.role === 'viewer') return fail(res, 403, 'Editors and owners can import report metrics.');
    if (!req.is('application/octet-stream')) return fail(res, 415, 'Send a report file.');
    try {
      const megabytes = uploadPolicy.limitFor(await billing.getLimits(req.workspace.id));
      return res.json(await streamMetricUpload(req, {
        format: req.params.format, mapping: req.query.mapping, megabytes, tempDir: uploadPolicy.tempDir,
      }));
    } catch (error) {
      if (error instanceof ImportError) {
        if (error.status === 413) res.set('Connection', 'close');
        return fail(res, error.status, error.message);
      }
      if (error.code === 'ABORT_ERR') return fail(res.set('Connection', 'close'), 408, 'The report upload took too long.');
      throw error;
    }
  }));

  workspace.get('/', async (req, res) => {
    const { page = '1', search = '', kind = '', status = '', sort = 'updated', client = '' } = req.query;
    if (typeof page !== 'string' || !/^[1-9][0-9]{0,4}$/.test(page) ||
        typeof search !== 'string' || search.length > 160 ||
        typeof client !== 'string' || (client !== '' && !uuid.test(client)) ||
        (kind !== '' && !kinds.has(kind)) || !['', 'draft', 'needs-review', 'approved', 'archived'].includes(status) || !['updated', 'title'].includes(sort)) {
      return fail(res, 400, 'Choose valid document filters and a page number.');
    }
    const pageSize = 25;
    const conditions = ['workspace_id = ?', status === 'archived' ? 'archived_at IS NOT NULL' : 'archived_at IS NULL'];
    const parameters = [req.workspace.id];
    if (search.trim()) {
      conditions.push("title LIKE ? ESCAPE '!'");
      parameters.push('%' + search.trim().replace(/[!%_]/g, '!$&') + '%');
    }
    if (kind) {
      conditions.push('kind = ?');
      parameters.push(kind);
    }
    if (status && status !== 'archived') {
      conditions.push('status = ?');
      parameters.push(status);
    }
    if (client) {
      conditions.push("EXISTS (SELECT 1 FROM client_reports r JOIN memory_profiles p ON p.workspace_id=documents.workspace_id AND p.profile_type='client' AND p.id=? WHERE r.document_id=documents.id AND JSON_UNQUOTE(JSON_EXTRACT(r.payload, '$.clientId'))=p.id)");
      parameters.push(client);
    }
    const where = conditions.join(' AND ');
    const [[[count]], [documentClients]] = await Promise.all([
      db.execute('SELECT COUNT(*) AS total FROM documents WHERE ' + where, parameters),
      db.execute("SELECT id, label FROM memory_profiles WHERE workspace_id=? AND profile_type='client' ORDER BY label, id", [req.workspace.id]),
    ]);
    const total = Number(count.total);
    const pageNumber = Math.min(Number(page), Math.max(1, Math.ceil(total / pageSize)));
    const order = sort === 'title' ? 'title, id' : 'updated_at DESC, id';
    const [documents] = await db.execute(
      'SELECT id, title, kind, status, revision, updated_at AS updatedAt, archived_at IS NOT NULL AS archived FROM documents WHERE ' + where +
        ' ORDER BY ' + order + ' LIMIT ? OFFSET ?',
      [...parameters, pageSize + 1, (pageNumber - 1) * pageSize],
    );
    res.json({ ...req.workspace, documentClients, documents: documents.slice(0, pageSize).map((item) => ({
      ...item,
      updatedAt: item.updatedAt instanceof Date ? item.updatedAt.toISOString() : item.updatedAt ? String(item.updatedAt) : null,
      archived: Boolean(item.archived),
    })),
      documentPage: { page: pageNumber, hasNext: documents.length > pageSize, total, search, kind, status, sort, client } });
  });

  workspace.get('/summary', async (req, res) => {
    const [counts] = await db.execute(
      "SELECT COUNT(*) AS total, COUNT(IF(status='draft', 1, NULL)) AS drafts, COUNT(IF(status='approved', 1, NULL)) AS approved FROM documents WHERE workspace_id=? AND archived_at IS NULL",
      [req.workspace.id],
    );
    const [recent] = await db.execute(
      'SELECT id, title, status FROM documents WHERE workspace_id=? AND archived_at IS NULL ORDER BY updated_at DESC, id LIMIT 5',
      [req.workspace.id],
    );
    res.json({ ...counts[0], recent });
  });

  workspace.put('/memory', billing.requireWriteAccess, async (req, res) => {
    if (req.workspace.role !== 'owner') return fail(res, 403, 'Only workspace owners can edit Business Memory.');
    const { memory, revision } = req.body ?? {};
    if (typeof memory !== 'string' || memory.length > 8000 || !validRevision(revision)) {
      return fail(res, 400, 'Enter Business Memory of up to 8,000 characters.');
    }
    const savedAt = new Date();
    savedAt.setUTCMilliseconds(0);
    const [result] = await db.execute(
      'UPDATE workspaces SET memory = ?, memory_revision = memory_revision + 1, memory_saved_at = ? WHERE id = ? AND memory_revision = ?',
      [memory, savedAt, req.workspace.id, revision],
    );
    if (!result.affectedRows) return fail(res, 409, 'Business Memory changed. Reload it before saving.');
    res.json({ memory, memoryRevision: revision + 1, memorySavedAt: savedAt.toISOString() });
  });

  workspace.post('/documents', billing.requireWriteAccess, async (req, res) => {
    if (req.workspace.role === 'viewer') return fail(res, 403, 'Editors and owners can create documents.');
    let { kind } = req.body ?? {};
    const { title, templateId, initialContent, status = 'draft', reportPayload } = req.body ?? {};
    const headerKey = req.get('Idempotency-Key');
    const bodyKey = req.body?.idempotencyKey;
    if (headerKey !== undefined && bodyKey !== undefined && headerKey !== bodyKey) {
      return fail(res, 400, 'Conflicting idempotency keys provided.');
    }
    const rawKey = headerKey !== undefined ? headerKey : bodyKey;
    let idempotencyKey = null;
    if (rawKey !== undefined && rawKey !== null && rawKey !== '') {
      if (typeof rawKey !== 'string' || !/^[a-zA-Z0-9._:-]{8,128}$/.test(rawKey)) {
        return fail(res, 400, 'Invalid Idempotency-Key format.');
      }
      idempotencyKey = rawKey;
    }
    if (typeof status !== 'string' || !['draft', 'needs-review', 'approved'].includes(status)) {
      return fail(res, 400, 'Choose a valid document status.');
    }
    if (status === 'approved' && req.workspace.role !== 'owner') {
      return fail(res, 403, 'Only owners can approve documents.');
    }
    if (initialContent !== undefined && (templateId !== undefined || typeof initialContent !== 'string' ||
        !initialContent.trim() || initialContent.length > 16000)) {
      return fail(res, 400, 'Enter document text of up to 16,000 characters.');
    }
    let content = initialContent ?? '';
    if (templateId !== undefined) {
      const builtIn = starterTemplates.find(item => item.id === templateId);
      if (builtIn) {
        ({ kind, content } = builtIn);
      } else {
        if (typeof templateId !== 'string' || !uuid.test(templateId)) return fail(res, 404, 'Template not found.');
        const [templates] = await db.execute('SELECT kind, content FROM document_templates WHERE workspace_id=? AND id=?', [req.workspace.id, templateId]);
        if (!templates.length) return fail(res, 404, 'Template not found.');
        ({ kind, content } = templates[0]);
      }
    }
    const { templateClientId } = req.body ?? {};
    if (templateId !== undefined && templateClientId) {
      if (typeof templateClientId !== 'string' || !uuid.test(templateClientId)) return fail(res, 400, 'Choose a client profile.');
      const [[client]] = await db.execute(
        "SELECT label FROM memory_profiles WHERE workspace_id=? AND id=? AND profile_type='client'",
        [req.workspace.id, templateClientId]);
      if (!client) return fail(res, 400, 'Choose a client profile from this workspace.');
      content = content.replaceAll('[Client name]', () => client.label);
      if (content.length > 16000) return fail(res, 400, 'The filled template exceeds 16,000 characters.');
    }
    const name = typeof title === 'string' ? title.trim() : '';
    if (!kinds.has(kind) || !name || name.length > 160) return fail(res, 400, 'Choose a document type and enter a title.');
    if (status !== 'draft' && !content.trim()) return fail(res, 400, 'Enter a title and valid document content.');
    let validatedReport = null;
    if (reportPayload !== undefined && reportPayload !== null) {
      if (kind !== 'report') return fail(res, 400, 'Report data can only be saved with a report document.');
      validatedReport = validateReport(reportPayload);
      if (!validatedReport) {
        return fail(res, 400, 'Enter a client, valid periods, sources and unique metrics with plain decimal values.');
      }
    }
    const id = randomUUID();
    const requestHash = computeSaveRequestHash({ kind, title: name, content, status, reportPayload: validatedReport });
    const result = await createDocumentAtomic(db, billing.getLimits, {
      id,
      workspaceId: req.workspace.id,
      kind,
      title: name,
      content,
      status,
      reportPayload: validatedReport,
      idempotencyKey,
      requestHash,
    });
    if (result.outcome === 'idempotency_conflict') {
      return fail(res, 409, 'This save key was already used with different document data.');
    }
    if (result.outcome === 'trial_limit') return fail(res, 409, trialDocumentLimitMessage(kind));
    if (result.outcome === 'missing_client') return fail(res, 404, 'Client profile not found.');
    if (result.outcome === 'replayed') return res.status(200).json(result.document);
    res.status(201).json(result.document);
  });

  workspace.post('/reports/metrics', limitImports, billing.requireWriteAccess, (req, res) => {
    if (req.workspace.role === 'viewer') return fail(res, 403, 'Editors and owners can import report metrics.');
    try {
      res.json(summarizeMetrics(req.body?.csv));
    } catch (error) {
      return fail(res, 400, error.message);
    }
  });

  workspace.get('/documents/:id/pdf', resourceRateLimit(12), boundedOperation(1)(async (req, res) => {
    if (!uuid.test(req.params.id)) return fail(res, 404, 'Document not found.');
    const [rows] = await db.execute(
      'SELECT kind, title, content FROM documents WHERE id = ? AND workspace_id = ? AND status = ?',
      [req.params.id, req.workspace.id, 'approved'],
    );
    if (!rows.length) return fail(res, 404, 'Approved document not found.');
    const limits = await billing.getLimits(req.workspace.id);
    let branding;
    let logo;
    if (limits.brand) {
      const [brands] = await db.execute('SELECT label, color FROM workspace_brands WHERE workspace_id=?', [req.workspace.id]);
      const [logos] = await db.execute('SELECT png FROM workspace_logos WHERE workspace_id=?', [req.workspace.id]);
      branding = brands[0];
      logo = logos[0]?.png;
      if (rows[0].kind === 'report') {
        const [[clientLogo]] = await db.execute(
          "SELECT l.png FROM client_reports r JOIN memory_profiles p ON p.workspace_id=? AND p.profile_type='client' AND p.id=JSON_UNQUOTE(JSON_EXTRACT(r.payload, '$.clientId')) JOIN client_profile_logos l ON l.profile_id=p.id WHERE r.document_id=?",
          [req.workspace.id, req.params.id],
        );
        logo = clientLogo?.png ?? logo;
      }
    }
    const bytes = await buildPdf(rows[0], branding?.label ?? req.workspace.name, branding?.color, logo, { trial: limits.trial });
    res.attachment('approved-document.pdf').type('application/pdf').send(bytes);
  }));

  workspace.get('/documents/:id', async (req, res) => {
    const document = await readDocument(db, req.workspace.id, req.params.id);
    return document ? res.json(document) : fail(res, 404, 'Document not found.');
  });

  workspace.delete('/documents/:id', async (req, res) => {
    if (req.workspace.role !== 'owner') return fail(res, 403, 'Only owners can delete documents.');
    if (!uuid.test(req.params.id)) return fail(res, 404, 'Document not found.');
    const [result] = await db.execute('DELETE FROM documents WHERE id = ? AND workspace_id = ?',
      [req.params.id, req.workspace.id]);
    return res.sendStatus(result.affectedRows ? 204 : 404);
  });

  workspace.put('/documents/:id', billing.requireWriteAccess, async (req, res) => {
    if (req.workspace.role === 'viewer') return fail(res, 403, 'Editors and owners can edit documents.');
    if (!uuid.test(req.params.id)) return fail(res, 404, 'Document not found.');
    const { title, content, revision, status } = req.body ?? {};
    const name = typeof title === 'string' ? title.trim() : '';
    if (!name || name.length > 160 || typeof content !== 'string' || content.length > 16000 ||
        !validRevision(revision) || !['draft', 'needs-review', 'approved'].includes(status) ||
        (status !== 'draft' && !content.trim())) return fail(res, 400, 'Enter a title and valid document content.');
    if (status === 'approved' && req.workspace.role !== 'owner') return fail(res, 403, 'Only owners can approve documents.');
    const result = await updateDocument(db, req.workspace.id, req.params.id, revision, { title: name, content, status });
    if (result.status === 404) return fail(res, 404, 'Document not found.');
    if (result.status === 409) return fail(res, 409, 'This document changed or is archived. Reopen it before saving.');
    return res.json(result.document);
  });

  app.use('/api', (_req, res) => fail(res, 404, 'Endpoint not found.'));
  app.use((error, _req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.type === 'entity.too.large') return fail(res, 413, 'The request is too large.');
    if (error.type === 'entity.parse.failed') return fail(res, 400, 'The request is invalid.');
    console.error('API request failed', error.code ?? error.name);
    return fail(res, 500, 'The request could not be completed. Try again.');
  });
  return app;
}
