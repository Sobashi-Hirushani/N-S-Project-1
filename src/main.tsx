import { currentPath, sitePath } from './site-path';
import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/plus-jakarta-sans';
import './styles.css';
import { getAuthToken } from './api';
import { brand } from './brand';
import { ErrorBoundary, State } from './ui';

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    const key = 'scribeops_preload_reload';
    if (!sessionStorage.getItem(key)) {
      sessionStorage.setItem(key, '1');
      window.location.reload();
    }
  });
}

const PaymentLink = lazy(() => import('./PaymentLink'));
const AccountLink = lazy(() => import('./AccountLink'));
const Workspace = lazy(() => import('./Workspace'));
const AppComp = lazy(() => import('./App'));
const Site = lazy(() => import('./Site'));

const params = new URLSearchParams(location.search);
const hasStoredSession = Boolean(getAuthToken());
if (import.meta.env.PROD && currentPath === '/' && (params.get('workspace') === '1' || hasStoredSession) && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register(sitePath('/workspace-offline-worker.js')).catch(() => {});
}

function AppRouter() {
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
