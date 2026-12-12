import commercial from '../config/commercial.json' with { type: 'json' };
import { api, getAuthToken } from './api';
import { sitePath } from './site-path';
import { refundPolicy } from './commercial-copy';
import { useState, useEffect } from 'react';
import { initializePaddle } from '@paddle/paddle-js';
import { Button } from './ui';

type BillingDetails = {
  available: boolean;
  mode?: 'sandbox' | 'production';
  editable?: boolean;
  plans?: { id: string; name: string; usd: number; operations?: number; reports?: number }[];
  subscription?: { plan: string | null; status: string; periodEnd: number | null } | null;
  trialEnds?: number | null;
  checkoutPlan?: string | null;
  checkoutPending?: boolean;
  usage?: {
    resetDate: string | null;
    trial: boolean;
    perAccount?: boolean;
    counters: { key: string; used: number; limit: number | null; remaining?: number }[];
  };
};

async function request<T>(path: string, body?: object): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const result = await fetch(path, {
    method: body ? 'POST' : 'GET',
    headers: Object.keys(headers).length ? headers : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await result.json().catch(() => ({}));
  if (!result.ok) throw new Error(data.error ?? 'Billing is unavailable right now.');
  return data as T;
}

function dateLabel(timestamp: number) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(timestamp);
}

const counterLabels: Record<string, string> = {
  seats: 'Team members',
  profiles: 'Business Memory profiles',
  ai: 'AI drafts',
  operations: 'SOPs & other operations drafts',
  reports: 'Client reports',
};

function Usage({ usage }: { usage: NonNullable<BillingDetails['usage']> }) {
  return (
    <section className="panel settings-panel">
      <h2>Workspace usage</h2>
      <dl className="billing-usage">
        {usage.counters.map(({ key, used, limit, remaining }) => {
          const limitReached = limit !== null && (used >= limit || remaining === 0);
          return (
            <div key={key} className={limitReached ? 'usage-card usage-card--limit' : 'usage-card'}>
              <dt className="flex items-center justify-between gap-2 flex-wrap">
                <span>{counterLabels[key] ?? key}</span>
                {limitReached && <span className="tag tag--warning">Limit reached</span>}
              </dt>
              <dd>
                <span className="tabular-nums">
                  {used}
                  {limit === null ? ' used' : ' of ' + limit + ' used'}
                </span>
                {remaining !== undefined && (
                  <small>{limitReached ? 'Limit reached · Upgrade or free a slot to add more' : `${remaining} left`}</small>
                )}
                {limit !== null && (
                  <progress className="usage-meter" aria-label={counterLabels[key] ?? key} value={Math.min(used, limit)} max={limit} />
                )}
              </dd>
            </div>
          );
        })}
      </dl>
      {usage.perAccount && <p>Your monthly draft limits are shared across all your Business workspaces.</p>}
      {usage.trial ? (
        <p>These limits cover your whole free trial.</p>
      ) : (
        usage.resetDate && (
          <p>
            AI draft limits reset at midnight UTC on{' '}
            <time dateTime={usage.resetDate}>
              {new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(usage.resetDate))}
            </time>
            .
          </p>
        )
      )}
    </section>
  );
}

function PaidPlanNotice({ workspaceId }: { workspaceId: string }) {
  const path = '/workspaces/' + workspaceId + '/paid-plan-notification';
  const [subscribed, setSubscribed] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    void api<{ subscribed: boolean }>(path)
      .then((result) => {
        if (active) setSubscribed(result.subscribed);
      })
      .catch(() => {
        if (active) setError('The email preference could not load. Reload this page to try again.');
      });
    return () => {
      active = false;
    };
  }, [path]);

  async function update(value: boolean) {
    const previous = subscribed;
    setSubscribed(value);
    setBusy(true);
    setStatus('');
    setError('');
    try {
      const result = await api<{ subscribed: boolean }>(path, 'PUT', { subscribed: value });
      setSubscribed(result.subscribed);
      setStatus(result.subscribed ? 'Email preference saved.' : 'You have opted out.');
    } catch {
      setSubscribed(previous);
      setError('The email preference could not be saved. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="billing-notice">
      <h3>Get notified about paid plans</h3>
      <label>
        <input
          type="checkbox"
          checked={subscribed ?? false}
          disabled={busy || subscribed === undefined}
          onChange={(event) => void update(event.target.checked)}
        />{' '}
        Email me when paid plans open
      </label>
      {status && <p role="status">{status}</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

const afterTrialExplanation =
  'No payment card is collected during the trial, so nothing is charged automatically when it ends. After the trial expires, editing and creating new documents pauses in read-only mode — your existing documents remain viewable, approved PDFs can still be downloaded, and you can export all your workspace data in Settings anytime.';

export default function Billing({ workspaceId, owner }: { workspaceId: string; owner: boolean }) {
  const path = sitePath('/api/workspaces/' + workspaceId + '/billing');
  const [details, setDetails] = useState<BillingDetails | null>(null);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void request<BillingDetails>(path)
      .then((result) => {
        if (active) setDetails(result);
      })
      .catch(() => {
        if (active) setError('Billing status could not be loaded.');
      });
    return () => {
      active = false;
    };
  }, [path]);

  async function perform(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    setFeedback('');
    try {
      await action();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Billing is unavailable.');
    } finally {
      setBusy(false);
    }
  }

  async function checkout(plan: string) {
    const result = await request<{ transactionId: string; mode: 'sandbox' | 'production'; token: string }>(
      path + '/checkout',
      { plan },
    );
    const paddle = await initializePaddle({ token: result.token, environment: result.mode });
    if (!paddle) throw new Error('Paddle Checkout could not load. You can resume this checkout from Billing.');
    paddle.Checkout.open({
      transactionId: result.transactionId,
      settings: {
        successUrl: new URL(sitePath('/?workspace=1#billing'), location.origin).href,
      },
    });
    setFeedback('Paddle Checkout opened. Billing updates after Paddle confirms the subscription.');
  }

  const [today] = useState(Date.now);
  const daysLeft = details?.trialEnds ? Math.max(0, Math.ceil((details.trialEnds - today) / 86400000)) : null;
  const activePlan = details?.plans?.find(({ id }) => id === details?.subscription?.plan);

  if (details?.available === false) {
    return (
      <div className="billing-layout workspace-page-stack">
        <section className="panel settings-panel">
          <h2>{details.trialEnds ? 'Free trial' : 'Your plan'}</h2>
          {details.editable && daysLeft !== null && (
            <p className="billing-days">
              <strong>
                {daysLeft} {daysLeft === 1 ? 'day' : 'days'} left
              </strong>{' '}
              in your free trial
            </p>
          )}
          {details.trialEnds && (
            <p>
              {details.editable ? 'Ends' : 'Ended'}{' '}
              <time dateTime={new Date(details.trialEnds).toISOString()}>{dateLabel(details.trialEnds)}</time>.
            </p>
          )}
          <div className="trial-explain-box">
            <h3>What happens when the trial ends</h3>
            <p>{afterTrialExplanation}</p>
          </div>
          <PaidPlanNotice workspaceId={workspaceId} />
        </section>

        {details.usage && <Usage usage={details.usage} />}

        <section className="panel settings-panel">
          <h2>What each paid plan includes</h2>
          <ul className="billing-plan-grid">
            {commercial.plans.map((plan) => (
              <li key={plan.id}>
                <h3>{plan.name}</h3>
                <ul>
                  <li>
                    {plan.seats} {plan.seats === 1 ? 'team member' : 'team members'}
                  </li>
                  <li>
                    {plan.profiles ?? 'Unlimited'} Business Memory {plan.profiles === 1 ? 'profile' : 'profiles'}
                  </li>
                  {plan.operations === undefined ? (
                    <li>One monthly limit shared by drafts and reports</li>
                  ) : (
                    <>
                      <li>{plan.operations} operations drafts per month</li>
                      <li>{plan.reports} client reports per month</li>
                    </>
                  )}
                </ul>
              </li>
            ))}
          </ul>
          <a className="text-link" href={sitePath('/pricing#compare-plans')}>
            See full plan comparison
          </a>
        </section>

        <section className="panel settings-panel">
          <h2>Refund policy</h2>
          <p>{refundPolicy}</p>
        </section>
      </div>
    );
  }

  return (
    <div className="billing-layout workspace-page-stack">
      <section className="panel settings-panel" aria-labelledby="billing-heading">
        <h2 id="billing-heading">Billing</h2>
        {!details && !error && <p role="status">Loading billing status…</p>}
        {details?.mode === 'sandbox' && <p className="tag">Paddle sandbox · no real charges</p>}
        {details?.subscription && (
          <div>
            <p>
              {activePlan?.name ?? 'Subscription'} · {details.subscription.status}
            </p>
            {details.subscription.periodEnd && <p>Current billing period ends {dateLabel(details.subscription.periodEnd)}.</p>}
          </div>
        )}
        {details && !details.subscription && details.trialEnds && (
          <>
            <p>
              {details.editable ? 'Your no-card trial ends' : 'Your no-card trial ended'} {dateLabel(details.trialEnds)}.
            </p>
            <div className="trial-explain-box">
              <h3>What happens when the trial ends</h3>
              <p>{afterTrialExplanation}</p>
            </div>
          </>
        )}
        {details && !details.subscription && owner && (!details.checkoutPending || details.checkoutPlan) && (
          <ul className="grid gap-2">
            {details.plans?.map((plan) => (
              <li key={plan.id}>
                <Button
                  tone={details.checkoutPlan === plan.id ? 'primary' : 'neutral'}
                  disabled={busy || Boolean(details.checkoutPlan && details.checkoutPlan !== plan.id)}
                  onClick={() => void perform(() => checkout(plan.id))}
                >
                  {details.checkoutPlan === plan.id ? 'Resume' : 'Choose'} {plan.name} · US${plan.usd} / month
                </Button>
              </li>
            ))}
          </ul>
        )}
        {details && !details.subscription && owner && (
          <p className="muted">Paddle shows the final total and applicable taxes before payment.</p>
        )}
        {details?.checkoutPending && owner && (
          <section className="grid gap-2">
            <h3>Pending checkout</h3>
            {details.checkoutPlan ? (
              <Button
                disabled={busy}
                onClick={() =>
                  void perform(async () => {
                    await request(path + '/recover', {});
                    setDetails(await request<BillingDetails>(path));
                    setFeedback('Canceled checkout cleared.');
                  })
                }
              >
                Clear a canceled checkout
              </Button>
            ) : (
              <p>Contact support to reconcile this checkout before starting another.</p>
            )}
          </section>
        )}
        {details?.subscription && owner && (
          <Button
            tone="primary"
            disabled={busy}
            onClick={() =>
              void perform(async () => {
                const { url } = await request<{ url: string }>(path + '/portal', {});
                location.assign(url);
              })
            }
          >
            Manage or cancel subscription
          </Button>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={busy}
            onClick={() =>
              void perform(async () => {
                setDetails(await request<BillingDetails>(path));
                setFeedback('Billing status refreshed.');
              })
            }
          >
            Refresh billing status
          </Button>
        </div>
        {error && <p role="alert">{error}</p>}
        <p>
          {refundPolicy}{' '}
          <a className="text-link" href={sitePath('/contact')}>
            Ask for a refund
          </a>
        </p>
        {feedback && (
          <p role="status" aria-label="Billing status">
            {busy ? 'Working…' : feedback}
          </p>
        )}
      </section>
      {details?.usage && <Usage usage={details.usage} />}
    </div>
  );
}
