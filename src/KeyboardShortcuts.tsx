import { useEffect } from 'react';
import { Keyboard, Compass, Sparkles } from 'lucide-react';
import { sitePath } from './site-path';
import { Dialog, Button } from './ui';

export type ShortcutScope = 'demo' | 'workspace' | 'site';

export type ShortcutItem = {
  keys: string[];
  description: string;
  category: 'General' | 'Navigation' | 'Actions';
};

const WORKSPACE_SHORTCUTS: ShortcutItem[] = [
  { keys: ['/'], description: 'Focus search bar', category: 'General' },
  { keys: ['⌘ / Ctrl', 'K'], description: 'Focus search bar', category: 'General' },
  { keys: ['?'], description: 'Open keyboard shortcuts', category: 'General' },
  { keys: ['Esc'], description: 'Close dialogs, drawers, or search', category: 'General' },
  { keys: ['g', 'o'], description: 'Go to Overview', category: 'Navigation' },
  { keys: ['g', 'd'], description: 'Go to All Documents', category: 'Navigation' },
  { keys: ['g', 'c'], description: 'Go to Create Document', category: 'Navigation' },
  { keys: ['g', 'm'], description: 'Go to Business Memory', category: 'Navigation' },
  { keys: ['g', 't'], description: 'Go to Templates', category: 'Navigation' },
  { keys: ['g', 'b'], description: 'Go to Billing & Usage', category: 'Navigation' },
  { keys: ['g', 's'], description: 'Go to Settings', category: 'Navigation' },
  { keys: ['g', 'h'], description: 'Go to Help & Support', category: 'Navigation' },
  { keys: ['Alt', '→'], description: 'Next SOP wizard step', category: 'Actions' },
  { keys: ['Alt', '←'], description: 'Previous SOP wizard step', category: 'Actions' },
  { keys: ['Ctrl / ⌘', '↵'], description: 'Advance step or generate draft', category: 'Actions' },
];

const SITE_SHORTCUTS: ShortcutItem[] = [
  { keys: ['/'], description: 'Focus Help search bar (on Help page)', category: 'General' },
  { keys: ['⌘ / Ctrl', 'K'], description: 'Focus Help search bar (on Help page)', category: 'General' },
  { keys: ['?'], description: 'Open keyboard shortcuts', category: 'General' },
  { keys: ['Esc'], description: 'Close dialogs or menus', category: 'General' },
  { keys: ['g', 'h'], description: 'Go to Product overview', category: 'Navigation' },
  { keys: ['g', 'p'], description: 'Go to Pricing', category: 'Navigation' },
  { keys: ['g', 'o'], description: 'Go to Workspace policies', category: 'Navigation' },
  { keys: ['g', 'e'], description: 'Go to Help center', category: 'Navigation' },
  { keys: ['g', 'c'], description: 'Go to Contact support', category: 'Navigation' },
  { keys: ['g', 'w'], description: 'Open sample workspace', category: 'Navigation' },
  { keys: ['g', 'l'], description: 'Go to Sign in', category: 'Navigation' },
];

export const SHORTCUTS: ShortcutItem[] = WORKSPACE_SHORTCUTS;

export function useGlobalShortcuts({
  demo = false,
  scope,
  canCreate = true,
  onNavigate,
  onOpenShortcuts,
}: {
  demo?: boolean;
  scope?: ShortcutScope;
  canCreate?: boolean;
  onNavigate?: (id: string) => void;
  onOpenShortcuts?: () => void;
}) {
  const activeScope: ShortcutScope = scope ?? (demo ? 'demo' : 'workspace');

  useEffect(() => {
    let pendingG = false;
    let timer: number | null = null;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      const isInput =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        Boolean(target?.closest('[contenteditable="true"]'));

      const dialogOpen = Boolean(document.querySelector('dialog[open]'));

      if (event.key === '?' && !event.ctrlKey && !event.metaKey && !event.altKey && !isInput && !dialogOpen) {
        event.preventDefault();
        onOpenShortcuts?.();
        return;
      }

      if (dialogOpen || isInput) {
        pendingG = false;
        return;
      }

      // Skip shortcuts when modifier keys are held (except Shift for uppercase ?)
      if (event.ctrlKey || event.metaKey || event.altKey) {
        pendingG = false;
        return;
      }

      const key = event.key.toLowerCase();

      if (!pendingG && key === 'g') {
        pendingG = true;
        if (timer) window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          pendingG = false;
        }, 1200);
        return;
      }

      if (pendingG) {
        pendingG = false;
        if (timer) window.clearTimeout(timer);

        if (activeScope === 'site') {
          const siteRouteMap: Record<string, string> = {
            h: sitePath('/'),
            p: sitePath('/pricing'),
            o: sitePath('/policies'),
            e: sitePath('/help'),
            c: sitePath('/contact'),
            w: sitePath('/?demo=1'),
            l: sitePath('/?workspace=1'),
          };
          const destination = siteRouteMap[key];
          if (destination) {
            event.preventDefault();
            if (onNavigate) onNavigate(destination);
            else window.location.assign(destination);
          }
          return;
        }

        const routeMap: Record<string, string> = {
          o: activeScope === 'demo' ? 'overview' : 'workspace',
          d: 'documents',
          ...(canCreate ? { c: 'create' } : {}),
          m: 'memory',
          t: 'templates',
          b: 'billing',
          s: 'settings',
          h: 'help',
        };

        const destination = routeMap[key];
        if (destination) {
          event.preventDefault();
          if (onNavigate) {
            onNavigate(destination);
          } else {
            window.location.hash = '#' + destination;
          }
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (timer) window.clearTimeout(timer);
    };
  }, [activeScope, canCreate, onNavigate, onOpenShortcuts]);
}

export function KeyboardShortcutsModal({
  isOpen,
  onClose,
  scope = 'workspace',
}: {
  isOpen: boolean;
  onClose: () => void;
  scope?: ShortcutScope;
}) {
  if (!isOpen) return null;

  const list = scope === 'site' ? SITE_SHORTCUTS : WORKSPACE_SHORTCUTS;
  const categories = (['General', 'Navigation', 'Actions'] as const).filter((cat) =>
    list.some((item) => item.category === cat),
  );

  return (
    <Dialog title="Keyboard Shortcuts" onClose={onClose}>
      <div className="shortcuts-dialog-content">
        <p className="text-sm text-[var(--muted)] mb-2 leading-relaxed">
          Use these keyboard shortcuts anywhere on the page when you are not typing in a text box.
        </p>

        <div className="grid gap-5">
          {categories.map((category) => {
            const items = list.filter((s) => s.category === category);
            return (
              <section key={category} className="space-y-2">
                <div className="flex items-center gap-2 pb-1.5 border-b border-[var(--line)]">
                  {category === 'General' && <Keyboard className="w-4 h-4 text-[var(--accent-ink)]" aria-hidden="true" />}
                  {category === 'Navigation' && <Compass className="w-4 h-4 text-[var(--accent-ink)]" aria-hidden="true" />}
                  {category === 'Actions' && <Sparkles className="w-4 h-4 text-[var(--accent-ink)]" aria-hidden="true" />}
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">{category}</h3>
                </div>

                <div className="grid gap-1.5">
                  {items.map((item) => (
                    <div
                      key={`${item.category}-${item.description}`}
                      className="flex items-center justify-between gap-3 py-1.5 px-2 rounded-lg hover:bg-[var(--soft)] text-sm transition-colors"
                    >
                      <span className="text-[var(--ink)] font-medium">{item.description}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        {item.keys.map((k, ki) => (
                          <span key={ki} className="inline-flex items-center gap-1">
                            {ki > 0 && <span className="text-xs text-[var(--muted)]">+</span>}
                            <kbd>{k}</kbd>
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>

        <div className="pt-4 border-t border-[var(--line)] mt-2 flex items-center justify-between gap-3">
          <span className="text-xs text-[var(--muted)]">Press <kbd>Esc</kbd> anytime to close</span>
          <Button tone="neutral" onClick={onClose}>Done</Button>
        </div>
      </div>
    </Dialog>
  );
}
