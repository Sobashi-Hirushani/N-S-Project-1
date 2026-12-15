import { currentPath, sitePath } from './site-path';
import { StrictMode, Suspense, lazy, useEffect, type ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/plus-jakarta-sans';
import './styles.css';
import { getAuthToken } from './api';
import { brand } from './brand';
import { ErrorBoundary, State } from './ui';

const CHUNK_RELOAD_KEY = 'scribeops_chunk_err_reload';

function lazyComponent<T extends ComponentType<unknown>>(
  factory: () => Promise<{ default: T }>,
) {
  return lazy(async () => {
    try {
      const module = await factory();
      if (!module || typeof module !== 'object' || !('default' in module)) {
        throw new Error('Dynamic module import did not produce a default export');
      }
      return module;
    } catch (err) {
      if (typeof window !== 'undefined') {
        if (!sessionStorage.getItem(CHUNK_RELOAD_KEY)) {
          sessionStorage.setItem(CHUNK_RELOAD_KEY, '1');
          window.location.reload();
          return new Promise<{ default: T }>(() => {});
        }
      }
      throw err;
    }
  });
}

const PaymentLink = lazyComponent(() => import('./PaymentLink'));
const AccountLink = lazyComponent(() => import('./AccountLink'));
const Workspace = lazyComponent(() => import('./Workspace'));
const AppComp = lazyComponent(() => import('./App'));
const Site = lazyComponent(() => import('./Site'));

const params = new URLSearchParams(location.search);
const hasStoredSession = Boolean(getAuthToken());
if (import.meta.env.PROD && currentPath === '/' && (params.get('workspace') === '1' || hasStoredSession) && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register(sitePath('/workspace-offline-worker.js')).catch(() => {});
}

function AppRouter() {
  useEffect(() => {
    sessionStorage.removeItem(CHUNK_RELOAD_KEY);
  }, []);

  if (params.has('_ptxn')) return <PaymentLink />;
  if (['/forgot-password', '/reset-password', '/verify-email', '/invite'].includes(currentPath)) return <AccountLink />;
  if (params.has('workspace')) return <Workspace />;
  if (currentPath === '/' && hasStoredSession && !params.has('site') && !params.has('demo')) return <Workspace />;
  if (params.has('demo') || (currentPath === '/' && location.hash && !params.has('site'))) return <AppComp />;
  return <Site />;
}

if (brand.favicon) {
  const favicon = document.createElement('link');
  favicon.rel = 'icon';
  favicon.href = sitePath('/' + brand.favicon);
  document.head.append(favicon);
}
document.title = `${brand.name} | Operations Workspace`;
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <Suspense fallback={<main className="fatal"><State kind="loading" title="Loading workspace…" /></main>}>
        <AppRouter />
      </Suspense>
    </ErrorBoundary>
  </StrictMode>,
);
