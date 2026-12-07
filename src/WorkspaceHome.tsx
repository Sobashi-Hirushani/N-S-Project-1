import { BarChart3, BookOpen, Files, Plus } from 'lucide-react';
import { brand } from './brand';
import { Button } from './ui';

export type DocumentSummary = {
  total: number; drafts: number; approved: number;
  recent: { id: string; title: string; status: 'draft' | 'needs-review' | 'approved' }[];
};
export function WorkspaceHome({ summary, canEdit, emailVerified, pending, onOpen, onCreate }: {
  summary: DocumentSummary; canEdit: boolean; emailVerified: boolean;
  pending: boolean; onOpen: (id: string) => void; onCreate: (kind: 'sop' | 'report') => void;
}) {
  return <>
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
    <section className="panel settings-panel" aria-labelledby="workspace-actions">
      <h2 id="workspace-actions">Documents and Business Memory</h2>
      <div className="flex flex-wrap gap-2">
        {canEdit && <>
          <Button tone="primary" onClick={() => onCreate('sop')}><Plus size={17} aria-hidden="true" />Create SOP</Button>
          <Button onClick={() => onCreate('report')}>Create client report</Button>
        </>}
        <a className="button button--neutral" href="#documents">Browse documents</a>
        <a className="button button--neutral" href="#memory">Open Business Memory</a>
      </div>
    </section>
    <section className="panel settings-panel document-library" aria-labelledby="recent-documents">
      <h2 id="recent-documents">Recent documents</h2>
      {summary.recent.length ? <ul>{summary.recent.map((item) => <li key={item.id}>
        <Button tone="quiet" disabled={pending} onClick={() => onOpen(item.id)}>{item.title} · {item.status === 'needs-review' ? 'Needs review' : item.status === 'approved' ? 'Approved' : 'Draft'}</Button>
      </li>)}</ul> : <p>No documents yet. Create a SOP or client report to get started.</p>}
    </section>
    {!emailVerified && <section className="panel settings-panel">
      <h2>Verify your email</h2>
      <p>Verify your email to use AI drafting.</p>
      <a className="text-link" href="#settings">Open account settings</a>
    </section>}
  </>;
}

export function WorkspaceHelp() {
  return <>
    <section className="panel settings-panel">
      <h2>Workspace guides</h2>
      <details><summary>Create and review a document</summary>
        <p>Choose a document type, enter a title, and open the saved draft. Owners can approve a draft for PDF export.</p>
        <a className="text-link" href="#documents">Open document library</a>
      </details>
      <details><summary>Import metrics for a client report</summary>
        <p>Open a client report and upload a CSV, values-only XLSX or selectable-text PDF. Use metric,value or metric,value,type,unit columns.</p>
      </details>
      <details><summary>Manage billing or cancel</summary>
        <p>Workspace owners can manage or cancel an active subscription from Billing &amp; Usage.</p>
        <a className="text-link" href="#billing">Open billing</a>
      </details>
      <details><summary>Export data or delete an account</summary>
        <p>Open Account data and deletion in Settings to review the available options.</p>
        <a className="text-link" href="#settings">Open settings</a>
      </details>
    </section>
    <section className="panel settings-panel">
      <h2>Contact support</h2>
      {brand.supportEmail ? <a className="text-link" href={'mailto:' + brand.supportEmail}>{brand.supportEmail}</a>
        : <p>Contact your workspace owner for access or configuration questions.</p>}
    </section>
  </>;
}
