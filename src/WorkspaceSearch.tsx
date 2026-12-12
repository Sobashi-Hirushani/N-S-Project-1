import starterTemplates from '../config/starter-templates.json' with { type: 'json' };
import { sitePath } from './site-path';
import { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { api } from './api';
import { documents } from './demo';
import { helpGroups } from './Help';

export type SearchTemplateMatch = {
  id: string;
  title: string;
  kind: string;
  content?: string;
};

type Result = { id: string; title: string; detail: string; kind?: string };
type Results = { documents: Result[]; templates: Result[]; help: Result[] };
type SearchItem = { id: string; title: string; kind: string; status?: string };

const empty: Results = { documents: [], templates: [], help: [] };

export default function WorkspaceSearch({
  workspaceId,
  onDocument,
  onSelectTemplate,
}: {
  workspaceId?: string;
  onDocument: (id: string) => void;
  onSelectTemplate?: (item: SearchTemplateMatch) => void;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const [response, setResponse] = useState<{ query: string; results: Results; failed?: boolean }>();
  const input = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const needle = query.trim().toLowerCase();
  const results = response?.query === needle ? response.results : empty;
  const ready = response?.query === needle;
  const resultsId = 'workspace-search-results';

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || document.querySelector('dialog[open]')) return;
      const target = event.target;
      const typing = target instanceof HTMLElement && Boolean(target.closest('input, textarea, select, [contenteditable]'));
      if ((event.key === '/' && !typing) || ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k')) {
        event.preventDefault();
        setMobileExpanded(true);
        setOpen(true);
        window.requestAnimationFrame(() => input.current?.focus());
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);

  useEffect(() => {
    if (!open || !needle) return;
    let active = true;
    const match = (text: string) => text.toLowerCase().includes(needle);
    const help = helpGroups.flatMap(group => group.articles.filter(article => match(group.title + ' ' + article.title)).map(article => ({
      id: article.title, title: article.title, detail: group.title,
    })));
    const timer = window.setTimeout(async () => {
      try {
        const found = workspaceId ? await Promise.all([
          api<{ documents: SearchItem[] }>('/workspaces/' + workspaceId + '?' + new URLSearchParams({ search: needle })),
          api<SearchItem[]>('/workspaces/' + workspaceId + '/templates'),
        ]) : null;
        if (!active) return;
        const statusLabel = (status?: string) => status === 'approved' ? 'Approved' : status === 'needs-review' ? 'Needs review' : 'Draft';
        const docs = found ? found[0].documents.map(item => ({
          id: item.id, title: item.title, detail: item.kind.replaceAll('-', ' ') + ' · ' + statusLabel(item.status),
        })) : documents.filter(item => match([item.title, item.type, item.context, item.status].join(' '))).map(item => ({
          id: item.id, title: item.title, detail: [item.type, item.context, item.status].join(' · '),
        }));

        const savedTemplates = (found?.[1] ?? []).filter(item => match(item.title + ' ' + item.kind));
        const builtinMatches = workspaceId
          ? (starterTemplates as SearchTemplateMatch[]).filter(item =>
              match([item.title, item.kind.replaceAll('-', ' ')].join(' ')),
            )
          : [];

        const seenTemplateIds = new Set<string>();
        const mergedTemplates: Result[] = [];
        for (const item of [...savedTemplates, ...builtinMatches]) {
          if (seenTemplateIds.has(item.id)) continue;
          seenTemplateIds.add(item.id);
          mergedTemplates.push({
            id: item.id,
            title: item.title,
            kind: item.kind,
            detail: item.kind.replaceAll('-', ' '),
          });
        }

        setResponse({ query: needle, results: { documents: docs, templates: mergedTemplates, help } });
      } catch {
        if (active) setResponse({ query: needle, results: { ...empty, help }, failed: true });
      }
    }, 150);
    return () => { active = false; window.clearTimeout(timer); };
  }, [needle, open, workspaceId]);

  async function handlePickTemplate(item: Result) {
    setOpen(false);
    setMobileExpanded(false);
    if (!onSelectTemplate || !item.kind) {
      window.location.assign('#templates');
      return;
    }
    const builtin = (starterTemplates as SearchTemplateMatch[]).find((t) => t.id === item.id);
    if (builtin) {
      onSelectTemplate(builtin);
      return;
    }
    if (workspaceId) {
      try {
        const detail = await api<SearchTemplateMatch>(`/workspaces/${workspaceId}/templates/${item.id}`);
        onSelectTemplate({ ...detail, id: item.id, kind: detail.kind || item.kind, title: detail.title || item.title });
        return;
      } catch { /* fallback below */ }
    }
    onSelectTemplate({ id: item.id, title: item.title, kind: item.kind });
  }

  return (
    <div
      className={`workspace-search ${mobileExpanded ? 'workspace-search--expanded' : ''}`}
      ref={area}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setOpen(false);
          setMobileExpanded(false);
        }
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && (open || mobileExpanded)) {
          event.preventDefault();
          setOpen(false);
          setMobileExpanded(false);
        }
        if (open && ['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) {
          const links = Array.from(area.current?.querySelectorAll<HTMLElement>('[data-search-item]') ?? []);
          if (!links.length || (event.key === 'Enter' && event.target !== input.current)) return;
          event.preventDefault();
          const index = links.indexOf(document.activeElement as HTMLElement);
          if (event.key === 'Enter') links[0].click();
          else if (event.key === 'ArrowUp' && index <= 0) input.current?.focus();
          else links[(index + (event.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length].focus();
        }
      }}
    >
      <button
        type="button"
        className="button button--quiet workspace-search-trigger"
        aria-label="Search documents, templates, and help"
        aria-expanded={mobileExpanded}
        onClick={() => {
          setMobileExpanded(true);
          setOpen(true);
          window.requestAnimationFrame(() => input.current?.focus());
        }}
      >
        <Search size={19} aria-hidden="true" />
      </button>
      <div className="workspace-search-field">
        <Search size={18} aria-hidden="true" />
        <input
          ref={input}
          aria-label="Search documents, templates, help"
          type="search"
          value={query}
          maxLength={160}
          placeholder="Search docs, templates, help"
          aria-controls={open ? resultsId : undefined}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onChange={(event) => { setQuery(event.target.value); setOpen(true); }}
        />
        {!query && <kbd className="search-shortcut-hint" aria-hidden="true">/</kbd>}
        {(query || mobileExpanded) && (
          <button
            type="button"
            className="workspace-search-clear"
            aria-label={query ? 'Clear search' : 'Close search'}
            onClick={() => {
              if (query) {
                setQuery('');
                input.current?.focus();
              } else {
                setOpen(false);
                setMobileExpanded(false);
              }
            }}
          >
            <X size={18} aria-hidden="true" />
          </button>
        )}
      </div>
      {open && (
        <div className="workspace-search-results" id={resultsId} aria-label="Search results">
          {!needle ? (
            <p className="muted">Type a document name, template, or help topic (for example: SOP, report, or PDF).</p>
          ) : !ready ? (
            <p role="status">Searching…</p>
          ) : (
            <>
              {response?.failed && <p role="status">Workspace results could not load. Reopen search to try again.</p>}
              {Object.values(results).every(group => !group.length) && !response?.failed && (
                <p role="status">Nothing found for “{query.trim()}”. Try fewer words or check the spelling.</p>
              )}
              {results.documents.length > 0 && (
                <section>
                  <h2>Documents</h2>
                  <ul>
                    {results.documents.map(item => (
                      <li key={item.id}>
                        <button
                          data-search-item
                          type="button"
                          onClick={() => { setOpen(false); setMobileExpanded(false); onDocument(item.id); }}
                        >
                          <strong>{item.title}</strong>
                          <small>{item.detail}</small>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {results.templates.length > 0 && (
                <section>
                  <h2>Templates</h2>
                  <ul>
                    {results.templates.map(item => (
                      <li key={item.id}>
                        <button
                          data-search-item
                          type="button"
                          onClick={() => void handlePickTemplate(item)}
                        >
                          <strong>{item.title}</strong>
                          <small>{item.detail}</small>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {results.help.length > 0 && (
                <section>
                  <h2>Help</h2>
                  <ul>
                    {results.help.map(item => (
                      <li key={item.id}>
                        <a data-search-item href={sitePath('/help?q=' + encodeURIComponent(item.title) + '#faq')} onClick={() => { setOpen(false); setMobileExpanded(false); }}>
                          <strong>{item.title}</strong>
                          <small>{item.detail}</small>
                        </a>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
