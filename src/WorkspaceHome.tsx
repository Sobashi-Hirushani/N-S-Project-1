import { useState } from 'react';
import { AlertCircle, ArrowRight, FileText, Plus } from 'lucide-react';
import { brand } from './brand';
import SupportForm from './SupportForm';
import { Button } from './ui';

export type DocumentSummary = {
  total: number;
  drafts: number;
  approved: number;
  recent: { id: string; title: string; status: 'draft' | 'needs-review' | 'approved' }[];
};

const statusText: Record<DocumentSummary['recent'][number]['status'], string> = {
  draft: 'Draft',
  'needs-review': 'Needs review',
  approved: 'Approved',
};

export function WorkspaceHome({
  summary,
  canEdit,
  pending,
  onOpen,
  onCreate,
}: {
  summary: DocumentSummary;
  canEdit: boolean;
  pending: boolean;
  onOpen: (id: string) => void;
  onCreate: (kind: 'sop' | 'report') => void;
}) {
  const lastDraft =
    summary.recent.find((item) => item.status === 'draft') ??
    summary.recent.find((item) => item.status !== 'approved');

  return (
    <div className="workspace-page-stack workspace-overview-stack">
      <section className="panel settings-panel overview-actions-panel" aria-labelledby="workspace-actions">
        <div>
          <h2 id="workspace-actions">Create a document</h2>
          <p className="muted">Pick a template, enter your details, let AI fill the blanks, and export a formatted PDF.</p>
        </div>

        <div className="overview-primary-actions">
          <div className="overview-secondary-actions">
            {canEdit && (
              <Button tone="primary" disabled={pending} onClick={() => onCreate('sop')}>
                <Plus size={17} aria-hidden="true" />
                <span>Create SOP</span>
              </Button>
            )}
            {canEdit && (
              <Button tone="neutral" disabled={pending} onClick={() => onCreate('report')}>
                Create client report
              </Button>
            )}
            <a className="button button--neutral" href="#templates">
              Browse templates
            </a>
          </div>
        </div>

        {canEdit && lastDraft && (
          <p className="overview-continue">
            <a
              className="text-link"
              href={`#documents/${lastDraft.id}`}
              onClick={(event) => {
                event.preventDefault();
                onOpen(lastDraft.id);
              }}
            >
              Continue last draft: {lastDraft.title}
            </a>
          </p>
        )}
      </section>

      <section className="panel settings-panel document-library" aria-labelledby="recent-documents">
        <div className="onboarding-head">
          <h2 id="recent-documents">Recent documents</h2>
          <a className="text-link" href="#documents">
            See all documents
          </a>
        </div>
        {summary.recent.length ? (
          <ul className="recent-doc-list">
            {summary.recent.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className="recent-doc-row"
                  disabled={pending}
                  onClick={() => onOpen(item.id)}
                >
                  <span className="tile tile--small" aria-hidden="true">
                    <FileText size={16} />
                  </span>
                  <span className="recent-doc-copy">
                    <strong>{item.title}</strong>
                    <span className="muted text-xs">{statusText[item.status]}</span>
                  </span>
                  <ArrowRight size={16} className="recent-doc-arrow" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">No documents yet. Choose Create SOP or Browse templates above to start.</p>
        )}
      </section>
    </div>
  );
}

export function WorkspaceHelp() {
  const [reportOpen, setReportOpen] = useState(false);

  return (
    <div className="workspace-page-stack workspace-overview-stack">
      <section className="panel settings-panel">
        <h2>Workspace guides</h2>
        <p className="muted">Plain-language answers for everyday tasks.</p>
        <details>
          <summary>Create and review a document</summary>
          <p>
            Choose Create Document or Browse templates, pick a ready-made template (or start blank), fill in key details or click Fill the rest with AI, then save a draft or export PDF.
          </p>
          <a className="text-link" href="#create">
            Create a document
          </a>
        </details>
        <details>
          <summary>Import metrics for a client report</summary>
          <p>
            Open a client report and upload a CSV, values-only Excel file (.xlsx), or selectable-text PDF. Columns like metric,value work automatically.
          </p>
        </details>
        <details>
          <summary>Control what is sent to AI</summary>
          <p>
            You choose per SOP whether to include Business Memory, and you can turn AI drafting off completely anytime in Settings.
          </p>
          <a className="text-link" href="#settings">
            Open privacy settings
          </a>
        </details>
        <details>
          <summary>Manage billing or export data</summary>
          <p>
            Workspace owners can check trial or plan limits in Billing &amp; Usage and download workspace data or delete accounts in Settings.
          </p>
          <a className="text-link" href="#settings">
            Open settings
          </a>
        </details>
      </section>

      <section className="panel settings-panel" aria-labelledby="report-problem-heading">
        <div className="onboarding-head">
          <div>
            <div className="flex items-center gap-2">
              <AlertCircle size={18} aria-hidden="true" />
              <h2 id="report-problem-heading">Report a problem</h2>
            </div>
            <p className="muted">
              Stuck on a draft, import, or permission setting? Send a bug report or open a pre-filled email to{' '}
              {brand.supportEmail || 'support'}.
            </p>
          </div>
          <Button
            tone={reportOpen ? 'neutral' : 'primary'}
            onClick={() => setReportOpen((curr) => !curr)}
            aria-expanded={reportOpen}
          >
            {reportOpen ? 'Hide form' : 'Report a problem'}
          </Button>
        </div>

        {reportOpen ? (
          <SupportForm />
        ) : (
          brand.supportEmail && (
            <div className="flex flex-wrap gap-2">
              <a
                className="button button--neutral"
                href={`mailto:${brand.supportEmail}?subject=${encodeURIComponent('ScribeOps problem report')}&body=${encodeURIComponent(
                  'Page where the issue occurred:\n\nWhat happened:\n\nWhat I expected:',
                )}`}
              >
                Email {brand.supportEmail}
              </a>
            </div>
          )
        )}
      </section>
    </div>
  );
}
