import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import {
  ArrowLeft,
  Check,
  Download,
  Edit3,
  Eye,
  History,
  MoreVertical,
  RotateCcw,
  Save,
  Send,
  ShieldAlert,
  Wand2,
  X,
} from 'lucide-react';
import { Button } from './ui';
import DocumentPreviewRenderer from './DocumentPreviewRenderer';
import SopStep3Editor from './SopStep3Editor';

export type DocumentBadgeTone = 'draft' | 'review' | 'approved' | 'archived' | 'step';

export type DocumentMoreItem = {
  key: string;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
  tone?: 'default' | 'danger';
  onSelect: () => void;
};

export interface DocumentReviewViewProps {
  ariaLabel: string;
  title: string;
  statusLabel: string;
  statusTone: DocumentBadgeTone;
  content: string;
  editMode: boolean;
  canEdit: boolean;
  isApproved?: boolean;
  isArchived?: boolean;
  canApprove?: boolean;
  saving?: boolean;
  disabled?: boolean;
  downloadingPdf?: boolean;
  titleDisabled?: boolean;
  editorDisabled?: boolean;
  primaryBusy?: boolean;
  backLabel?: string;
  backAriaLabel?: string;
  onBack: () => void;
  onChangeMode: (edit: boolean) => void;
  onChangeTitle: (nextTitle: string) => void;
  onChangeContent: (nextMarkdown: string) => void;
  onSaveDraft?: () => void;
  onPrimaryAction?: () => void;
  onStartNewDraft?: () => void;
  onDownloadPdf?: () => void;
  onOpenHistory?: () => void;
  moreItems?: DocumentMoreItem[];
  extraMoreContent?: ReactNode;
  topBanners?: ReactNode;
  editPanelBeforeEditor?: ReactNode;
  errorNotice?: string;
  statusNotice?: string;
  changedSnippets?: string[];
  onClearChangedSnippets?: () => void;
  showAiBar?: boolean;
  allowAi?: boolean;
  aiPrompt?: string;
  onChangeAiPrompt?: (value: string) => void;
  aiRefining?: boolean;
  aiError?: string;
  undoCount?: number;
  onApplyAiRefine?: () => void;
  onUndoAiRefine?: () => void;
  showPaperHeader?: boolean;
  kindLabel?: string;
}

export default function DocumentReviewView({
  ariaLabel,
  title,
  statusLabel,
  statusTone,
  content,
  editMode,
  canEdit,
  isApproved = false,
  isArchived = false,
  canApprove = false,
  saving = false,
  disabled = false,
  downloadingPdf = false,
  titleDisabled = false,
  editorDisabled = false,
  primaryBusy = false,
  backLabel = 'Back',
  backAriaLabel = 'Back to All Documents',
  onBack,
  onChangeMode,
  onChangeTitle,
  onChangeContent,
  onSaveDraft,
  onPrimaryAction,
  onStartNewDraft,
  onDownloadPdf,
  onOpenHistory,
  moreItems = [],
  extraMoreContent,
  topBanners,
  editPanelBeforeEditor,
  errorNotice = '',
  statusNotice = '',
  changedSnippets = [],
  onClearChangedSnippets,
  showAiBar = true,
  allowAi = true,
  aiPrompt = '',
  onChangeAiPrompt,
  aiRefining = false,
  aiError = '',
  undoCount = 0,
  onApplyAiRefine,
  onUndoAiRefine,
  showPaperHeader = false,
  kindLabel,
}: DocumentReviewViewProps) {
  const moreMenuRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      const menu = moreMenuRef.current;
      if (menu?.open && event.target instanceof Node && !menu.contains(event.target)) {
        menu.open = false;
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape' && moreMenuRef.current?.open) {
        moreMenuRef.current.open = false;
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const closeMenu = () => {
    if (moreMenuRef.current) moreMenuRef.current.open = false;
  };

  const editable = canEdit && !isApproved && !isArchived;
  const activeEditMode = editable && editMode;
  const primaryDraftLabel = canApprove ? 'Approve' : 'Send for review';
  const showMoreMenu = Boolean(
    moreItems.length > 0 ||
      extraMoreContent ||
      onOpenHistory ||
      (editable && onSaveDraft) ||
      (isApproved && canEdit && !isArchived && onStartNewDraft),
  );

  return (
    <section className="sop-step3-page" aria-label={ariaLabel}>
      <header className="sop-step3-topbar">
        <div className="sop-step3-topbar-left">
          <Button
            tone="quiet"
            onClick={onBack}
            disabled={saving || primaryBusy}
            aria-label={backAriaLabel}
            className="sop-step3-back-btn"
          >
            <ArrowLeft size={17} aria-hidden="true" />
            <span className="sop-step3-back-label">{backLabel}</span>
          </Button>

          <div className="sop-step3-title-meta">
            <strong className="sop-step3-top-title">{title || 'Untitled document'}</strong>
            <span className={`sop-status-badge sop-status-badge--${statusTone}`}>{statusLabel}</span>
          </div>
        </div>

        {editable && (
          <div role="tablist" aria-label="Document view mode" className="segmented-control sop-step3-mode-toggle">
            <button
              type="button"
              role="tab"
              className="segmented-tab"
              aria-selected={!activeEditMode}
              onClick={() => onChangeMode(false)}
            >
              <Eye size={15} aria-hidden="true" />
              <span>Preview</span>
            </button>
            <button
              type="button"
              role="tab"
              className="segmented-tab"
              aria-selected={activeEditMode}
              onClick={() => onChangeMode(true)}
            >
              <Edit3 size={15} aria-hidden="true" />
              <span>Edit</span>
            </button>
          </div>
        )}

        <div className="sop-step3-topbar-right">
          {editable && (
            <>
              {onSaveDraft && (
                <Button
                  tone="neutral"
                  className="sop-step3-desktop-only"
                  onClick={onSaveDraft}
                  disabled={saving || primaryBusy || disabled || !content.trim()}
                >
                  <Save size={16} aria-hidden="true" />
                  <span>{saving ? 'Saving…' : 'Save draft'}</span>
                </Button>
              )}

              {onPrimaryAction && (
                <Button
                  tone="primary"
                  onClick={onPrimaryAction}
                  disabled={saving || primaryBusy || disabled || !content.trim()}
                >
                  {canApprove ? <Check size={16} aria-hidden="true" /> : <Send size={16} aria-hidden="true" />}
                  <span>{primaryDraftLabel}</span>
                </Button>
              )}
            </>
          )}

          {isApproved && !isArchived && (
            <>
              {canEdit && onStartNewDraft && (
                <Button
                  tone="neutral"
                  className="sop-step3-desktop-only"
                  onClick={onStartNewDraft}
                  disabled={saving || primaryBusy || disabled}
                >
                  <span>Start a new draft</span>
                </Button>
              )}
              {onDownloadPdf && (
                <Button
                  tone="primary"
                  onClick={onDownloadPdf}
                  disabled={downloadingPdf}
                >
                  <Download size={16} aria-hidden="true" />
                  <span>{downloadingPdf ? 'Preparing PDF…' : 'Download PDF'}</span>
                </Button>
              )}
            </>
          )}

          {onOpenHistory && (
            <Button
              tone="neutral"
              className="sop-step3-desktop-only"
              onClick={onOpenHistory}
              aria-haspopup="dialog"
            >
              <History size={16} aria-hidden="true" />
              <span>History</span>
            </Button>
          )}

          {showMoreMenu && (
            <details className="sop-step3-more-menu" ref={moreMenuRef}>
              <summary className="button button--quiet sop-more-summary" aria-label="More document actions">
                <MoreVertical size={18} aria-hidden="true" />
                <span className="sop-step3-more-label">More</span>
              </summary>
              <div className="sop-step3-mobile-dropdown" role="menu">
                {editable && onSaveDraft && (
                  <Button
                    tone="neutral"
                    className="sop-step3-mobile-only"
                    onClick={() => {
                      closeMenu();
                      onSaveDraft();
                    }}
                    disabled={saving || primaryBusy || disabled || !content.trim()}
                  >
                    <Save size={16} aria-hidden="true" />
                    <span>{saving ? 'Saving…' : 'Save draft'}</span>
                  </Button>
                )}

                {isApproved && !isArchived && canEdit && onStartNewDraft && (
                  <Button
                    tone="neutral"
                    className="sop-step3-mobile-only"
                    onClick={() => {
                      closeMenu();
                      onStartNewDraft();
                    }}
                    disabled={saving || primaryBusy || disabled}
                  >
                    <span>Start a new draft</span>
                  </Button>
                )}

                {onOpenHistory && (
                  <Button
                    tone="neutral"
                    className="sop-step3-mobile-only"
                    onClick={() => {
                      closeMenu();
                      onOpenHistory();
                    }}
                  >
                    <History size={16} aria-hidden="true" />
                    <span>History</span>
                  </Button>
                )}

                {moreItems.map((item) => (
                  <Button
                    key={item.key}
                    tone="quiet"
                    className={item.tone === 'danger' ? 'sop-more-item--danger' : undefined}
                    disabled={item.disabled}
                    onClick={() => {
                      closeMenu();
                      item.onSelect();
                    }}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </Button>
                ))}

                {extraMoreContent && <div className="sop-more-extra">{extraMoreContent}</div>}
              </div>
            </details>
          )}
        </div>
      </header>

      <div className="sop-step3-paper">
        {topBanners}

        {errorNotice && (
          <p role="alert" className="status-banner status-banner--error">
            {errorNotice}
          </p>
        )}

        {statusNotice && (
          <p role="status" className="status-banner status-banner--success">
            {statusNotice}
          </p>
        )}

        {changedSnippets.length > 0 && !activeEditMode && (
          <div className="sop-diff-banner" role="status">
            <span>Changed sections from your last AI edit are highlighted below.</span>
            {onClearChangedSnippets && (
              <button
                type="button"
                className="sop-diff-clear"
                onClick={onClearChangedSnippets}
                aria-label="Clear change highlights"
              >
                <X size={15} aria-hidden="true" />
                <span>Clear highlight</span>
              </button>
            )}
          </div>
        )}

        {activeEditMode ? (
          <div className="sop-step3-edit-stack">
            <label className="field sop-step3-title-field">
              <span>Document title</span>
              <input
                type="text"
                value={title}
                onChange={(e) => onChangeTitle(e.target.value)}
                maxLength={160}
                required
                disabled={saving || primaryBusy || titleDisabled || disabled}
              />
            </label>

            {editPanelBeforeEditor}

            <SopStep3Editor
              value={content}
              onChange={onChangeContent}
              disabled={saving || primaryBusy || editorDisabled || disabled}
              ariaLabel="Document visual editor"
            />
          </div>
        ) : (
          <article className="sop-step3-article">
            {showPaperHeader && (
              <div className="sop-paper-doc-header">
                <div className="sop-paper-doc-meta">
                  <span className={`sop-status-badge sop-status-badge--${statusTone}`}>{statusLabel}</span>
                  {kindLabel && <span className="muted text-xs font-semibold">{kindLabel}</span>}
                </div>
                <h1 className="sop-paper-doc-title">{title || 'Untitled document'}</h1>
              </div>
            )}
            <DocumentPreviewRenderer
              content={content}
              kindLabel={kindLabel}
              variant="paper"
              changedSnippets={changedSnippets}
              onEditClick={editable ? () => onChangeMode(true) : undefined}
            />
          </article>
        )}
      </div>

      {editable && showAiBar && onApplyAiRefine && onChangeAiPrompt && (
        <div className="sop-step3-ai-dock" role="region" aria-label="AI edit assistant">
          <div className="sop-step3-ai-inner">
            {aiError && (
              <p role="alert" className="status-banner status-banner--error sop-step3-ai-alert">
                <ShieldAlert size={16} aria-hidden="true" />
                <span>{aiError}</span>
              </p>
            )}

            {!allowAi ? (
              <div className="sop-step3-ai-privacy">
                <span>AI editing is off in Settings. Edit directly using the Edit tab above.</span>
                {undoCount > 0 && onUndoAiRefine && (
                  <Button tone="neutral" onClick={onUndoAiRefine} disabled={saving || primaryBusy || disabled}>
                    <RotateCcw size={15} aria-hidden="true" />
                    <span>Undo</span>
                  </Button>
                )}
              </div>
            ) : (
              <form
                className="sop-ai-edit-row"
                onSubmit={(event) => {
                  event.preventDefault();
                  onApplyAiRefine();
                }}
              >
                <Wand2 size={18} className="text-[var(--accent-ink)] shrink-0" aria-hidden="true" />
                <input
                  type="text"
                  aria-label="Ask AI for an edit"
                  value={aiPrompt}
                  onChange={(e) => onChangeAiPrompt(e.target.value)}
                  placeholder='Ask AI for an edit (e.g. "Add a security warning")'
                  disabled={aiRefining || disabled || saving || primaryBusy}
                  maxLength={300}
                />
                <div className="sop-step3-ai-buttons">
                  <Button
                    type="submit"
                    tone="primary"
                    disabled={aiRefining || !aiPrompt.trim() || disabled || saving || primaryBusy}
                  >
                    {aiRefining ? 'Applying…' : 'Apply'}
                  </Button>
                  {onUndoAiRefine && (
                    <Button
                      tone="neutral"
                      onClick={onUndoAiRefine}
                      disabled={undoCount === 0 || aiRefining || saving || primaryBusy || disabled}
                    >
                      <RotateCcw size={15} aria-hidden="true" />
                      <span>Undo</span>
                    </Button>
                  )}
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
