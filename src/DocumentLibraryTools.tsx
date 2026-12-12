import starterTemplates from '../config/starter-templates.json' with { type: 'json' };
import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, FilePlus2 } from 'lucide-react';
import type { MemoryProfile } from './memory-fields';
import { api } from './api';
import { Button, Dialog, Input, Select, State } from './ui';
import DocumentPreviewRenderer from './DocumentPreviewRenderer';
import { createBlankTemplate } from './template-filler';

export type Template = {
  id: string;
  title: string;
  kind: string;
  category?: string;
  description?: string;
  inputs?: string;
  content?: string;
};
type Revision = { revision: number; title: string; status: string; savedAt: string };
type RevisionText = Revision & { content: string };

const templateKindLabels: Record<string, string> = {
  sop: 'Standard operating procedure',
  report: 'Client report',
  'work-instruction': 'Work instruction',
  'training-guide': 'Training guide',
  'qa-checklist': 'QA checklist',
  policy: 'Department policy',
};

const starterCategories = [
  { id: 'all', label: 'All templates' },
  { id: 'client-ops', label: 'Client operations' },
  { id: 'reporting', label: 'Client reporting' },
  { id: 'qa', label: 'QA checklists' },
  { id: 'team', label: 'Staff & governance' },
] as const;
type StarterCategory = (typeof starterCategories)[number]['id'];

export function TypeTemplatePicker({
  workspaceId,
  kind,
  onBack,
  onSelect,
}: {
  workspaceId: string;
  kind: string;
  onBack: () => void;
  onSelect: (item: Template) => void;
}) {
  const path = '/workspaces/' + workspaceId + '/templates';
  const [savedItems, setSavedItems] = useState<Template[]>([]);
  const [selectingId, setSelectingId] = useState<string | null>(null);
  const [preview, setPreview] = useState<Template | null>(null);
  const [error, setError] = useState('');

  const kindLabel = templateKindLabels[kind] ?? kind.replaceAll('-', ' ');
  const blankOption = createBlankTemplate(kind, kindLabel);

  useEffect(() => {
    let active = true;
    void api<Template[]>(path)
      .then((list) => {
        if (active) setSavedItems(list.filter((item) => item.kind === kind));
      })
      .catch(() => {
        if (active) setSavedItems([]);
      });
    return () => {
      active = false;
    };
  }, [path, kind]);

  async function selectTemplate(item: Template) {
    if (item.content !== undefined) {
      onSelect(item);
      return;
    }
    setSelectingId(item.id);
    setError('');
    try {
      const detail = await api<Template>(path + '/' + item.id);
      onSelect({ ...item, ...detail });
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'The template could not be opened.');
    } finally {
      setSelectingId(null);
    }
  }

  const starterForKind = (starterTemplates as Template[]).filter((item) => item.kind === kind);
  const allTemplatesForKind = [...starterForKind, ...savedItems];

  return (
    <section className="workspace-page-stack template-library-panel" aria-label={`Choose ${kindLabel} template`}>
      <div className="template-filler-header">
        <Button tone="quiet" onClick={onBack}>
          <ArrowLeft size={16} aria-hidden="true" />
          <span>Back to types</span>
        </Button>
        <div className="template-filler-heading-copy">
          <span className="template-filler-kind-label">{kindLabel}</span>
          <h2>Pick a template or start blank</h2>
        </div>
      </div>

      {error && (
        <p role="alert" className="status-banner status-banner--error">
          {error}
        </p>
      )}

      <ul className="template-grid">
        <li key={blankOption.id} className="panel template-card template-card--blank">
          <div className="template-card-meta">
            <span className="template-kind-pill">Blank document</span>
            <span className="template-speed-pill">· Title + Fill with AI</span>
          </div>
          <h3>Blank {kindLabel}</h3>
          <p>Start with just a title and a short description, then let AI structure the rest.</p>
          <div className="template-card-actions">
            <Button
              tone="primary"
              aria-label={`Use blank template: ${kindLabel}`}
              onClick={() => onSelect(blankOption)}
            >
              <FilePlus2 size={16} aria-hidden="true" />
              <span>Start blank</span>
            </Button>
          </div>
        </li>

        {allTemplatesForKind.map((item) => (
          <li key={item.id} className="panel template-card">
            <div className="template-card-meta">
              <span className="template-kind-pill">{kindLabel}</span>
              <span className="template-speed-pill">
                {savedItems.some((s) => s.id === item.id) ? '· My templates' : '· Ready template'}
              </span>
            </div>
            <h3>{item.title}</h3>
            {item.description && <p>{item.description}</p>}
            <div className="template-card-actions">
              <Button aria-label={'Preview ' + item.title} onClick={() => setPreview(item)}>
                Preview layout
              </Button>
              <Button
                tone="primary"
                disabled={selectingId === item.id}
                aria-label={'Use template: ' + item.title}
                onClick={() => void selectTemplate(item)}
              >
                {selectingId === item.id ? 'Opening…' : 'Use template'}
              </Button>
            </div>
          </li>
        ))}
      </ul>

      {preview && (
        <TemplatePreview
          key={preview.id}
          item={preview}
          path={path}
          onClose={() => setPreview(null)}
          onUse={(loadedContent) => {
            setPreview(null);
            onSelect({ ...preview, content: loadedContent });
          }}
        />
      )}
    </section>
  );
}

export function TemplateLibrary({ workspaceId, owner, canEdit, onSelect }: {
  workspaceId: string; owner: boolean; canEdit: boolean; onSelect: (item: Template) => void;
}) {
  const path = '/workspaces/' + workspaceId + '/templates';
  const [items, setItems] = useState<Template[] | null>(null);
  const [error, setError] = useState('');
  const [remove, setRemove] = useState<Template | null>(null);
  const [pending, setPending] = useState(false);
  const [preview, setPreview] = useState<Template | null>(null);
  const [retry, setRetry] = useState(0);
  const [category, setCategory] = useState<StarterCategory>('all');

  useEffect(() => {
    let active = true;
    void api<Template[]>(path).then((templates) => { if (active) setItems(templates); }).catch(() => {
      if (active) setError('Saved templates could not be loaded.');
    });
    return () => { active = false; };
  }, [path, retry]);

  async function removeTemplate() {
    if (!remove) return;
    setPending(true);
    setError('');
    try {
      await api(path + '/' + remove.id, 'DELETE');
      setItems(items?.filter(({ id }) => id !== remove.id) ?? []);
      setRemove(null);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'The template could not be removed.');
    } finally {
      setPending(false);
    }
  }

  const [selectingId, setSelectingId] = useState<string | null>(null);

  async function selectTemplateForUse(item: Template) {
    if (item.content !== undefined) {
      onSelect(item);
      return;
    }
    setSelectingId(item.id);
    setError('');
    try {
      const detail = await api<Template>(path + '/' + item.id);
      onSelect({ ...item, ...detail });
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'The template could not be opened.');
    } finally {
      setSelectingId(null);
    }
  }

  function cards(templates: Template[], saved = false) {
    return <ul className="template-grid">{templates.map(item => <li key={item.id} className="panel template-card">
      <div className="template-card-meta">
        <span className="template-kind-pill">{templateKindLabels[item.kind] ?? item.kind.replaceAll('-', ' ')}</span>
        <span className="template-speed-pill">· Instant layout + AI fill</span>
      </div>
      <h3>{item.title}</h3>
      {item.description && <p>{item.description}</p>}
      <div className="template-card-actions">
        <Button aria-label={'Preview ' + item.title} onClick={() => setPreview(item)}>Preview layout</Button>
        {canEdit && (
          <Button
            tone="primary"
            disabled={selectingId === item.id}
            aria-label={'Use template: ' + item.title}
            onClick={() => void selectTemplateForUse(item)}
          >
            {selectingId === item.id ? 'Opening…' : 'Use template'}
          </Button>
        )}
        {saved && owner && <Button tone="quiet" onClick={() => { setError(''); setRemove(item); }}>Remove {item.title}</Button>}
      </div>
    </li>)}</ul>;
  }

  const typedStarters = starterTemplates as Template[];
  const visibleStarters = category === 'all'
    ? typedStarters
    : typedStarters.filter(item => item.category === category);

  return <section className="workspace-page-stack template-library-panel">
    <div className="template-library-section">
      <h2>Starter templates</h2>
      <p className="muted template-library-intro">Ready-made, industry-tested operational templates. Generate structured SOPs, client reports, and QA checklists in seconds.</p>
      
      <div className="template-filter-tabs" role="tablist" aria-label="Template categories">
        {starterCategories.map(cat => (
          <button
            key={cat.id}
            type="button"
            role="tab"
            aria-selected={category === cat.id}
            className={category === cat.id ? 'template-filter-tab template-filter-tab--active' : 'template-filter-tab'}
            onClick={() => setCategory(cat.id)}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {cards(visibleStarters)}
    </div>
    <div className="template-library-section">
      <h2>My templates</h2>
      {items === null ? error ? <State kind="error" title={error}>
        <Button onClick={() => { setError(''); setRetry((count) => count + 1); }}>Retry</Button>
      </State> : <State kind="loading" title="Loading templates…" />
        : items.length === 0 ? <State kind="empty" title="No saved templates yet"><p className="muted">Open any document and choose Save as template to reuse its layout here.</p></State>
          : cards(items, true)}
    </div>
    {preview && <TemplatePreview key={preview.id} item={preview} path={path} onClose={() => setPreview(null)}
      onUse={canEdit ? (loadedContent) => { setPreview(null); onSelect({ ...preview, content: loadedContent }); } : undefined} />}
    {remove && <Dialog title="Remove template?" onClose={() => setRemove(null)}>
      <p>{remove.title} will be removed. Drafts made from it keep their saved text.</p>
      {error && <p role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => setRemove(null)}>Cancel</Button>
        <Button disabled={pending} onClick={() => void removeTemplate()}>Remove template</Button>
      </div>
    </Dialog>}
  </section>;
}

function TemplatePreview({ item, path, onClose, onUse }: { item: Template; path: string; onClose: () => void; onUse?: (loadedContent: string) => void }) {
  const [content, setContent] = useState(item.content);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (item.content !== undefined) return;
    let active = true;
    void api<Template>(path + '/' + item.id).then((detail) => {
      if (active) setContent(detail.content);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [item, path]);

  return (
    <Dialog title={item.title} onClose={onClose} className="template-preview-dialog">
      <div className="template-preview-head-meta mb-3">
        <div className="flex flex-wrap items-center gap-2 mb-1.5 text-xs">
          <span className="font-bold text-[var(--ink)]">
            {templateKindLabels[item.kind] ?? item.kind}
          </span>
          <span aria-hidden="true" className="muted">·</span>
          <span className="font-semibold text-[var(--accent-ink)]">
            Formatted layout · Instant preview
          </span>
        </div>
        {item.inputs && <p className="muted text-xs">{item.inputs}</p>}
      </div>

      {content !== undefined ? (
        <div className="template-preview-viewport max-h-[60vh] overflow-y-auto rounded-lg border border-[var(--line)] p-2 mb-4 bg-[var(--soft)]/30">
          <DocumentPreviewRenderer content={content} variant="paper" kindLabel={templateKindLabels[item.kind] ?? item.kind} />
        </div>
      ) : failed ? (
        <p role="alert" className="status-banner status-banner--error">This template could not be loaded. Close the preview and try again.</p>
      ) : (
        <p role="status" className="muted text-sm py-8 text-center">Loading formatted template…</p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--line)]">
        <p className="text-xs muted">Exports directly into clean branded PDF upon approval.</p>
        <div className="flex items-center gap-2">
          <Button onClick={onClose}>Close preview</Button>
          {onUse && (
            <Button tone="primary" disabled={content === undefined} onClick={() => content !== undefined && onUse(content)}>
              Use template
            </Button>
          )}
        </div>
      </div>
    </Dialog>
  );
}

export function TemplateClient({ workspaceId }: { workspaceId: string }) {
  const [clients, setClients] = useState<MemoryProfile[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    void api<MemoryProfile[]>('/workspaces/' + workspaceId + '/profiles').then(items => {
      if (active) setClients(items.filter(item => item.type === 'client'));
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [workspaceId]);
  if (failed) return <p role="status">Client profiles could not be loaded. You can still create the draft.</p>;
  if (!clients) return <p role="status">Loading client profiles…</p>;
  if (!clients.length) return <p><a className="text-link" href="#profiles">Add a client profile</a> to fill in [Client name] automatically on future drafts.</p>;
  return <>
    <Select label="Client profile (optional)" name="templateClientId">
      <option value="">No client</option>
      {clients.map(client => <option key={client.id} value={client.id}>{client.label}</option>)}
    </Select>
    <p>The selected profile fills in [Client name] wherever it appears in the template text.</p>
  </>;
}

export function SaveTemplateDialog({
  title,
  content,
  onClose,
  onSave,
}: {
  title: string;
  content: string;
  onClose: () => void;
  onSave: (name: string, text: string) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  return (
    <Dialog title="Save as template" onClose={() => { if (!saving) onClose(); }}>
      <p>Review the text your team will reuse. Replace client names with [Client name] and remove private notes and figures.</p>
      <form
        className="grid gap-2"
        onSubmit={async (event) => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          setSaving(true);
          setError('');
          try {
            await onSave(String(fields.get('templateTitle')), String(fields.get('templateContent')));
            onClose();
          } catch (problem) {
            setError(problem instanceof Error ? problem.message : 'The template could not be saved.');
          } finally {
            setSaving(false);
          }
        }}
      >
        <Input label="Template name" name="templateTitle" required maxLength={160} defaultValue={title} />
        <label className="field">
          Template text
          <textarea name="templateContent" rows={8} maxLength={16000} defaultValue={content} />
        </label>
        {error && <p role="alert">{error}</p>}
        <Button type="submit" tone="primary" disabled={saving}>
          {saving ? 'Saving…' : 'Save template'}
        </Button>
      </form>
    </Dialog>
  );
}

export function SaveTemplate({ title, content, pending, onSave }: {
  title: string; content: string; pending: boolean; onSave: (name: string, text: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  return <>
    <Button disabled={pending} onClick={() => setOpen(true)}>Save as template</Button>
    {open && <SaveTemplateDialog title={title} content={content} onClose={() => setOpen(false)} onSave={onSave} />}
  </>;
}

export function DocumentHistory({
  path,
  currentRevision,
  onRestore,
  drawerMode = false,
}: {
  path: string;
  currentRevision: number;
  onRestore?: (revision: number) => void;
  drawerMode?: boolean;
}) {
  const [items, setItems] = useState<Revision[] | null>(null);
  const [selected, setSelected] = useState<RevisionText | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(drawerMode);

  const load = useCallback(
    async (revision?: number) => {
      setLoading(true);
      setError('');
      try {
        if (revision === undefined) {
          setItems(await api<Revision[]>(path));
          setSelected(null);
        } else {
          setSelected(await api<RevisionText>(path + '/' + revision));
        }
      } catch (problem) {
        setError(problem instanceof Error ? problem.message : 'The revision could not be loaded.');
      } finally {
        setLoading(false);
      }
    },
    [path],
  );

  useEffect(() => {
    if (!drawerMode) return;
    let active = true;
    void api<Revision[]>(path)
      .then((list) => {
        if (!active) return;
        setItems(list);
        setSelected(null);
        setError('');
      })
      .catch((problem) => {
        if (!active) return;
        setError(problem instanceof Error ? problem.message : 'The revision could not be loaded.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [drawerMode, path]);

  const statusText = (status: string) =>
    status === 'approved' ? 'Approved' : status === 'needs-review' ? 'In review' : 'Draft';

  const body = (
    <div className="history-drawer-body">
      <div className="history-drawer-meta">
        <p className="muted text-sm">Current saved revision {currentRevision}.</p>
        {!drawerMode && (
          <Button disabled={loading} onClick={() => void load()}>
            Load earlier revisions
          </Button>
        )}
      </div>

      {loading && <p role="status" className="muted text-sm">Loading revision history…</p>}
      {error && <p role="alert" className="status-banner status-banner--error">{error}</p>}

      {items && items.length === 0 && !loading && (
        <p className="muted text-sm">No earlier revisions were recorded yet.</p>
      )}

      {items && items.length > 0 && (
        <ul className="history-revision-list">
          {items.map((item) => {
            const isSelected = selected?.revision === item.revision;
            return (
              <li key={item.revision}>
                <button
                  type="button"
                  className={isSelected ? 'history-revision-item history-revision-item--active' : 'history-revision-item'}
                  disabled={loading}
                  onClick={() => void load(item.revision)}
                >
                  <div className="history-revision-row">
                    <strong>Revision {item.revision}</strong>
                    <span className="history-revision-status">{statusText(item.status)}</span>
                  </div>
                  <span className="history-revision-title">{item.title}</span>
                  {item.savedAt && (
                    <time className="history-revision-date" dateTime={item.savedAt}>
                      {new Date(item.savedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
                    </time>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {selected && (
        <section className="history-preview-panel" aria-label={`Revision ${selected.revision} preview`}>
          <div className="history-preview-header">
            <div>
              <h3>
                Revision {selected.revision} · {statusText(selected.status)}
              </h3>
              <p className="muted text-xs">{selected.title}</p>
            </div>
            {onRestore && (
              <Button tone="primary" disabled={loading} onClick={() => onRestore(selected.revision)}>
                Restore as draft
              </Button>
            )}
          </div>
          <div className="history-preview-content">
            <DocumentPreviewRenderer content={selected.content} variant="card" />
          </div>
        </section>
      )}
    </div>
  );

  if (drawerMode) return body;

  return (
    <details className="panel settings-panel">
      <summary>Revision history</summary>
      {body}
    </details>
  );
}
