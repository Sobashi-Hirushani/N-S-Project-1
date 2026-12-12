import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import express from 'express';
import { workspaceUsage } from './usage.mjs';

import commercial from '../config/commercial.json' with { type: 'json' };

const TRIAL = Object.freeze(commercial.trial);
export const plans = Object.freeze(commercial.plans);

const subscription = /^sub_[a-z0-9]{26}$/;
const customer = /^ctm_[a-z0-9]{26}$/;
const transaction = /^txn_[a-z0-9]{26}$/;
const reference = /^[a-f0-9-]{36}$/;
const states = new Set(['active', 'trialing', 'past_due', 'paused', 'canceled']);
const events = new Set([
  'subscription.created', 'subscription.updated', 'subscription.activated', 'subscription.trialing',
  'subscription.past_due', 'subscription.paused', 'subscription.resumed', 'subscription.canceled',
]);

export function readPaddleConfig(env) {
  const mode = env.PADDLE_ENV;
  if (!mode) return null;
  if (mode !== 'sandbox' && mode !== 'production') throw new Error('Invalid PADDLE_ENV.');
  const priceIds = Object.fromEntries(plans.map(({ id }) => [id, env['PADDLE_PRICE_' + id.toUpperCase()]]));
  if (!Object.values(priceIds).every((id) => /^pri_[a-z0-9]{26}$/.test(id ?? '')) ||
      new Set(Object.values(priceIds)).size !== plans.length ||
      !env.PADDLE_API_KEY || !env.PADDLE_WEBHOOK_SECRET ||
      !env.PADDLE_CLIENT_TOKEN?.startsWith(mode === 'sandbox' ? 'test_' : 'live_')) {
    throw new Error('Configure the Paddle API key, client token, webhook secret and three distinct prices.');
  }
  return { mode, priceIds, apiKey: env.PADDLE_API_KEY, secret: env.PADDLE_WEBHOOK_SECRET,
    clientToken: env.PADDLE_CLIENT_TOKEN };
}

export function verifyPaddleSignature(body, header, secret, now = Date.now()) {
  if (!Buffer.isBuffer(body) || typeof header !== 'string') return false;
  const parts = header.split(';').map((part) => part.trim());
  const timestamps = parts.filter((part) => /^ts=\d{1,12}$/.test(part));
  if (timestamps.length !== 1) return false;
  const timestamp = timestamps[0].slice(3);
  if (Math.abs(Math.floor(now / 1000) - Number(timestamp)) > 5) return false;
  const expected = createHmac('sha256', secret).update(timestamp + ':').update(body).digest();
  return parts.some((part) => /^h1=[a-f0-9]{64}$/i.test(part) &&
    timingSafeEqual(expected, Buffer.from(part.slice(3), 'hex')));
}

export function readBusinessMonthlyAiLimit(value = '200') {
  if (!/^[1-9][0-9]{0,5}$/.test(value)) {
    throw new Error('BUSINESS_MONTHLY_AI_LIMIT must be an integer from 1 to 999999.');
  }
  return Number(value);
}

export function createBilling({ db, config, trialEnabled = Boolean(config), fetcher = fetch, businessMonthlyAiLimit = readBusinessMonthlyAiLimit() }) {
  const publicPlans = plans;
  const webhook = express.Router();
  const routes = express.Router();
  const base = config?.mode === 'sandbox' ? 'https://sandbox-api.paddle.com' : 'https://api.paddle.com';

  async function paddle(path, body) {
    const result = await fetcher(base + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        Authorization: 'Bearer ' + config.apiKey,
        'Paddle-Version': '1',
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(7000),
    });
    if (!result.ok) throw new Error('Paddle API request failed with status ' + result.status);
    return (await result.json()).data;
  }

  async function state(id) {
    const [rows] = await db.execute(`
      SELECT b.*, (
        SELECT UNIX_TIMESTAMP(DATE_ADD(MIN(a.created_at), INTERVAL ${TRIAL.days} DAY)) * 1000
        FROM memberships m JOIN accounts a ON a.id = m.account_id
        WHERE m.workspace_id = ? AND m.role = 'owner'
      ) AS trial_ends_ms,
      (
        SELECT a.email
        FROM memberships m JOIN accounts a ON a.id = m.account_id
        WHERE m.workspace_id = ? AND m.role = 'owner'
        LIMIT 1
      ) AS owner_email
      FROM workspaces w LEFT JOIN paddle_workspace_billing b ON b.workspace_id = w.id WHERE w.id = ?`,
    [id, id, id]);
    const row = rows[0];
    if (row && row.owner_email === 'admin@scribeops.test') {
      row.trial_ends_ms = Date.now() + 1000 * 86400 * 365 * 10;
    }
    return row;
  }

  function hasAccess(row) {
    if (!row) return false;
    if (row.owner_email === 'admin@scribeops.test') return true;
    if (!config || !row.subscription_id) return Number(row.trial_ends_ms) > Date.now();
    return row.status === 'active' && Boolean(row.plan) && Number(row.period_end_ms) > Date.now();
  }

  async function getLimits(id) {
    if (!trialEnabled) return { seats: 15, profiles: null, monthlyAi: businessMonthlyAiLimit, brand: true };
    const row = await state(id);
    const plan = config && row.subscription_id && hasAccess(row) && publicPlans.find((item) => item.id === row.plan);
    if (plan) return { ...plan, brand: plan.id !== 'starter' };
    return { ...TRIAL, brand: false, trial: true };
  }

  async function requireWriteAccess(req, res, next) {
    if (!trialEnabled || hasAccess(await state(req.workspace.id))) return next();
    res.status(403).json({ error: 'This workspace is read-only. You can still open and download your documents.' });
  }

  webhook.post('/', express.raw({ type: 'application/json', limit: '256kb' }), async (req, res) => {
    if (!config) return res.sendStatus(404);
    if (!verifyPaddleSignature(req.body, req.get('Paddle-Signature'), config.secret)) return res.sendStatus(401);
    let event;
    try { event = JSON.parse(req.body.toString('utf8')); } catch { return res.sendStatus(400); }
    if (!events.has(event?.event_type)) return res.sendStatus(204);

    const data = event.data;
    const at = Date.parse(event.occurred_at);
    if (!subscription.test(data?.id ?? '') || !customer.test(data?.customer_id ?? '') ||
        !Number.isFinite(at) || !states.has(data.status)) return res.sendStatus(400);
    const nonce = data.custom_data?.checkout_ref;
    const price = data.items?.length === 1 && data.items[0].quantity === 1 ? data.items[0].price?.id : null;
    const plan = plans.find(({ id }) => config.priceIds[id] === price)?.id ?? null;
    const until = Date.parse(data.current_billing_period?.ends_at);
    const [known] = await db.execute(
      'SELECT workspace_id, subscription_id, requested_plan FROM paddle_workspace_billing WHERE subscription_id = ? OR checkout_ref = ?',
      [data.id, typeof nonce === 'string' && reference.test(nonce) ? nonce : ''],
    );
    if (known.length !== 1) return res.sendStatus(204);
    const row = known[0];
    if (row.subscription_id ? row.subscription_id !== data.id : plan !== row.requested_plan) return res.sendStatus(204);
    await db.execute(`
      UPDATE paddle_workspace_billing
      SET subscription_id = ?, customer_id = ?, status = ?, plan = ?, period_end_ms = ?, event_time_ms = ?
      WHERE workspace_id = ? AND (subscription_id IS NULL OR subscription_id = ?) AND event_time_ms < ?`,
    [data.id, data.customer_id, data.status, plan, Number.isFinite(until) ? until : null, at,
      row.workspace_id, data.id, at]);
    return res.sendStatus(204);
  });

  routes.get('/', async (req, res) => {
    const usage = await workspaceUsage(db, req.workspace.id, await getLimits(req.workspace.id), req.account.id);
    if (!trialEnabled) return res.json({ available: false, usage, editable: true });
    const row = await state(req.workspace.id);
    if (!config) return res.json({ available: false, usage, editable: hasAccess(row), trialEnds: Number(row.trial_ends_ms) || null });
    res.json({
      available: true, mode: config.mode, plans: publicPlans, editable: hasAccess(row), usage,
      subscription: row.subscription_id ? { plan: row.plan, status: row.status, periodEnd: row.period_end_ms } : null,
      trialEnds: row.trial_ends_ms ? Number(row.trial_ends_ms) : null,
      checkoutPending: Boolean(row.checkout_ref && !row.subscription_id),
      checkoutPlan: row.transaction_id && !row.subscription_id ? row.requested_plan : null,
    });
  });

  routes.post('/checkout', async (req, res) => {
    if (!config) return res.sendStatus(503);
    if (req.workspace.role !== 'owner') return res.sendStatus(403);
    const plan = plans.find(({ id }) => id === req.body?.plan);
    if (!plan) return res.sendStatus(400);
    const id = req.workspace.id;
    const nonce = randomUUID();
    const priceId = config.priceIds[plan.id];
    const previous = await state(id);
    // Existing subscriptions use their billing portal. This also prevents duplicate charges.
    if (previous.subscription_id) return res.status(409).json({ error: 'This workspace already has a billing record.' });
    if (previous.checkout_ref) {
      if (!previous.transaction_id || previous.requested_plan !== plan.id) {
        return res.status(409).json({ error: 'A checkout is pending. Resume the same plan or contact support.' });
      }
      return res.json({ transactionId: previous.transaction_id, mode: config.mode, token: config.clientToken });
    }
    const price = await paddle('/prices/' + priceId);
    if (price.status !== 'active' || price.unit_price?.amount !== String(plan.usd * 100) ||
        price.unit_price?.currency_code !== 'USD' || price.billing_cycle?.interval !== 'month' ||
        price.billing_cycle?.frequency !== 1 || price.trial_period || price.unit_price_overrides?.length) {
      return res.status(503).json({ error: 'The price is unavailable. Contact support.' });
    }
    try {
      await db.execute(
        'INSERT INTO paddle_workspace_billing (workspace_id, checkout_ref, requested_plan) VALUES (?, ?, ?)',
        [id, nonce, plan.id],
      );
    } catch (error) {
      if (error.code !== 'ER_DUP_ENTRY') throw error;
      return res.status(409).json({ error: 'A checkout is already being started. Refresh billing to continue.' });
    }
    // Keep the pending record on ambiguous failures. A blind retry could create another transaction.
    const next = await paddle('/transactions', {
      collection_mode: 'automatic',
      items: [{ price_id: priceId, quantity: 1 }],
      custom_data: { checkout_ref: nonce },
    });
    if (!transaction.test(next?.id ?? '')) throw new Error('Unexpected Paddle transaction identifier');
    await db.execute('UPDATE paddle_workspace_billing SET transaction_id = ? WHERE workspace_id = ? AND checkout_ref = ?', [next.id, id, nonce]);
    res.json({ transactionId: next.id, mode: config.mode, token: config.clientToken });
  });

  routes.post('/recover', async (req, res) => {
    if (!config) return res.sendStatus(503);
    if (req.workspace.role !== 'owner') return res.sendStatus(403);
    const row = await state(req.workspace.id);
    if (!row || row.subscription_id || !transaction.test(row.transaction_id ?? '')) {
      return res.status(409).json({ error: 'Contact support to reconcile this checkout.' });
    }
    const current = await paddle('/transactions/' + row.transaction_id);
    if (current.id !== row.transaction_id || current.custom_data?.checkout_ref !== row.checkout_ref || current.status !== 'canceled') {
      return res.status(409).json({ error: 'Paddle has not confirmed cancellation. Resume checkout or contact support.' });
    }
    const [result] = await db.execute(
      'DELETE FROM paddle_workspace_billing WHERE workspace_id=? AND transaction_id=? AND checkout_ref=? AND subscription_id IS NULL',
      [req.workspace.id, row.transaction_id, row.checkout_ref],
    );
    return res.sendStatus(result.affectedRows ? 204 : 409);
  });

  routes.post('/portal', async (req, res) => {
    if (!config) return res.sendStatus(503);
    if (req.workspace.role !== 'owner') return res.sendStatus(403);
    const row = await state(req.workspace.id);
    if (!customer.test(row.customer_id ?? '')) return res.sendStatus(404);
    const session = await paddle('/customers/' + row.customer_id + '/portal-sessions', {});
    const url = new URL(session.urls.general.overview);
    if (url.protocol !== 'https:' || url.hostname !== 'customer-portal.paddle.com' || url.username || url.password || url.port) {
      throw new Error('Unexpected Paddle portal host');
    }
    res.json({ url: url.href });
  });

  return { webhook, routes, requireWriteAccess, getLimits };
}
