import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { api, ApiError } from './api';
import { brand } from './brand';
import { Button, Input } from './ui';

export default function SupportForm({ custom = false }: { custom?: boolean }) {
  const [available, setAvailable] = useState<boolean>();
  useEffect(() => {
    let active = true;
    void api<{ available: boolean }>('/support').then(result => {
      if (active) setAvailable(result.available);
    }).catch(() => {});
    return () => { active = false; };
  }, []);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      await api('/support', 'POST', { ...fields, topic: custom ? 'custom-plan' : 'support' });
      setSent(true);
    } catch (problem) {
      setError(problem instanceof ApiError ? problem.message : 'The message could not be sent. Try again or email support.');
    } finally {
      setBusy(false);
    }
  }

  if (available === false) return <div role="status">
    <p>Online messages are unavailable right now. Email us directly.</p>
    <a className="button button--neutral" href={'mailto:' + brand.supportEmail + (custom ? '?subject=ScribeOps%20custom%20plan' : '')}>
      {custom ? 'Email us about a custom plan' : 'Email support'}
    </a>
  </div>;
  if (sent) return <p role="status">Your message was sent. We’ll reply by email.</p>;
  return <form className="support-form" onSubmit={submit}>
    <Input label="Name" name="name" required maxLength={100} autoComplete="name" />
    <Input label="Work email" name="email" type="email" required maxLength={254} autoComplete="email" />
    {custom && <>
      <Input label="Company" name="company" required maxLength={120} autoComplete="organization" />
      <Input label="Team members" name="teamSize" type="number" required min={1} max={50000} />
    </>}
    <label className="field">What do you need?
      <textarea name="message" required maxLength={3000} rows={5} />
    </label>
    <div hidden><label>Leave this blank <input name="website" tabIndex={-1} autoComplete="off" /></label></div>
    {custom && <label><input type="checkbox" name="consent" required /> ScribeOps can email me about this request.</label>}
    {error && <p role="alert">{error} <a className="text-link" href={'mailto:' + brand.supportEmail}>Email support</a></p>}
    <Button type="submit" tone="primary" disabled={busy}>{busy ? 'Sending…' : 'Send message'}</Button>
  </form>;
}
