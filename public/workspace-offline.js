/* global document, localStorage, sessionStorage, location, URLSearchParams, matchMedia */
const notice = document.querySelector('#notice');
const status = document.querySelector('#status');
const title = document.querySelector('#title');
const content = document.querySelector('#content');
const resume = document.querySelector('#resume');

const retry = new URLSearchParams(location.search).get('recover') === '1' ? '2' : '1';
const workspace = new URLSearchParams({ workspace: '1', recover: retry });
resume.href = '?' + workspace + '#documents';

try {
  const theme = localStorage.getItem('workspace.appearance.v1');
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
} catch { /* Use the system theme if storage is unavailable. */ }

const toggle = document.querySelector('#theme-toggle');
const scheme = matchMedia('(prefers-color-scheme: dark)');
const root = document.documentElement;
function updateThemeToggle() {
  const dark = root.dataset.theme === 'dark' || (!root.dataset.theme && scheme.matches);
  toggle.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
  document.querySelector('#theme-moon').toggleAttribute('hidden', dark);
  document.querySelector('#theme-sun').toggleAttribute('hidden', !dark);
}
toggle.addEventListener('click', () => {
  root.dataset.theme = toggle.getAttribute('aria-label') === 'Switch to light mode' ? 'light' : 'dark';
  try { localStorage.setItem('workspace.appearance.v1', root.dataset.theme); }
  catch { /* Keep the chosen appearance for the current screen. */ }
  updateThemeToggle();
});
scheme.addEventListener('change', updateThemeToggle);
updateThemeToggle();
toggle.hidden = false;

try {
  const key = sessionStorage.getItem('scribeops.offline-active:' + location.pathname);
  const draft = key?.startsWith('scribeops.offline.') ? JSON.parse(sessionStorage.getItem(key)) : null;
  if (draft && /^[a-f0-9-]{36}$/i.test(draft.id) && typeof draft.title === 'string' &&
      typeof draft.content === 'string' && Number.isInteger(draft.revision)) {
    title.value = draft.title;
    content.value = draft.content;
    document.querySelector('#draft').hidden = false;
    if (typeof draft.workspaceId === 'string' && /^[a-f0-9-]{36}$/i.test(draft.workspaceId)) {
      workspace.set('open', draft.workspaceId);
    }
    resume.href = '?' + workspace + '#documents/' + draft.id;
    notice.textContent = 'You can keep editing in this tab. Reconnect and return to the workspace to review and save these changes.';
    const beforeOfflineReload = draft.beforeOfflineReload ?? { title: draft.title, content: draft.content, status: draft.status };
    const save = () => {
      try {
        sessionStorage.setItem(key, JSON.stringify({ ...draft, beforeOfflineReload, title: title.value, content: content.value }));
        if (status.textContent !== 'Changes kept in this tab.') status.textContent = 'Changes kept in this tab.';
      } catch { status.textContent = 'This tab could not keep the latest changes. Copy your text before leaving.'; }
    };
    title.addEventListener('input', save);
    content.addEventListener('input', save);
  }
} catch { /* The reconnect link still works when recovery storage is unavailable. */ }
