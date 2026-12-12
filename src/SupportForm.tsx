import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Check, Copy, FileText, Mail, Sparkles } from 'lucide-react';
import { api, ApiError } from './api';
import { brand } from './brand';
import { Button, Input } from './ui';

type SupportTemplate = {
  id: string;
  label: string;
  subject: string;
  body: string;
};

const SUPPORT_TEMPLATES: SupportTemplate[] = [
  {
    id: 'sop-report',
    label: 'SOP or report issue',
    subject: 'ScribeOps support: SOP or client report draft',
    body: [
      'What I was trying to do:',
      'Document type (SOP / Client report / Other):',
      'What happened vs. what I expected:',
    ].join('\n\n'),
  },
  {
    id: 'upload-metrics',
    label: 'CSV / XLSX / PDF upload',
    subject: 'ScribeOps support: Report file upload',
    body: [
      'File format (CSV / XLSX / PDF):',
      'Approximate file size:',
      'Error message or unexpected column result:',
    ].join('\n\n'),
  },
  {
    id: 'pdf-branding',
    label: 'PDF branding & export',
    subject: 'ScribeOps support: PDF branding or export',
    body: [
      'Document name or type:',
      'What needs adjusting in the exported PDF (logo / color / layout):',
    ].join('\n\n'),
  },
  {
    id: 'account-billing',
    label: 'Account, export, or billing',
    subject: 'ScribeOps support: Account or billing question',
    body: [
      'Workspace name:',
      'What I need help with (member access / data export / billing):',
    ].join('\n\n'),
  },
];

const CUSTOM_PLAN_TEMPLATES: SupportTemplate[] = [
  {
    id: 'agency-team',
    label: 'Agency / multi-client team',
    subject: 'ScribeOps custom plan: Agency team',
    body: [
      'Approximate clients or Business Memory profiles needed:',
      'Estimated monthly SOPs and client reports:',
      'Timeline to get started:',
    ].join('\n\n'),
  },
  {
    id: 'ops-department',
    label: 'Operations department',
    subject: 'ScribeOps custom plan: Operations team',
    body: [
      'Departments or teams using ScribeOps:',
      'Expected monthly document volume:',
      'Specific branding or review workflow requirements:',
    ].join('\n\n'),
  },
];

export default function SupportForm({ custom = false }: { custom?: boolean }) {
  const templates = custom ? CUSTOM_PLAN_TEMPLATES : SUPPORT_TEMPLATES;
  const [available, setAvailable] = useState<boolean>();
  const [selectedId, setSelectedId] = useState<string>(templates[0].id);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [teamSize, setTeamSize] = useState('');
  const [message, setMessage] = useState(templates[0].body);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const messageRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    let active = true;
    void api<{ available: boolean }>('/support')
      .then((result) => {
        if (active) setAvailable(result.available);
      })
      .catch(() => {
        if (active) setAvailable(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const activeTemplate = templates.find((t) => t.id === selectedId) ?? templates[0];

  function applyTemplate(template: SupportTemplate) {
    setSelectedId(template.id);
    setMessage(template.body);
    setCopied(false);
    messageRef.current?.focus();
  }

  function buildFormattedEmailBody() {
    const details = [
      name.trim() ? `Name: ${name.trim()}` : '',
      email.trim() ? `Reply email: ${email.trim()}` : '',
      custom && company.trim() ? `Company: ${company.trim()}` : '',
      custom && teamSize.trim() ? `Team members: ${teamSize.trim()}` : '',
    ].filter(Boolean);

    return [...details, details.length ? '' : '', message.trim()].filter((line, idx, arr) => !(line === '' && idx === 0) && !(line === '' && arr[idx - 1] === '')).join('\n');
  }

  const mailtoSubject = activeTemplate.subject;
  const mailtoHref = `mailto:${brand.supportEmail}?subject=${encodeURIComponent(mailtoSubject)}&body=${encodeURIComponent(buildFormattedEmailBody())}`;

  async function handleCopy() {
    const fullText = `To: ${brand.supportEmail}\nSubject: ${mailtoSubject}\n\n${buildFormattedEmailBody()}`;
    try {
      await navigator.clipboard?.writeText(fullText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setError('Copy is unavailable in this browser. Use the email button or copy from the text box.');
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (available === false) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      await api('/support', 'POST', { ...fields, topic: custom ? 'custom-plan' : 'support' });
      setSent(true);
    } catch (problem) {
      setError(problem instanceof ApiError ? problem.message : 'The message could not be sent. Try again or use the email button.');
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="support-sent-card" role="status">
        <p>Your message was sent. We’ll reply by email.</p>
        <Button
          tone="neutral"
          onClick={() => {
            setSent(false);
            setMessage(activeTemplate.body);
          }}
        >
          Send another message
        </Button>
      </div>
    );
  }

  return (
    <form className="support-form" onSubmit={submit}>
      <div className="support-template-box">
        <div className="support-template-head">
          <Sparkles size={16} aria-hidden="true" />
          <span>Quick message templates</span>
        </div>
        <div className="support-template-list" role="group" aria-label="Choose a support message template">
          {templates.map((template) => (
            <button
              key={template.id}
              type="button"
              className={`support-template-chip ${selectedId === template.id ? 'support-template-chip--active' : ''}`}
              aria-pressed={selectedId === template.id}
              onClick={() => applyTemplate(template)}
            >
              <FileText size={15} aria-hidden="true" />
              <span>{template.label}</span>
            </button>
          ))}
        </div>
      </div>

      {available === false && (
        <p className="support-offline-note" role="status">
          Direct form delivery is offline right now — pick a quick template below, edit your note, and open it ready-to-send in your email app or copy it in one click.
        </p>
      )}

      <div className="support-form-row">
        <Input
          label="Name"
          name="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required={available !== false}
          maxLength={100}
          autoComplete="name"
          placeholder="Your name"
        />
        <Input
          label="Work email"
          name="email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required={available !== false}
          maxLength={254}
          autoComplete="email"
          placeholder="you@company.com"
        />
      </div>

      {custom && (
        <div className="support-form-row">
          <Input
            label="Company"
            name="company"
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            required={available !== false}
            maxLength={120}
            autoComplete="organization"
          />
          <Input
            label="Team members"
            name="teamSize"
            type="number"
            value={teamSize}
            onChange={(e) => setTeamSize(e.target.value)}
            required={available !== false}
            min={1}
            max={50000}
          />
        </div>
      )}

      <label className="field">
        <span>Message (editable template)</span>
        <textarea
          ref={messageRef}
          name="message"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          required
          maxLength={3000}
          rows={6}
        />
      </label>

      <div hidden>
        <label>
          Leave this blank <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      {custom && available !== false && (
        <label className="support-consent-check">
          <input type="checkbox" name="consent" required />
          <span>ScribeOps can email me about this request.</span>
        </label>
      )}

      {error && (
        <p role="alert" className="tag tag--warning">
          {error}
        </p>
      )}

      <div className="support-form-actions">
        {available === false ? (
          <>
            <a className="button button--primary" href={mailtoHref}>
              <Mail size={17} aria-hidden="true" />
              <span>{custom ? 'Open custom plan email' : 'Open pre-filled email'}</span>
            </a>
            <Button tone="neutral" onClick={() => void handleCopy()}>
              {copied ? <Check size={17} aria-hidden="true" /> : <Copy size={17} aria-hidden="true" />}
              <span>{copied ? 'Copied template' : 'Copy template'}</span>
            </Button>
          </>
        ) : (
          <>
            <Button type="submit" tone="primary" disabled={busy}>
              {busy ? 'Sending…' : 'Send message'}
            </Button>
            <Button tone="neutral" onClick={() => void handleCopy()}>
              {copied ? <Check size={17} aria-hidden="true" /> : <Copy size={17} aria-hidden="true" />}
              <span>{copied ? 'Copied' : 'Copy text'}</span>
            </Button>
          </>
        )}
      </div>

      <span role="status" className="sr-only">
        {copied ? 'Support template copied to clipboard.' : ''}
      </span>
    </form>
  );
}
