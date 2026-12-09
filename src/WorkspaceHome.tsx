import { useState } from 'react';
import { BarChart3, BookOpen, CheckCircle2, Files, Plus, Sparkles } from 'lucide-react';
import { brand } from './brand';
import { Button } from './ui';

export type DocumentSummary = {
  total: number; drafts: number; approved: number;
  recent: { id: string; title: string; status: 'draft' | 'needs-review' | 'approved' }[];
};

const guideDismissKey = 'scribeops.overview-guide-dismissed.v1';

export function WorkspaceHome({ summary, canEdit, emailVerified, pending, onOpen, onCreate, onCreateSample }: {
  summary: DocumentSummary; canEdit: boolean; emailVerified: boolean;
  pending: boolean; onOpen: (id: string) => void; onCreate: (kind: 'sop' | 'report') => void;
  onCreateSample?: () => void;
}) {
  const [guideDismissed, setGuideDismissed] = useState(() => {
    try { return localStorage.getItem(guideDismissKey) === '1'; }
    catch { return false; }
  });
  const showChecklist = !guideDismissed && (summary.total === 0 || summary.approved === 0);
  const resumeItem = summary.recent.find((item) => item.status !== 'approved');

  function dismissChecklist() {
    setGuideDismissed(true);
    try { localStorage.setItem(guideDismissKey, '1'); }
    catch { /* Ignore unavailable browser storage. */ }
  }

  return <div className="workspace-overview-stack">
    {resumeItem && <section className="resume-banner" aria-label="Continue where you left off">
      <div className="resume-banner-copy">
        <span className="eyebrow">Continue where you left off</span>
        <strong>{resumeItem.title}</strong>
        <span className={resumeItem.status === 'needs-review' ? 'tag tag--warning' : 'tag'}>
          {resumeItem.status === 'needs-review' ? 'Needs review' : 'Draft in progress'}
        </span>
      </div>
      <Button tone="primary" disabled={pending} onClick={() => onOpen(resumeItem.id)}>Resume editing</Button>
    </section>}

    <div className="metric-grid">
      {[
        { label: 'Documents', value: summary.total, Icon: Files },
        { label: 'Drafts', value: summary.drafts, Icon: BookOpen },
        { label: 'Approved', value: summary.approved, Icon: BarChart3 },
      ].map(({ label, value, Icon }) => <section className="panel metric" key={label}>
        <div className="metric-top"><h2>{label}</h2><span className="tile"><Icon size={19} aria-hidden="true" /></span></div>
        <p className="metric-value">{value}</p>
      </section>)}
    </div>

    {showChecklist && <section className="panel settings-panel onboarding-panel" aria-labelledby="getting-started-heading">
      <div className="onboarding-head">
        <div>
          <h2 id="getting-started-heading">How to get started in 3 simple steps</h2>
          <p className="muted">No setup knowledge needed. Move through these in any order.</p>
        </div>
        <Button tone="quiet" onClick={dismissChecklist}>Hide guide</Button>
      </div>
      <ol className="onboarding-steps">
        <li className="onboarding-step">
          <span className="onboarding-step-num" aria-hidden="true">1</span>
          <h3>Teach ScribeOps your style</h3>
          <p>Add plain notes about how your team writes and who approves work. You stay in control of what is shared.</p>
          <a className="text-link" href="#memory">Open Business Memory</a>
        </li>
        <li className={summary.total > 0 ? 'onboarding-step onboarding-step--done' : 'onboarding-step'}>
          <span className="onboarding-step-num" aria-hidden="true">{summary.total > 0 ? '✓' : '2'}</span>
          <h3>Build your first document</h3>
          <p>Answer a few short everyday questions for an SOP, or enter figures for a client report.</p>
          {canEdit ? <Button tone="primary" onClick={() => onCreate('sop')}>Create SOP</Button>
            : <a className="text-link" href="#documents">Browse documents</a>}
        </li>
        <li className={summary.approved > 0 ? 'onboarding-step onboarding-step--done' : 'onboarding-step'}>
          <span className="onboarding-step-num" aria-hidden="true">{summary.approved > 0 ? '✓' : '3'}</span>
          <h3>Check, approve, and export PDF</h3>
          <p>Review the finished draft with your team, approve it, and download a clean PDF with your branding.</p>
          <a className="text-link" href="#templates">Browse starter templates</a>
        </li>
      </ol>
    </section>}

    <section className="panel settings-panel" aria-labelledby="workspace-actions">
      <h2 id="workspace-actions">Documents and Business Memory</h2>
      <p className="muted">Choose what you want to work on next.</p>
      {canEdit && <div className="quick-start-grid">
        <div className="quick-start-card">
          <h3>Step-by-step procedure (SOP)</h3>
          <p>Turn a repeatable task into clear steps anyone on your team can follow.</p>
          <Button tone="primary" onClick={() => onCreate('sop')}><Plus size={17} aria-hidden="true" />Create SOP</Button>
        </div>
        <div className="quick-start-card">
          <h3>Client results report</h3>
          <p>Enter metrics or upload a CSV, check the math automatically, and export a PDF.</p>
          <Button onClick={() => onCreate('report')}>Create client report</Button>
        </div>
        <div className="quick-start-card">
          <h3>Ready-made templates</h3>
          <p>Start faster with built-in templates for onboarding, QA checks, and monthly reports.</p>
          <a className="button button--neutral" href="#templates">Browse templates</a>
        </div>
      </div>}
      <div className="flex flex-wrap gap-2">
        {summary.total === 0 && canEdit && onCreateSample && <Button tone="neutral" disabled={pending} onClick={onCreateSample}>Add a sample SOP to practice with</Button>}
        <a className="button button--neutral" href="#documents">Browse documents</a>
        <a className="button button--neutral" href="#memory">Open Business Memory</a>
      </div>
    </section>

    <section className="panel settings-panel document-library" aria-labelledby="recent-documents">
      <div className="onboarding-head">
        <h2 id="recent-documents">Recent documents</h2>
        <a className="text-link" href="#documents">See all documents</a>
      </div>
      {summary.recent.length ? <ul>{summary.recent.map((item) => <li key={item.id}>
        <Button tone="quiet" disabled={pending} onClick={() => onOpen(item.id)}>
          {item.title} · {item.status === 'needs-review' ? 'Needs review' : item.status === 'approved' ? 'Approved' : 'Draft'}
        </Button>
      </li>)}</ul> : <p className="muted">No documents yet. Pick Create SOP or Add a sample SOP to write your first one.</p>}
    </section>

    {!emailVerified && <section className="panel settings-panel">
      <div className="flex items-center gap-2">
        <CheckCircle2 size={19} aria-hidden="true" />
        <h2>Verify your email</h2>
      </div>
      <p className="muted">Local templates and manual editing already work right away. Verify your email address in Settings if you also want to turn on optional AI drafting.</p>
      <a className="text-link" href="#settings">Open account settings</a>
    </section>}
  </div>;
}

export function WorkspaceHelp() {
  return <div className="workspace-overview-stack">
    <section className="panel settings-panel">
      <h2>Workspace guides</h2>
      <p className="muted">Plain-language answers for everyday tasks.</p>
      <details><summary>Create and review a document</summary>
        <p>Choose a document type, enter a title, and answer the short guided prompts. Once a draft is ready, an owner can approve it for PDF download.</p>
        <a className="text-link" href="#documents">Open document library</a>
      </details>
      <details><summary>Import metrics for a client report</summary>
        <p>Open a client report and upload a CSV, values-only Excel file (.xlsx), or selectable-text PDF. Columns like metric,value work automatically.</p>
      </details>
      <details><summary>Control what is sent to AI</summary>
        <p>Every guide lets you draft with a local template without sending anything to AI. You can also turn AI drafting off completely under Settings.</p>
        <a className="text-link" href="#settings">Open privacy settings</a>
      </details>
      <details><summary>Manage billing or cancel</summary>
        <p>Workspace owners can manage or cancel an active subscription from Billing &amp; Usage with no extra hoops.</p>
        <a className="text-link" href="#billing">Open billing</a>
      </details>
      <details><summary>Export data or delete an account</summary>
        <p>Download a copy of your workspace data or permanently delete your account from Settings anytime.</p>
        <a className="text-link" href="#settings">Open settings</a>
      </details>
    </section>
    <section className="panel settings-panel">
      <div className="flex items-center gap-2">
        <Sparkles size={18} aria-hidden="true" />
        <h2>Contact support</h2>
      </div>
      {brand.supportEmail ? <a className="text-link" href={'mailto:' + brand.supportEmail}>{brand.supportEmail}</a>
        : <p>Contact your workspace owner for access or configuration questions.</p>}
    </section>
  </div>;
}
