import { currentPath, sitePath } from './site-path';
import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/plus-jakarta-sans';
import './styles.css';
import { brand } from './brand';
import { ErrorBoundary, State } from './ui';

const params = new URLSearchParams(location.search);
if (import.meta.env.PROD && currentPath === '/' && params.get('workspace') === '1' && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register(sitePath('/workspace-offline-worker.js')).catch(() => {});
}
const App = lazy(() => {
  if (params.has('_ptxn')) return import('./PaymentLink');
  if (['/forgot-password', '/reset-password', '/verify-email', '/invite'].includes(currentPath)) return import('./AccountLink');
  if (params.has('workspace')) return import('./Workspace');
  if (params.has('demo') || (currentPath === '/' && location.hash && !params.has('site'))) return import('./App');
  return import('./Site');
});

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
        <App />
      </Suspense>
    </ErrorBoundary>
  </StrictMode>,
);
