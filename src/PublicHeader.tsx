import { useEffect, useState } from 'react';
import { BarChart3, BookOpen, Database, FileCheck2, Menu } from 'lucide-react';
import { getAuthToken } from './api';
import { brand } from './brand';
import { sitePath } from './site-path';
import ThemeControl from './ThemeControl';
import { Button, Dialog } from './ui';
import { KeyboardShortcutsModal, useGlobalShortcuts } from './KeyboardShortcuts';

export const siteLinks = [
  { id: 'product', label: 'Product' },
  { id: 'pricing', label: 'Pricing' },
  { id: 'policies', label: 'Policies' },
  { id: 'help', label: 'Help' },
] as const;

const featureLinks = [
  { id: 'business-memory', label: 'Business Memory', Icon: Database },
  { id: 'sop-builder', label: 'Guided SOPs', Icon: BookOpen },
  { id: 'client-reporting', label: 'Client reports', Icon: BarChart3 },
];
export const productLink = (id: string) => sitePath('/?site=product#' + id);
export const pageHref = (id: string) => sitePath(id === 'product' ? '/' : '/' + id);

function FeatureNav({ page, onLink }: { page: string; onLink: () => void }) {
  return <nav className="feature-nav" aria-label="ScribeOps navigation">
    <div className="nav-group">
      <div className="nav-label">Website</div>
      {siteLinks.map(({ id, label }) => <a key={id} href={pageHref(id)} aria-current={id === page ? 'page' : undefined} onClick={onLink}>{label}</a>)}
      <a href={sitePath("/help#faq")} onClick={onLink}>Frequently asked questions</a>
    </div>
    <div className="nav-group">
      <div className="nav-label">Product features</div>
      {featureLinks.map(({ id, label, Icon }) => <a key={id} href={productLink(id)} onClick={onLink}>
        <Icon size={18} aria-hidden="true" />{label}
      </a>)}
      <a href={productLink('how-it-works')} onClick={onLink}><FileCheck2 size={18} aria-hidden="true" />Review and PDF export</a>
    </div>
    <div className="nav-group">
      <div className="nav-label">Sample workspace</div>
      <a href={sitePath('/?demo=1#overview')} onClick={onLink}>Overview</a>
      <a href={sitePath('/?demo=1#documents')} onClick={onLink}>All documents</a>
      <a href={sitePath(getAuthToken() ? '/?workspace=1#workspace' : '/?workspace=1')}>
        {getAuthToken() ? 'Open workspace' : 'Sign in'}
      </a>
    </div>
  </nav>;
}

export default function PublicHeader({ page = '', account, theme, changeTheme }: {
  page?: string; account?: 'signin' | 'signup'; theme: string; changeTheme: (value: string) => void;
}) {
  const BrandMark = brand.mark;
  const [menuOpen, setMenuOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  useGlobalShortcuts({
    scope: 'site',
    onOpenShortcuts: () => setShortcutsOpen(true),
  });

  useEffect(() => {
    let start: { x: number; y: number } | null = null;

    function begin(event: TouchEvent) {
      start = null;
      if (event.touches.length !== 1) return;
      const { clientX: x, clientY: y } = event.touches[0];
      const dialog = document.querySelector('dialog[open]');
      if (menuOpen ? dialog?.id !== 'site-feature-drawer' : Boolean(dialog) || x > 32) return;
      start = { x, y };
    }

    function end(event: TouchEvent) {
      if (!start || event.touches.length > 0 || !event.changedTouches.length) return;
      const { clientX, clientY } = event.changedTouches[0];
      const distance = clientX - start.x;
      const vertical = Math.abs(clientY - start.y);
      start = null;
      if (Math.abs(distance) < 64 || Math.abs(distance) < vertical * 1.4) return;
      if (menuOpen && distance < 0) setMenuOpen(false);
      if (!menuOpen && distance > 0) setMenuOpen(true);
    }

    function cancel() { start = null; }
    document.addEventListener('touchstart', begin, { passive: true });
    document.addEventListener('touchend', end, { passive: true });
    document.addEventListener('touchcancel', cancel, { passive: true });
    return () => {
      document.removeEventListener('touchstart', begin);
      document.removeEventListener('touchend', end);
      document.removeEventListener('touchcancel', cancel);
    };
  }, [menuOpen]);
  return <>
    <header className="material-header">
      <div className="material-header-inner">
        <Button className="feature-menu-toggle" tone="quiet" aria-label="Open features menu" aria-haspopup="dialog"
          aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><Menu size={21} aria-hidden="true" /></Button>
        <a className="wordmark" href={sitePath('/?site=product')}><span className="brand-symbol"><BrandMark size={20} aria-hidden="true" /></span>{brand.name}</a>
        <nav aria-label="Site navigation" className="material-nav">
          {siteLinks.map(({ id, label }) => <a key={id} href={pageHref(id)} aria-current={id === page ? 'page' : undefined}>{label}</a>)}
        </nav>
        <div className="site-account-actions">
          <a
            className="button button--primary"
            href={sitePath(getAuthToken() ? '/?workspace=1#workspace' : '/?workspace=1')}
            aria-current={account === 'signin' ? 'page' : undefined}
          >
            {getAuthToken() ? 'Open workspace' : 'Sign in'}
          </a>
          <ThemeControl value={theme} onChange={changeTheme} />
        </div>
      </div>
    </header>
    {menuOpen && <Dialog id="site-feature-drawer" title="Explore ScribeOps" sheet onClose={() => setMenuOpen(false)}>
      <FeatureNav page={page} onLink={() => setMenuOpen(false)} />
    </Dialog>}
    <KeyboardShortcutsModal isOpen={shortcutsOpen} onClose={() => setShortcutsOpen(false)} scope="site" />
  </>;
}
