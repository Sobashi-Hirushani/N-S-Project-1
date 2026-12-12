import { useEffect, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { ChevronRight, Database, Files, Menu, Plus, SunMoon } from 'lucide-react';
import { brand } from './brand';
import { navigation, pages } from './navigation';
import { Button, Dialog } from './ui';
import { KeyboardShortcutsModal, useGlobalShortcuts } from './KeyboardShortcuts';

export function WorkspaceShell({ current, workspace, detail, actions, mobileMenuItems, search, footer, main, children, demo = false, canCreate = true }: {
  current: string;
  workspace: string;
  detail: string;
  actions: ReactNode;
  mobileMenuItems?: ReactNode;
  search?: ReactNode;
  footer?: ReactNode;
  main: RefObject<HTMLElement | null>;
  children: ReactNode;
  demo?: boolean;
  canCreate?: boolean;
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const dock = useRef<HTMLElement>(null);

  useGlobalShortcuts({
    demo,
    canCreate,
    onOpenShortcuts: () => setShortcutsOpen(true),
  });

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
    { label: 'Workspace', pages: pages.filter(({ id }) => ['overview', 'create', 'documents', 'templates', 'memory'].includes(id) && (id !== 'create' || canCreate)) },
    { label: 'Settings', pages: pages.filter(({ id }) => ['team', 'settings', 'billing', 'help'].includes(id)) },
  ];

  function menu(onNavigate?: () => void) {
    return (
      <nav aria-label="Workspace navigation" className="navigation">
        {groups.map((group) => (
          <div key={group.label} className="nav-group">
            <div className="nav-label">{group.label}</div>
            <ul>
              {group.pages.map(({ id, icon: Icon, label: pageLabel, future }) => (
                <li key={id}>
                  <a
                    href={id === 'overview' && !demo ? '#workspace' : '#' + id}
                    aria-current={current === id ? 'page' : undefined}
                    onClick={onNavigate}
                  >
                    <Icon size={17} aria-hidden="true" />
                    <span>{!demo && id === 'settings' ? 'Settings' : pageLabel}</span>
                    {demo && future && <span className="nav-later">Sign in</span>}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
    );
  }

  const quickLinks = [
    { id: 'overview', label: 'Overview', Icon: pages[0].icon },
    { id: 'documents', label: 'Docs', Icon: Files },
    ...(canCreate ? [{ id: 'create', label: 'Create', Icon: Plus }] : []),
    ...(demo ? [{ id: 'settings', label: 'Appearance', Icon: SunMoon }] : [{ id: 'memory', label: 'Memory', Icon: Database }]),
  ];

  return (
    <div className={demo ? 'app-shell' : 'app-shell authenticated-shell'}>
      <a
        className="skip-link"
        href="#main-content"
        onClick={(event) => {
          event.preventDefault();
          main.current?.focus();
          main.current?.scrollIntoView();
        }}
      >
        Skip to content
      </a>

      <aside className="sidebar">
        <div className="wordmark">
          <span className="brand-symbol"><BrandMark size={19} aria-hidden="true" /></span>
          <span className="truncate">{brand.name}</span>
        </div>
        <div className="workspace-card">
          <strong>{workspace}</strong>
          <span>{detail}</span>
        </div>
        {menu()}
        {footer}
      </aside>

      <div className="app-body">
        <header className="app-header">
          <div className="header-location">
            <Button
              className="menu-trigger"
              tone="quiet"
              aria-label="Open navigation"
              aria-haspopup="dialog"
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen(true)}
            >
              <Menu size={22} aria-hidden="true" />
            </Button>
            <nav className="breadcrumb" aria-label="Breadcrumb">
              <a href={demo ? '#overview' : '#workspace'} className="breadcrumb-workspace">
                <strong>{workspace}</strong>
              </a>
              <ChevronRight size={15} className="breadcrumb-sep" aria-hidden="true" />
              <span className="breadcrumb-current">{label}</span>
            </nav>
          </div>

          {search}

          <div className="header-actions">
            {actions}
          </div>
        </header>

        {drawerOpen && (
          <Dialog title={brand.name} sheet fallbackFocus={main} onClose={() => setDrawerOpen(false)}>
            <div className="workspace-card">
              <strong>{workspace}</strong>
              <span>{detail}</span>
            </div>
            {menu(() => setDrawerOpen(false))}
            {mobileMenuItems && <div className="drawer-extra-actions" onClick={() => setDrawerOpen(false)}>{mobileMenuItems}</div>}
            {footer}
          </Dialog>
        )}

        <main
          id="main-content"
          ref={main}
          tabIndex={-1}
          className={demo ? 'main-content' : 'main-content launch-workspace'}
          onFocus={(event) => {
            const target = event.target;
            if (target === event.currentTarget || target.closest('dialog') || !target.matches(':focus-visible')) return;
            requestAnimationFrame(() => {
              const boundary = dock.current?.getBoundingClientRect();
              if (document.activeElement !== target || !boundary?.height) return;
              const overlap = target.getBoundingClientRect().bottom - boundary.top;
              if (overlap >= 0) window.scrollBy({ top: overlap + 8, behavior: 'instant' });
            });
          }}
        >
          {children}
        </main>

        <nav ref={dock} className="mobile-dock" aria-label="Quick navigation">
          {quickLinks.map(({ id, label: linkLabel, Icon }) => (
            <a
              key={id}
              href={id === 'overview' && !demo ? '#workspace' : '#' + id}
              aria-current={current === id ? 'page' : undefined}
            >
              <Icon size={19} aria-hidden="true" />
              <span>{linkLabel}</span>
            </a>
          ))}
          <Button
            tone="quiet"
            aria-haspopup="dialog"
            aria-expanded={drawerOpen}
            onClick={() => setDrawerOpen(true)}
          >
            <Menu size={19} aria-hidden="true" />
            <span>More</span>
          </Button>
        </nav>
      </div>

      <KeyboardShortcutsModal
        isOpen={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
        scope={demo ? 'demo' : 'workspace'}
      />
    </div>
  );
}
