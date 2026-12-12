import { sitePath } from './site-path';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { brand } from './brand';
import Dashboard from './Dashboard';
import { DocumentBrowser } from './documents';
import { documents } from './demo';
import type { Document } from './demo';
import WorkspaceSearch from './WorkspaceSearch';
import { pages } from './navigation';
import { themes, useTheme } from './theme';
import { Dialog, Select, State } from './ui';
import { WorkspaceShell } from './WorkspaceShell';
import { Home } from 'lucide-react';

function readPage() {
  return pages.find((page) => '#' + page.id === location.hash) ?? pages[0];
}

export default function App() {
  const [route, setRoute] = useState(() => ({ page: readPage(), focus: null as 'main' | null }));
  const { page } = route;
  const fullDocumentId = new URLSearchParams(location.search).get('sample-document');
  const fullDocument = documents.find(item => item.id === fullDocumentId);
  const [preview, setPreview] = useState<Document | null>(null);
  const main = useRef<HTMLElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const { theme, changeTheme, saved } = useTheme();

  useEffect(() => {
    function navigate() {
      const next = readPage();
      setPreview(null);
      setRoute({ page: next, focus: 'main' });
    }
    window.addEventListener('hashchange', navigate);
    return () => window.removeEventListener('hashchange', navigate);
  }, []);

  useLayoutEffect(() => {
    if (route.focus === 'main') {
      main.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }, [route]);

  useEffect(() => {
    document.title = `${page.label} | ${brand.name}`;
  }, [page]);

  return <WorkspaceShell current={page.id} workspace={brand.workspace} detail="Demo workspace" demo main={main} search={<WorkspaceSearch onDocument={id => setPreview(documents.find(item => item.id === id) ?? null)} />}
    footer={<div className="sidebar-person"><span className="avatar" aria-hidden="true">{brand.initials}</span>
      <div><strong>{brand.person}</strong><p className="muted text-xs">{brand.role}</p></div>
    </div>}
    actions={<>
      <a className="button button--quiet header-home-button" href={sitePath('/')} aria-label="Home · landing page">
        <Home size={16} aria-hidden="true" />
        <span>Home</span>
      </a>
      <a className="button button--primary header-signin-link" href={sitePath('/?workspace=1')}>Sign in</a>
    </>}
    mobileMenuItems={<>
      <a className="button button--neutral w-full justify-center flex items-center gap-2" href={sitePath('/')} aria-label="Home · landing page">
        <Home size={16} aria-hidden="true" />
        <span>Home</span>
      </a>
      <a className="button button--primary w-full justify-center" href={sitePath('/?workspace=1')}>Sign in</a>
    </>}>
        <div className="workspace-page-stack">
        <div className="demo-label"><span aria-hidden="true" /> Demo workspace · Synthetic data only</div>
        <div key={page.id} className="m3-page-transition">
        {page.id === 'overview' && <Dashboard onOpen={setPreview} />}
        {page.id === 'documents' && fullDocument && <article className="panel settings-panel">
          <a className="text-link" href={sitePath('/?demo=1#documents')}>Back to all documents</a>
          <h1>{fullDocument.title}</h1>
          <p className="muted">{fullDocument.type} · {fullDocument.status} · {fullDocument.context}</p>
          <p>{fullDocument.summary}</p>
          <p className="muted">Updated {fullDocument.updated}</p>
        </article>}
        {page.id === 'documents' && !fullDocument && <>
          <div className="page-heading"><div><h1>All Documents</h1><p className="muted">Browse read-only sample documents.</p></div></div>
          <section className="panel browser-panel" aria-label="Document browser"><DocumentBrowser onOpen={setPreview} searchRef={searchInput} /></section>
        </>}
        {page.id === 'settings' && <>
          <div className="page-heading"><div><h1>Appearance</h1><p className="muted">Set the theme for this browser.</p></div></div>
          <section className="panel settings-panel" aria-labelledby="theme-heading">
            <h2 id="theme-heading">Color theme</h2>
            <p className="muted" id="theme-description">System follows your device’s appearance preference.</p>
            <Select label="Theme" aria-describedby="theme-description" value={theme} onChange={(event) => changeTheme(event.target.value)}>
              {themes.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
            </Select>
            <p role="status" className={saved === null ? 'sr-only' : 'muted'}>
              {saved === null ? '' : saved
                ? `${themes.find(({ value }) => value === theme)?.label} theme saved for this browser.`
                : 'Theme applied for now. This browser could not save your preference.'}
            </p>
          </section>
        </>}
        {page.id === 'create' && <section className="panel settings-panel">
          <h1>Sign in to create your own</h1>
          <p>You can browse the sample documents, or sign in to create your own.</p>
          <a className="button button--primary" href={sitePath('/?workspace=1')}>Sign in</a>
          <a className="text-link" href="#documents">Browse sample documents</a>
        </section>}
        {page.future && page.id !== 'create' && <>
          <div className="page-heading"><div><h1>{page.label}</h1></div></div>
          <section className="panel"><State kind="empty" title={`Sign in to use ${page.label}`}>
            <p>This sample workspace is read-only. Sign in to use {page.label} with your own documents.</p>
            <div className="flex flex-wrap gap-2">
              <a className="button button--primary" href={sitePath('/?workspace=1')}>Sign in</a>
              <a className="button button--quiet" href="#overview">Back to overview</a>
            </div>
          </State></section>
        </>}
        </div>
        </div>
      {preview && <Dialog title={preview.title} onClose={() => setPreview(null)}>
        <p className="muted">Read-only sample · {preview.type} · {preview.status}</p>
        <p>{preview.summary}</p>
        <a className="button button--neutral" href={sitePath('/?demo=1&sample-document=' + encodeURIComponent(preview.id) + '#documents')}>Open full document</a>
        <dl className="document-details">
          <div><dt>Client or context</dt><dd>{preview.context}</dd></div>
          <div><dt>Last modified</dt><dd>{preview.updated}</dd></div>
        </dl>
      </Dialog>}
  </WorkspaceShell>;
}
