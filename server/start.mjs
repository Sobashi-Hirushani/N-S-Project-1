try { process.loadEnvFile(); } catch { /* ignore missing .env file */ }
import { createMailQueue, readMailQueueKey } from './mail-queue.mjs';
import { migrateMailOutbox } from './migrations/006-mail-outbox.mjs';
import { migrateDocumentSaveIdempotency } from './migrations/007-document-save-idempotency.mjs';
import { readUploadPolicy } from './upload-policy.mjs';
import { migrateBusinessDraftUsage } from './migrations/005-business-draft-usage.mjs';
import express from 'express';
import commercial from '../config/commercial.json' with { type: 'json' };
import nodemailer from 'nodemailer';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile, writeFile } from 'node:fs/promises';
import { createPool } from 'mysql2/promise';
import { migrateInvitationManagement } from './migrations/004-invitation-management.mjs';
import { migrateDocumentLibrary } from './migrations/003-document-archive.mjs';
import { migrateMemoryProfiles } from './migrations/002-memory-profiles.mjs';
import { migrateSafetyIndexes } from './migrations/001-safety-indexes.mjs';
import { readGeminiDailyLimit } from './drafting.mjs';
import { createApp } from './app.mjs';
import { mountPublicPages } from './public-pages.mjs';
import { readBusinessMonthlyAiLimit } from './billing.mjs';
import { createMockDb } from './mock-db.mjs';

const { DATABASE_URL, SITE_URL, APP_ORIGIN = SITE_URL, NODE_ENV, PORT = '3000' } = process.env;
const port = Number(PORT);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Set a valid application PORT.');

const production = NODE_ENV === 'production';
const migrateOnly = process.argv.includes('--migrate');
if (production && !APP_ORIGIN) throw new Error('Set SITE_URL or APP_ORIGIN to the production HTTPS origin.');
if ((production || migrateOnly) && !DATABASE_URL) throw new Error('Set DATABASE_URL to a persistent database.');

const allowDynamicOrigin = !APP_ORIGIN;
const origin = new URL(APP_ORIGIN || `http://127.0.0.1:${port}`);
if (APP_ORIGIN && (origin.origin !== APP_ORIGIN || (NODE_ENV === 'production' && origin.protocol !== 'https:'))) {
  throw new Error('APP_ORIGIN must be the exact browser origin. Production requires HTTPS.');
}
const { DATABASE_CA_FILE, DATABASE_SERVER_KEY_FILE } = process.env;
const basePath = process.env.BASE_PATH ?? '';
if (basePath && !/^(?:\/[a-zA-Z0-9_-]+)+$/.test(basePath)) {
  throw new Error('BASE_PATH must be a slash-prefixed path, without a trailing slash.');
}

let db;
if (DATABASE_URL) {
  let pool;
  try {
    const database = new URL(DATABASE_URL);
    if (DATABASE_SERVER_KEY_FILE && (NODE_ENV === 'production' || !['127.0.0.1', 'localhost'].includes(database.hostname))) {
      throw new Error('A pinned database authentication key is only supported for local testing. Use TLS for a remote database.');
    }
    pool = createPool({
      uri: DATABASE_URL,
      connectionLimit: 5,
      timezone: 'Z',
      queueLimit: 25,
      ...(DATABASE_CA_FILE && { ssl: { ca: await readFile(DATABASE_CA_FILE), verifyIdentity: true } }),
      ...(DATABASE_SERVER_KEY_FILE && { serverPublicKey: await readFile(DATABASE_SERVER_KEY_FILE, 'utf8') }),
    });
    pool.on('connection', (connection) => {
      connection.query("SET time_zone='+00:00'");
    });
    await pool.query('SELECT 1');
    db = pool;
  } catch {
    await pool?.end().catch(() => {});
    if (production || migrateOnly) throw new Error('Could not connect to the database. Check the database credentials, host and TLS settings.');
    console.warn('[AI Studio] MySQL database not connected — using in-memory mock database.');
    db = createMockDb();
  }
} else {
  console.warn('[AI Studio] DATABASE_URL not set — using in-memory mock database');
  db = createMockDb();
}

async function migrate() {
  if (db.isMock) {
    console.log('Mock workspace database active; skipping SQL migrations');
    return;
  }
  const sql = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
  for (const statement of sql.split(';').map((item) => item.trim()).filter(Boolean)) {
    await db.query(statement);
  }
  await migrateSafetyIndexes(db);
  await migrateMemoryProfiles(db);
  await migrateDocumentLibrary(db);
  await migrateInvitationManagement(db);
  await migrateBusinessDraftUsage(db);
  await migrateMailOutbox(db);
  await migrateDocumentSaveIdempotency(db);
  const [memoryTimestamp] = await db.execute("SELECT COLUMN_NAME FROM information_schema.columns WHERE table_schema=DATABASE() AND TABLE_NAME='workspaces' AND COLUMN_NAME='memory_saved_at'");
  if (!memoryTimestamp.length) await db.query('ALTER TABLE workspaces ADD COLUMN memory_saved_at DATETIME NULL');
  const [statuses] = await db.execute("SELECT TABLE_NAME AS tableName, COLUMN_TYPE AS type FROM information_schema.columns WHERE table_schema=DATABASE() AND TABLE_NAME IN ('documents','document_versions') AND COLUMN_NAME='status'");
  for (const name of ['documents', 'document_versions']) {
    if (!statuses.some(column => column.tableName === name && column.type.includes('needs-review'))) {
      await db.query("ALTER TABLE " + name + " MODIFY status ENUM('draft','needs-review','approved') NOT NULL" + (name === 'documents' ? " DEFAULT 'draft'" : ''));
    }
  }
  console.log('Workspace database migrations complete');
}

async function checkDatabaseReadiness() {
  await db.query({
    sql: `SELECT documents.archived_at, workspaces.memory_saved_at, team_invites.public_id
      FROM documents
      JOIN workspaces ON workspaces.id=documents.workspace_id
      LEFT JOIN team_invites ON team_invites.workspace_id=workspaces.id
      LEFT JOIN document_save_idempotency ON document_save_idempotency.document_id=documents.id
      LEFT JOIN client_reports ON client_reports.document_id=documents.id
      LEFT JOIN business_draft_months ON 1=0
      LEFT JOIN business_draft_reservations ON 1=0
      LEFT JOIN mail_outbox ON 1=0
      LEFT JOIN mail_dispatch_attempts ON 1=0
      LEFT JOIN mail_queue_lock ON 1=0
      LIMIT 0`,
    timeout: 3000,
  });
}

if (migrateOnly) {
  try { await migrate(); } finally { await db.end(); }
} else {
  try {
    if (process.env.DB_MIGRATE_ON_START === '1') await migrate();
    if (production) await checkDatabaseReadiness();
  } catch {
    await db.end();
    throw new Error('Database is not ready. Verify connectivity and run npm run db:init before starting the app.');
  }
  const { SMTP_URL, MAIL_FROM } = process.env;
  if (Boolean(SMTP_URL) !== Boolean(MAIL_FROM)) throw new Error('Set both SMTP_URL and MAIL_FROM to enable email.');
  const mail = SMTP_URL ? nodemailer.createTransport({
    url: SMTP_URL, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 25000,
  }) : null;
  const mailQueue = mail && !db.isMock ? createMailQueue(db, readMailQueueKey(process.env.MAIL_QUEUE_ENCRYPTION_KEY), {
    send: message => mail.sendMail({ ...message, from: MAIL_FROM }),
  }) : null;
  const captureDir = NODE_ENV === 'development' ? process.env.DEV_EMAIL_CAPTURE_DIR : undefined;
  const deliverAccountLink = async ({ email, token, accountId }, path, subject, instruction, expiry) => {
    const url = new URL(basePath + path, origin);
    url.hash = new URLSearchParams({ code: token }).toString();
    const text = instruction + ' ' + url.href + '\nThe link expires in ' + expiry + '.';
    if (mailQueue) return mailQueue.enqueue({ to: email, subject, text }, {
      actor: accountId ?? email, ttlSeconds: path === '/invite' ? 604740 : 1740,
    });
    else await writeFile(join(captureDir, randomUUID() + '.json'), JSON.stringify({ email, subject, text }), { flag: 'wx', mode: 0o600 });
  };
  const accountMailAvailable = mailQueue || captureDir;
  const sendReset = accountMailAvailable ? (input) =>
    deliverAccountLink(input, '/reset-password', 'Reset your ScribeOps password', 'Reset your password:', '30 minutes') : undefined;
  const sendVerification = accountMailAvailable ? (input) =>
    deliverAccountLink(input, '/verify-email', 'Verify your ScribeOps email', 'Sign in and open this link to verify your email:', '30 minutes') : undefined;
  const sendInvite = accountMailAvailable ? (input) =>
    deliverAccountLink(input, '/invite', 'Your ScribeOps workspace invitation', 'Open this link and sign in with this email to accept:', 'seven days') : undefined;
  const sendSupport = mailQueue ? ({ name, email, message, company, teamSize, topic }) =>
    mailQueue.enqueue({
      to: process.env.SUPPORT_EMAIL || commercial.supportEmail, replyTo: { address: email, name: '' },
      subject: topic === 'custom-plan' ? 'ScribeOps custom plan request' : 'ScribeOps support request',
      text: [name, email, company, teamSize, '', message].filter(Boolean).join('\n'),
    }, { actor: email, ttlSeconds: 86400 }) : undefined;
  const mailStatus = mailQueue && process.env.MAIL_QUEUE_ADMIN_EMAIL ? email =>
    email === process.env.MAIL_QUEUE_ADMIN_EMAIL.trim().toLowerCase() ? mailQueue.status() : null : undefined;
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env;
  const googleSignIn = GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET ? { clientId: GOOGLE_CLIENT_ID, clientSecret: GOOGLE_CLIENT_SECRET } : undefined;
  const geminiApiKey = (typeof process.env.GEMINI_API_KEY === 'string' && process.env.GEMINI_API_KEY.trim()) || '';
  const geminiModel = (typeof process.env.GEMINI_MODEL === 'string' && process.env.GEMINI_MODEL.trim()) || '';
  if (!geminiApiKey || !geminiModel) {
    console.warn('[AI] GEMINI_API_KEY or GEMINI_MODEL is not set; AI drafting will report not set up until configured in the environment.');
  }
  const ai = geminiApiKey && geminiModel ? { key: geminiApiKey, model: geminiModel } : undefined;
  const app = createApp({ db, origin: origin.origin, basePath, secureCookies: origin.protocol === 'https:', allowDynamicOrigin,
    trialEnabled: process.env.TRIAL_ENABLED !== 'false', ai, googleSignIn, sendReset, sendVerification, sendInvite, sendSupport, mailStatus,
    businessMonthlyAiLimit: readBusinessMonthlyAiLimit(process.env.BUSINESS_MONTHLY_AI_LIMIT),
    geminiDailyLimit: readGeminiDailyLimit(process.env.GEMINI_GLOBAL_DAILY_LIMIT), uploadPolicy: readUploadPolicy(process.env) });
  const { paths: publicPaths, shell } = await mountPublicPages(app, origin, basePath);
  app.get('/health', (_req, res) => res.set('Cache-Control', 'no-store').type('text').send('ok'));
  app.get('/healthz', async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    if (db.isMock) return res.json({ status: 'ok', storage: 'memory' });
    try {
      await checkDatabaseReadiness();
      return res.json({ status: 'ok' });
    } catch {
      return res.status(503).json({ status: 'unavailable' });
    }
  });
  app.get('/robots.txt', (_req, res) => res.type('text').send(
    'User-agent: *\nAllow: /\nSitemap: ' + origin.origin + basePath + '/sitemap.xml\n'));
  app.get('/sitemap.xml', (_req, res) => res.type('application/xml').send(
    '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    publicPaths.map(path => '<url><loc>' + origin.origin + basePath + path + '</loc></url>').join('') + '</urlset>'));
  app.use(express.static(fileURLToPath(new URL('../dist/', import.meta.url))));
  app.use((req, res) => {
    if (req.path.startsWith('/api/') || !req.accepts('html')) return res.sendStatus(404);
    return res.status(404).type('html').send(shell);
  });
  const listener = basePath ? express() : app;
  if (basePath) {
    listener.disable('x-powered-by');
    listener.use((req, res, next) => {
      if (req.path !== basePath) return next();
      return res.redirect(308, basePath + '/' + req.url.slice(basePath.length));
    });
    listener.use(basePath, app);
  }
  const server = listener.listen(port, process.env.APP_BIND ?? '0.0.0.0',
    () => console.log('Workspace API listening on 0.0.0.0:' + port));
  const stopMailQueue = mailQueue?.start();
  function shutdown() {
    const timeout = setTimeout(() => server.closeAllConnections(), 10_000);
    timeout.unref();
    server.close(async () => {
      clearTimeout(timeout);
      await stopMailQueue?.();
      await db.end();
    });
  }
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}
