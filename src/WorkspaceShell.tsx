import { useEffect, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { ChevronRight, Database, Files, Menu, Plus, SunMoon } from 'lucide-react';
import { brand } from './brand';
import { navigation, pages } from './navigation';
import { Button, Dialog } from './ui';

export function WorkspaceShell({ current, workspace, detail, actions, search, footer, themeControl, main, children, demo = false, canCreate = true }: {
  current: string;
  workspace: string;
  detail: string;
  actions: ReactNode;
  search?: ReactNode;
  footer?: ReactNode;
  themeControl?: ReactNode;
  main: RefObject<HTMLElement | null>;
  children: ReactNode;
  demo?: boolean;
  canCreate?: boolean;
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const dock = useRef<HTMLElement>(null);
  useEffect(() => {
    const desktop = matchMedia('(min-width: 64rem)');
    const closeOnDesktop = () => { if (desktop.matches) setDrawerOpen(false); };
    const close = () => setDrawerOpen(false);
    desktop.addEventListener('change', closeOnDesktop);
    window.addEventListener('hashchange', close);
    return () => {
      desktop.removeEventListener('change', closeOnDesktop);
      window.removeEventListener('hashchange', close);
    };
  }, []);
  const BrandMark = brand.mark;
  const label = !demo && current === 'settings' ? 'Settings' : pages.find(({ id }) => id === current)?.label ?? 'Overview';
  const groups = demo ? navigation : [
    { label: 'Workspace', pages: pages.filter(({ id }) => ['overview', 'create', 'documents', 'templates', 'memory', 'profiles'].includes(id) && (id !== 'create' || canCreate)) },
    { label: 'Settings', pages: pages.filter(({ id }) => ['team', 'settings', 'billing', 'help'].includes(id)) },
  ];
  function menu(onNavigate?: () => void) {
    return <nav aria-label="Workspace navigation" className="navigation">
      {groups.map((group) => <div key={group.label} className="nav-group">
        <div className="nav-label">{group.label}</div>
        <ul>{group.pages.map(({ id, icon: Icon, label, future }) => <li key={id}>
          <a href={id === 'overview' && !demo ? '#workspace' : '#' + id}
            aria-current={current === id ? 'page' : undefined} onClick={onNavigate}>
            <Icon size={17} aria-hidden="true" /><span>{!demo && id === 'settings' ? 'Settings' : label}</span>
            {demo && future && <span className="nav-later">Sign in</span>}
          </a>
        </li>)}</ul>
      </div>)}
    </nav>;
  }

  const quickLinks = [
    { id: 'overview', label: 'Overview', Icon: pages[0].icon },
    { id: 'documents', label: 'Docs', Icon: Files },
    ...(canCreate ? [{ id: 'create', label: 'Create', Icon: Plus }] : []),
    ...(demo ? [{ id: 'settings', label: 'Appearance', Icon: SunMoon }] : [{ id: 'memory', label: 'Memory', Icon: Database }]),
  ];
  const appearance = themeControl && <div className="workspace-theme"><span>Theme</span>{themeControl}</div>;
  return <div className={demo ? 'app-shell' : 'app-shell authenticated-shell'}>
    <a className="skip-link" href="#main-content" onClick={(event) => {
      event.preventDefault();
      main.current?.focus();
      main.current?.scrollIntoView();
    }}>Skip to content</a>
    <aside className="sidebar">
      <div className="wordmark"><span className="brand-symbol"><BrandMark size={19} aria-hidden="true" /></span>{brand.name}</div>
      <div className="workspace-card"><strong>{workspace}</strong><span>{detail}</span></div>
      {menu()}
      {appearance}
      {footer}
    </aside>
    <div className="app-body">
      <header className="app-header">
        <div className="header-location">
          <Button className="menu-trigger" tone="quiet" aria-label="Open navigation" aria-haspopup="dialog"
            aria-expanded={drawerOpen} onClick={() => setDrawerOpen(true)}><Menu size={22} aria-hidden="true" /></Button>
          <span className="mobile-brand">{brand.name}</span>
          <span className="breadcrumb">
            <a href={demo ? '#overview' : '#workspace'} className="hover:underline" style={{ color: 'inherit', textDecoration: 'none' }}>
              <strong>{workspace}</strong>
            </a>
            <ChevronRight size={15} aria-hidden="true" />
            <span>{label}</span>
          </span>
        </div>
        {!demo && search}
        <div className="header-actions">{actions}</div>
        {demo && search}
      </header>
      {drawerOpen && <Dialog title={brand.name} sheet fallbackFocus={main} onClose={() => setDrawerOpen(false)}>
        {menu(() => setDrawerOpen(false))}
        {appearance}
      </Dialog>}
      <main id="main-content" ref={main} tabIndex={-1} className={demo ? 'main-content' : 'main-content launch-workspace'}
        onFocus={(event) => {
          const target = event.target;
          if (target === event.currentTarget || target.closest('dialog') || !target.matches(':focus-visible')) return;
          requestAnimationFrame(() => {
            const boundary = dock.current?.getBoundingClientRect();
            if (document.activeElement !== target || !boundary?.height) return;
            const overlap = target.getBoundingClientRect().bottom - boundary.top;
            if (overlap >= 0) window.scrollBy({ top: overlap + 8, behavior: 'instant' });
          });
        }}>
        {children}
      </main>
      <nav ref={dock} className="mobile-dock" aria-label="Quick navigation">
        {quickLinks.map(({ id, label, Icon }) => <a key={id} href={id === 'overview' && !demo ? '#workspace' : '#' + id}
          aria-current={current === id ? 'page' : undefined}>
          <Icon size={19} aria-hidden="true" />{label}
        </a>)}
        {!demo && <Button tone="quiet" aria-haspopup="dialog" aria-expanded={drawerOpen} onClick={() => setDrawerOpen(true)}><Menu size={19} aria-hidden="true" />More</Button>}
      </nav>
    </div>
  </div>;
}
