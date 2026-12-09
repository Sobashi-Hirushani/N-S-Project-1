import ThemeControl from './ThemeControl';
import PublicHeader from './PublicHeader';
import { sitePath } from './site-path';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Check, Copy, Eye, Pencil } from 'lucide-react';
import { brand } from './brand';
import Billing from './Billing';
import DocumentSections from './DocumentSections';
import DocumentGuide from './DocumentGuide';
import ClientReport from './ClientReport';
import { DocumentHistory, SaveTemplate, TemplateClient, TemplateLibrary } from './DocumentLibraryTools';
import type { Template } from './DocumentLibraryTools';
import { api, ApiError, setAuthToken } from './api';
import { AccountTools, MailQueueStatus, MemoryProfiles, PrivacySettings, TeamTools, WorkspaceBrand } from './WorkspaceTools';
import { Button, Dialog, Input, Select, State } from './ui';
import { themes, useTheme } from './theme';
import WorkspaceSearch from './WorkspaceSearch';
import PasswordInput from './PasswordInput';
import WorkspaceWelcome from './WorkspaceWelcome';
import { WorkspaceShell } from './WorkspaceShell';
import { WorkspaceHelp, WorkspaceHome } from './WorkspaceHome';
import type { DocumentSummary } from './WorkspaceHome';

import { BarChart3, CheckSquare, FileText, FileType, GraduationCap, ShieldCheck } from 'lucide-react';

const kinds = {
  sop: 'Standard operating procedure',
  report: 'Client report',
  'work-instruction': 'Work instruction',
  'training-guide': 'Training guide',
  'qa-checklist': 'QA checklist',
  policy: 'Department policy',
} as const;

const kindIcons: Record<keyof typeof kinds, typeof FileText> = {
  sop: FileText,
  report: BarChart3,
  'work-instruction': FileType,
  'training-guide': GraduationCap,
  'qa-checklist': CheckSquare,
  policy: ShieldCheck,
};

const kindDescriptions: Record<keyof typeof kinds, string> = {
  sop: 'Step-by-step instructions for repeatable work.',
  report: 'Monthly client metrics, changes, and PDF export.',
  'work-instruction': 'Focused how-to steps for a single task.',
  'training-guide': 'Onboarding and practice exercises for staff.',
  'qa-checklist': 'Checks to verify before work goes out.',
  policy: 'Team standards, rules, and sign-off rules.',
};

const workspacePages = {
  overview: 'Overview', create: 'Create Document', documents: 'All Documents', templates: 'Templates',
  memory: 'Business Memory', profiles: 'Client profiles', team: 'Team Members', settings: 'Settings',
  billing: 'Billing & Usage', help: 'Help & Support',
} as const;
type WorkspacePage = keyof typeof workspacePages;

function documentRoute(id: string) {
  return '#documents/' + id;
}

function passwordSize(password: string) {
  return new TextEncoder().encode(password).length;
}

// A usability hint. The server's requirements remain length and byte size.
function passwordStrength(password: string) {
  if (password.length < 12 || passwordSize(password) > 256) return 1;
  const varieties = [/[a-z]/i, /[0-9]/, /[^a-z0-9\s]/i].filter(rule => rule.test(password)).length;
  const repeating = new Set(password.toLowerCase()).size < 5 || /^(?:password|qwerty|123456)/i.test(password);
  if (repeating) return 1;
  return password.length >= 16 && (varieties >= 2 || password.trim().split(/\s+/).length >= 3) ? 3 : 2;
}

function readWorkspacePage(): WorkspacePage {
  const page = location.hash.slice(1).split('/', 1)[0];
  return Object.hasOwn(workspacePages, page) ? page as WorkspacePage : 'overview';
}

type WorkspaceItem = { id: string; name: string; role: 'owner' | 'editor' | 'viewer' };
type Session = { email: string; emailVerified: boolean; workspaces: WorkspaceItem[] };
const documentStatusLabels = { draft: 'Draft', 'needs-review': 'Needs review', approved: 'Approved' };
type Draft = { id: string; title: string; kind: keyof typeof kinds; content: string; revision: number; status: keyof typeof documentStatusLabels; archived: boolean };
type DocumentFilters = { search: string; kind: string; status: string; sort: string; client: string };
type WorkspaceData = WorkspaceItem & {
  memory: string;
  memoryRevision: number;
  memorySavedAt: string | null;
  documents: Omit<Draft, 'content'>[];
  documentClients: { id: string; label: string }[];
  documentPage: DocumentFilters & { page: number; hasNext: boolean; total: number };
};

type LocalDraft = Pick<Draft, 'id' | 'title' | 'content' | 'revision'> & {
  workspaceId?: string;
  status?: Draft['status'];
  beforeOfflineReload?: Pick<Draft, 'title' | 'content' | 'status'>;
};
const draftKey = (email: string, workspaceId: string, documentId: string) =>
  'scribeops.offline.' + JSON.stringify([email, workspaceId, documentId]);

function readLocalDraft(key: string, id: string): LocalDraft | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    return value?.id === id && typeof value.title === 'string' && typeof value.content === 'string'
      && Number.isInteger(value.revision) ? value : null;
  } catch { return null; }
}

const offlineActiveKey = 'scribeops.offline-active:' + sitePath('/');

function clearOfflinePointer() {
  try { sessionStorage.removeItem(offlineActiveKey); }
  catch { /* Storage can be unavailable. */ }
}

function hasRecoveryConflict(copy: LocalDraft, saved: Draft) {
  if (copy.revision === saved.revision) return false;
  const before = copy.beforeOfflineReload;
  return !before || saved.revision !== copy.revision + 1 || saved.title !== before.title ||
    saved.content !== before.content || saved.status !== before.status;
}

function recoveryNotice(copy: LocalDraft, saved: Draft) {
  return !hasRecoveryConflict(copy, saved) ? 'Offline changes recovered. Review and save this draft.'
    : 'The saved document changed. Your recovered text is shown below. Choose whether to keep it or return to the saved version.';
}

function cacheLocalDraft(key: string, draft: LocalDraft | null) {
  try {
    if (draft) {
      sessionStorage.setItem(key, JSON.stringify(draft));
      sessionStorage.setItem(offlineActiveKey, key);
    } else {
      sessionStorage.removeItem(key);
      if (sessionStorage.getItem(offlineActiveKey) === key) clearOfflinePointer();
    }
  } catch { /* In-memory editing still works if browser storage is unavailable. */ }
}

async function loadSessionData() {
  const session = await api<Session>('/workspaces');
  const requested = new URLSearchParams(location.search).get('open');
  const id = session.workspaces.find(item => item.id === requested)?.id ?? session.workspaces[0]?.id;
  const workspace = id ? await api<WorkspaceData>('/workspaces/' + id) : null;
  return { session, workspace };
}

const sampleSopText = [
  '1. Goal and scope',
  'Give every new client a clear, repeatable kickoff within two business days.',
  '',
  '2. Before you start',
  '- Confirm the signed client agreement and main point of contact.',
  '- Save the client profile and brand color in Business Memory.',
  '',
  '3. Step-by-step kickoff tasks',
  '1) Create the client folder and shared calendar milestone.',
  '2) Send the welcome checklist and collect tool access links.',
  '3) Run the 30-minute kickoff call and log owners for the first week.',
  '',
  '4. Checks before approval',
  '- Verify dates, owner names, and access links are accurate before approving.',
].join('\n');

function FormattedDocumentPreview({ content }: { content: string }) {
  if (!content.trim()) {
    return <p className="muted">No document text yet. Switch to Edit text or use the guide to draft your first version.</p>;
  }
  const blocks = content.split(/\n{2,}/);
  return <>
    {blocks.map((block, index) => {
      const lines = block.split('\n').map(line => line.trimEnd()).filter(Boolean);
      if (lines.length === 0) return null;
      if (lines.length === 1) {
        const line = lines[0];
        if (line.startsWith('## ')) return <h4 key={index}>{line.slice(3)}</h4>;
        if (line.startsWith('# ')) return <h3 key={index}>{line.slice(2)}</h3>;
        if (/^\d+\.\s+\S/.test(line) && line.length < 90) return <h3 key={index}>{line}</h3>;
      }
      if (lines.every(line => /^[-*•]\s+/.test(line))) {
        return <ul key={index}>{lines.map((line, i) => <li key={i}>{line.replace(/^[-*•]\s+/, '')}</li>)}</ul>;
      }
      if (lines.every(line => /^\d+[.)]\s+/.test(line))) {
        return <ol key={index}>{lines.map((line, i) => <li key={i}>{line.replace(/^\d+[.)]\s+/, '')}</li>)}</ol>;
      }
      const first = lines[0];
      const hasHeading = first.startsWith('# ') || first.startsWith('## ') || (/^\d+\.\s+\S/.test(first) && first.length < 90);
      const rest = hasHeading ? lines.slice(1) : lines;
      return <div key={index} className="grid gap-1">
        {hasHeading && (first.startsWith('## ') ? <h4>{first.slice(3)}</h4> : <h3>{first.replace(/^#\s+/, '')}</h3>)}
        {rest.length > 0 && (rest.every(line => /^[-*•]\s+/.test(line))
          ? <ul>{rest.map((line, i) => <li key={i}>{line.replace(/^[-*•]\s+/, '')}</li>)}</ul>
          : rest.every(line => /^\d+[.)]\s+/.test(line))
            ? <ol>{rest.map((line, i) => <li key={i}>{line.replace(/^\d+[.)]\s+/, '')}</li>)}</ol>
            : rest.map((line, i) => <p key={i}>{line}</p>))}
      </div>;
    })}
  </>;
}

export default function Workspace() {
  const [page, setPage] = useState(readWorkspacePage);
  const [routeHash, setRouteHash] = useState(() => location.hash);
  const [selectedTemplate, setSelectedTemplate] = useState<Template | null>(null);
  const [kind, setKind] = useState<keyof typeof kinds>('sop');
  const [summary, setSummary] = useState<{ workspaceId: string; counts: DocumentSummary } | null>(null);
  const [summaryFailed, setSummaryFailed] = useState(false);
  const [summaryRetry, setSummaryRetry] = useState(0);
  const [recentlyArchived, setRecentlyArchived] = useState<{ workspaceId: string; id: string; revision: number }>();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const main = useRef<HTMLElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const routeChanged = useRef(false);
  const [session, setSession] = useState<Session | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceData | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [localNotice, setLocalNotice] = useState('');
  const [recoveryConflict, setRecoveryConflict] = useState(false);
  const [remoteDraft, setRemoteDraft] = useState<Draft | null>(null);
  const savingDraft = useRef(false);
  const syncChannel = useRef<BroadcastChannel | null>(null);
  const [syncing, setSyncing] = useState(false);
  const editedDocument = useRef<Draft | null>(null);
  const queuedDraft = useRef<{ key: string; workspaceId: string; draft: LocalDraft } | null>(null);
  const [memory, setMemory] = useState('');
  const [welcome, setWelcome] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);
  const [googleAuth, setGoogleAuth] = useState<{ available: boolean; callbackUrl?: string }>({ available: false });
  const [googleSetupNote, setGoogleSetupNote] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [signupWorkspace, setSignupWorkspace] = useState('');
  const [acceptTerms, setAcceptTerms] = useState(false);
  const termsCheckbox = useRef<HTMLInputElement>(null);
  const [signupPassword, setSignupPassword] = useState('');
  const [signupConfirmation, setSignupConfirmation] = useState('');
  const [signinEmail, setSigninEmail] = useState('');
  const [signinPassword, setSigninPassword] = useState('');
  const passwordTooLong = passwordSize(signupPassword) > 256;
  const passwordMismatch = signupConfirmation !== '' && signupConfirmation !== signupPassword;
  const strength = signupPassword ? passwordStrength(signupPassword) : 0;

  const [createAccount, setCreateAccount] = useState(() => new URLSearchParams(location.search).get('account') === 'signup');
  const [dirtyDraftId, setDirtyDraftId] = useState<string | null>(null);
  const [editorMode, setEditorMode] = useState<'edit' | 'preview'>('edit');
  const [copiedDocText, setCopiedDocText] = useState(false);
  const [pending, setPending] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const { theme, changeTheme, saved } = useTheme();

  const editorVisible = Boolean(draft && routeHash === documentRoute(draft.id));

  useEffect(() => {
    if (error) {
      errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [error]);

  useLayoutEffect(() => {
    document.title = `${workspacePages[page]} | ${brand.name}`;
    if (!routeChanged.current) return;
    routeChanged.current = false;
    main.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [page, routeHash]);

  const editorHeading = useRef<HTMLHeadingElement>(null);
  const activeDraft = useRef(draft);
  useLayoutEffect(() => { activeDraft.current = draft; }, [draft]);
  const draftId = draft?.id;
  useLayoutEffect(() => {
    if (editorVisible) editorHeading.current?.focus();
  }, [editorVisible, draftId]);

  async function run(action: () => Promise<void>) {
    setPending(true);
    setError('');
    setMessage('');
    try {
      await action();
    } catch (problem) {
      if (problem instanceof ApiError && problem.status === 401) {
        setAuthToken(null);
        clearOfflinePointer();
        setSession(null);
        setWorkspace(null);
        setDraft(null);
        setMemory('');
      }
      setError(problem instanceof ApiError ? problem.message : 'The workspace service is unavailable. Try again.');
    } finally {
      setPending(false);
    }
  }

  async function loadWorkspace(id: string, filters?: DocumentFilters & { page?: number }, page = filters?.page ?? 1) {
    const query = filters ? '?' + new URLSearchParams({
      search: filters.search, kind: filters.kind, status: filters.status, sort: filters.sort, client: filters.client, page: String(page),
    }) : '';
    const next = await api<WorkspaceData>('/workspaces/' + id + query);
    setWorkspace(next);
  }

  const refreshDocumentList = useEffectEvent(() => {
    if (page !== 'documents' && workspace && !draft) void run(() => loadWorkspace(workspace.id, workspace.documentPage));
  });

  useEffect(() => {
    function navigate() {
      routeChanged.current = true;
      setConfirmDelete(false);
      const nextPage = readWorkspacePage();
      setPage(nextPage);
      setRouteHash(location.hash);
      if (nextPage === 'documents') refreshDocumentList();
    }
    window.addEventListener('hashchange', navigate);
    return () => window.removeEventListener('hashchange', navigate);
  }, []);

  useEffect(() => {
    let active = true;
    void loadSessionData().then(async ({ session, workspace }) => {
      const id = /^#documents\/([a-f0-9-]{36})$/i.exec(location.hash)?.[1];
      const copy = workspace && workspace.role !== 'viewer' && id
        ? readLocalDraft(draftKey(session.email, workspace.id, id), id) : null;
      const saved = workspace && copy
        ? await api<Draft>('/workspaces/' + workspace.id + '/documents/' + copy.id).catch(() => null) : null;
      if (!active) return;
      setSession(session);
      setWorkspace(workspace);
      setMemory(workspace?.memory ?? '');
      if (saved && copy && !saved.archived && saved.status !== 'approved') {
        const recovered = { ...saved, title: copy.title, content: copy.content };
        editedDocument.current = recovered;
        setDraft(recovered);
        setDirtyDraftId(recovered.id);
        setRecoveryConflict(hasRecoveryConflict(copy, saved));
        setLocalNotice(recoveryNotice(copy, saved));
      }
    }).catch((problem: unknown) => {
      if (active && problem instanceof ApiError && problem.status === 401) clearOfflinePointer();
      if (active && !(problem instanceof ApiError && problem.status === 401)) {
        setError('The workspace service is unavailable. Reload to retry.');
      }
    }).finally(() => { if (active) setPending(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    void api<{ available: boolean; callbackUrl?: string }>('/auth/google').then(result => {
      if (active) setGoogleAuth(result);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  const finishGoogleAuth = useEffectEvent(async (payload: { ok?: boolean; handoff?: string; created?: boolean; error?: string }) => {
    setGoogleBusy(false);
    if (!payload.ok || !payload.handoff) {
      setError(payload.error || 'Google sign-in could not be completed. Try again.');
      return;
    }
    await run(async () => {
      const res = await api<{ ok?: boolean; token?: string }>('/auth/google/complete', 'POST', { handoff: payload.handoff });
      if (res?.token) setAuthToken(res.token);
      const next = await loadSessionData();
      setSession(next.session);
      setWorkspace(next.workspace);
      setMemory(next.workspace?.memory ?? '');
      setSignupPassword('');
      setSignupConfirmation('');
      setGoogleSetupNote(false);
      setWelcome(Boolean(payload.created && next.workspace));
      setMessage(payload.created ? 'Workspace created with Google.' : 'Signed in with Google.');
    });
  });

  useEffect(() => {
    function handleGoogleMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin && !event.origin.endsWith('.run.app')) return;
      const data = event.data as { type?: string; ok?: boolean; handoff?: string; created?: boolean; error?: string } | null;
      if (!data || data.type !== 'SCRIBEOPS_GOOGLE_AUTH') return;
      void finishGoogleAuth(data);
    }
    window.addEventListener('message', handleGoogleMessage);
    return () => window.removeEventListener('message', handleGoogleMessage);
  }, []);

  async function startGoogleAuth() {
    setError('');
    setMessage('');
    if (createAccount && !acceptTerms) {
      termsCheckbox.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      termsCheckbox.current?.focus();
      setError('Tick "I agree to the Terms and Privacy Policy" below before creating a workspace with Google.');
      return;
    }
    if (!googleAuth.available) {
      setGoogleSetupNote(current => !current);
      return;
    }
    setGoogleBusy(true);
    try {
      const params = new URLSearchParams({ mode: createAccount ? 'signup' : 'signin' });
      if (createAccount) {
        params.set('acceptTerms', '1');
        if (signupWorkspace.trim()) params.set('workspace', signupWorkspace.trim());
      }
      const { url } = await api<{ url: string }>('/auth/google/url?' + params.toString());
      const popup = window.open(url, 'scribeops_google_auth', 'width=520,height=680');
      if (!popup) {
        setGoogleBusy(false);
        setError('Allow pop-ups in your browser to continue with Google.');
      }
    } catch (problem) {
      setGoogleBusy(false);
      setError(problem instanceof ApiError ? problem.message : 'Google sign-in could not be started.');
    }
  }

  function authenticate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    if (!createAccount) {
      if (!fields.email && signinEmail) fields.email = signinEmail;
      if (!fields.password && signinPassword) fields.password = signinPassword;
    }
    if (createAccount && typeof fields.password === 'string' && passwordSize(fields.password) > 256) {
      setError('This password is too long for the characters used. Shorten it and try again.');
      event.currentTarget.querySelector<HTMLInputElement>('input[name="password"]')?.focus();
      return;
    }
    if (createAccount && fields.password !== fields.passwordConfirmation) {
      setError('The passwords do not match. Enter the same password in both fields.');
      event.currentTarget.querySelector<HTMLInputElement>('input[name="passwordConfirmation"]')?.focus();
      return;
    }
    void run(async () => {
      const res = await api<{ email: string; token?: string }>('/auth/' + (createAccount ? 'register' : 'login'), 'POST', fields);
      if (res?.token) setAuthToken(res.token);
      const next = await loadSessionData();
      setSession(next.session);
      setSignupPassword('');
      setSignupConfirmation('');
      setWorkspace(next.workspace);
      setMemory(next.workspace?.memory ?? '');
      setWelcome(createAccount && Boolean(next.workspace));
      setMessage('Signed in.');
      if (createAccount) {
        const delivery = await api<{ available: boolean }>('/auth/email-verification').catch(() => null);
        if (delivery?.available) {
          try {
            await api('/auth/email-verification', 'POST');
            setVerificationSent(true);
          } catch {
            setMessage('Account created. You can request a verification email in Settings.');
          }
        }
      }
    });
  }

  const path = workspace ? '/workspaces/' + workspace.id : '';
  const [mountedAt] = useState(Date.now);
  const [writeAccess, setWriteAccess] = useState<{ id: string; editable: boolean; expiry: number | null }>();
  const readOnly = Boolean(workspace && writeAccess?.id === workspace.id && !writeAccess.editable);
  const trialDays = writeAccess?.id === workspace?.id && writeAccess?.expiry
    ? Math.max(0, Math.ceil((writeAccess.expiry - mountedAt) / 86400000)) : null;
  const canEdit = !readOnly && (workspace?.role === 'owner' || workspace?.role === 'editor');

  const workspaceId = workspace?.id;
  useEffect(() => {
    if (!writeAccess?.editable || !writeAccess.expiry || writeAccess.id !== workspaceId) return;
    const timer = window.setTimeout(() => {
      setWriteAccess(current => current === writeAccess ? { ...writeAccess, editable: false } : current);
    }, Math.max(0, writeAccess.expiry - Date.now()));
    return () => window.clearTimeout(timer);
  }, [workspaceId, writeAccess]);
  useEffect(() => {
    if (!workspaceId) return;
    let active = true;
    void api<{ editable: boolean; trialEnds?: number | null; subscription?: object | null }>('/workspaces/' + workspaceId + '/billing').then(result => {
      if (active) setWriteAccess({ id: workspaceId, editable: result.editable, expiry: result.subscription ? null : result.trialEnds ?? null });
    }).catch(() => {});
    return () => { active = false; };
  }, [workspaceId, page]);

  useEffect(() => {
    if (page !== 'overview' || !workspaceId) return;
    let active = true;
    void api<DocumentSummary>('/workspaces/' + workspaceId + '/summary').then((result) => {
      if (active) {
        setSummary({ workspaceId, counts: result });
        setSummaryFailed(false);
      }
    }).catch(() => { if (active) setSummaryFailed(true); });
    return () => { active = false; };
  }, [workspaceId, page, summaryRetry]);

  function keepOfflineCopy(next: Draft, queue = true) {
    if (!workspace || !session || !canEdit || next.archived || next.status === 'approved') return;
    const key = draftKey(session.email, workspace.id, next.id);
    const copy = { id: next.id, title: next.title, content: next.content, revision: next.revision, workspaceId: workspace.id, status: next.status };
    cacheLocalDraft(key, copy);
    if (queue) queuedDraft.current = { key, workspaceId: workspace.id, draft: copy };
  }

  const saveOnDisconnect = useEffectEvent(() => {
    const edited = editedDocument.current;
    if (!editorVisible || !draft || recoveryConflict || remoteDraft) return;
    if (edited?.id === draft.id && edited.revision === draft.revision) keepOfflineCopy(edited);
    else keepOfflineCopy(draft, false);
  });

  function applyRemoteDraft(saved: Draft) {
    const current = activeDraft.current;
    if (!current || current.id !== saved.id || current.revision >= saved.revision) return;
    const edited = editedDocument.current;
    if (edited?.id === current.id) {
      keepOfflineCopy(edited, false);
      setRemoteDraft(previous => previous?.revision === saved.revision ? previous : saved);
      return;
    }
    setDraft(saved);
    setLocalNotice('Updated to the latest saved version.');
  }

  const checkForNewVersion = useEffectEvent(async () => {
    if (!draft || !editorVisible || !navigator.onLine || pending || syncing || savingDraft.current || recoveryConflict) return;
    const saved = await api<Draft>(path + '/documents/' + draft.id).catch(() => null);
    if (saved && !savingDraft.current) applyRemoteDraft(saved);
  });

  useEffect(() => {
    if (!editorVisible) return;
    const refresh = () => { void checkForNewVersion(); };
    const timer = window.setInterval(refresh, 3000);
    const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('scribeops-document:' + workspaceId + ':' + draftId) : null;
    syncChannel.current = channel;
    channel?.addEventListener('message', refresh);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
      channel?.close();
      syncChannel.current = null;
    };
  }, [editorVisible, draftId, workspaceId]);

  const syncOfflineDraft = useEffectEvent(async () => {
    const queued = queuedDraft.current;
    if (!queued || !workspace || !session || !canEdit || pending || syncing || recoveryConflict || remoteDraft
      || !draft || draft.id !== queued.draft.id || draft.revision !== queued.draft.revision
      || workspace.id !== queued.workspaceId || queued.key !== draftKey(session.email, workspace.id, draft.id)) return;
    setSyncing(true);
    try {
      const { title, content, revision } = queued.draft;
      const next = await api<Draft>(path + '/documents/' + draft.id, 'PUT', { title, content, revision, status: draft.status });
      if (queuedDraft.current !== queued) return;
      queuedDraft.current = null;
      editedDocument.current = null;
      cacheLocalDraft(queued.key, null);
      setDraft(current => current?.id === next.id && current.revision === queued.draft.revision ? next : current);
      setLocalNotice('Offline changes saved.');
      syncChannel.current?.postMessage('saved');
    } catch (problem) {
      setLocalNotice(problem instanceof ApiError && problem.status === 409
        ? 'The saved document changed while you were offline. Close and reopen it to review your recovered changes.'
        : 'Offline changes are still in this tab. Review them and try saving again.');
    } finally {
      setSyncing(false);
    }
  });

  useEffect(() => {
    function disconnected() { setOnline(false); saveOnDisconnect(); }
    function connected() { setOnline(true); void syncOfflineDraft(); }
    window.addEventListener('offline', disconnected);
    window.addEventListener('online', connected);
    return () => {
      window.removeEventListener('offline', disconnected);
      window.removeEventListener('online', connected);
    };
  }, []);

  function editDocument(next: Draft) {
    editedDocument.current = next;
    setDirtyDraftId(next.id);
    setDraft(next);
    if (!navigator.onLine && !recoveryConflict) keepOfflineCopy(next);
  }

  function applyGeneratedText(id: string, content: string) {
    const current = activeDraft.current;
    if (current?.id === id) editDocument({ ...current, content });
  }

  function openDocument(id: string) {
    if (draft) {
      if (draft.id !== id) setMessage('Close the open document before opening another one.');
      location.hash = documentRoute(draft.id);
      return;
    }
    void run(async () => {
      const next = await api<Draft>(path + '/documents/' + id);
      const copy = workspace && session && canEdit && !next.archived && next.status !== 'approved'
        ? readLocalDraft(draftKey(session.email, workspace.id, id), id) : null;
      const recovered = copy ? { ...next, title: copy.title, content: copy.content } : null;
      editedDocument.current = recovered;
      setDirtyDraftId(recovered ? next.id : null);
      setEditorMode('edit');
      setCopiedDocText(false);
      setRemoteDraft(null);
      setRecoveryConflict(Boolean(copy && hasRecoveryConflict(copy, next)));
      setLocalNotice(copy ? recoveryNotice(copy, next) : '');
      setDraft(recovered ?? next);
      location.hash = documentRoute(next.id);
    });
  }

  function closeDocument() {
    if (!remoteDraft && !recoveryConflict) clearOfflinePointer();
    setRemoteDraft(null);
    setDraft(null);
    setDirtyDraftId(null);
    setEditorMode('edit');
    setCopiedDocText(false);
    setRecoveryConflict(false);
    setLocalNotice('');
    editedDocument.current = null;
    location.replace('#documents');
  }

  function createSampleSop() {
    if (!workspace) return;
    void run(async () => {
      const created = await api<Draft>(path + '/documents', 'POST', {
        kind: 'sop',
        title: 'New client kickoff checklist (Sample)',
      });
      const updated = await api<Draft>(path + '/documents/' + created.id, 'PUT', {
        title: created.title,
        content: sampleSopText,
        revision: created.revision,
        status: 'draft',
      });
      await loadWorkspace(workspace.id, workspace.documentPage);
      setSummary(null);
      setSummaryRetry(count => count + 1);
      setDraft(updated);
      setDirtyDraftId(null);
      setEditorMode('edit');
      setMessage('Sample SOP added. Edit any step or switch to Preview look.');
      location.hash = documentRoute(updated.id);
    });
  }

  function appendFormatSnippet(snippet: string) {
    if (!draft) return;
    const prefix = draft.content.trimEnd();
    const nextContent = prefix ? prefix + '\n\n' + snippet : snippet;
    if (nextContent.length > 16000) return;
    editDocument({ ...draft, content: nextContent });
  }

  async function copyDraftText() {
    if (!draft) return;
    try {
      await navigator.clipboard?.writeText(draft.content);
      setCopiedDocText(true);
      setMessage('Document text copied.');
      window.setTimeout(() => setCopiedDocText(false), 2000);
    } catch {
      setError('Copy is unavailable in this browser.');
    }
  }

  const themeControl = <Select label="Theme" value={theme} onChange={(event) => changeTheme(event.target.value)}>
    {themes.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
  </Select>;
  const conflict = recoveryConflict || Boolean(remoteDraft);
  const title = workspace ? (page === 'overview' ? workspace.name : editorVisible && draft ? draft.title : workspacePages[page])
    : session ? 'Your workspace' : createAccount ? 'Create a workspace' : 'Sign in';
  const headerActions = <>
    <a className="button button--quiet" href={sitePath('/?site=product')}>Home</a>
    {session && <Button onClick={() => void run(async () => {
      await api('/auth/logout', 'POST');
      setAuthToken(null);
      clearOfflinePointer();
      if (queuedDraft.current) cacheLocalDraft(queuedDraft.current.key, null);
      queuedDraft.current = null;
      setLocalNotice('');
      setSession(null); setWorkspace(null); setDraft(null); setMemory(''); setSummary(null); setSelectedTemplate(null);
      setWelcome(false);
      setVerificationSent(false);
      setRecentlyArchived(undefined);
      setCreateAccount(false);
      history.replaceState(null, '', sitePath('/?workspace=1'));
      setMessage('Signed out.');
    })} disabled={pending || syncing}>Sign out</Button>}
  </>;
  const content = <>
    <div className="page-heading"><div><h1 ref={editorVisible ? editorHeading : undefined} tabIndex={editorVisible ? -1 : undefined}>{title}</h1></div></div>
    <p role="status" aria-label="Workspace status" className="muted">{pending ? 'Working…' : message}</p>
    {recentlyArchived && workspace?.id === recentlyArchived.workspaceId && !readOnly && <Button disabled={pending} onClick={() => void run(async () => {
      await api(path + '/documents/' + recentlyArchived.id + '/archive', 'PUT', { revision: recentlyArchived.revision, archived: false });
      setRecentlyArchived(undefined);
      setMessage('Document restored.');
      await loadWorkspace(workspace.id, workspace.documentPage);
    })}>Undo removal</Button>}
    <div ref={errorRef}>
      {error && !confirmDelete && <p role="alert" className="tag tag--warning">{error}</p>}
    </div>
    {!session && <form className="panel settings-panel auth-form" onSubmit={authenticate}>
      {error && <p role="alert" className="tag tag--warning mb-3">{error}</p>}
      <div className="auth-signed-in-badge" aria-label="Sign-in status">
        <span className="auth-signed-in-dot" aria-hidden="true" />
        <span>You are signed out. Choose your sign-in or workspace option below.</span>
      </div>
      {!createAccount && (
        <div className="mb-2 p-3 rounded-xl bg-[var(--soft)] border border-[var(--line)] text-xs flex flex-col gap-2">
          <div className="flex justify-between items-center">
            <strong className="text-[var(--ink)] font-bold">Demo Test Account</strong>
            <button
              type="button"
              className="text-xs font-semibold text-[var(--accent-ink)] hover:underline cursor-pointer bg-transparent border-0 p-0"
              onClick={() => {
                setSigninEmail('admin@scribeops.test');
                setSigninPassword('SecurePassword123!');
                setMessage('Test credentials filled. Click "Sign in" below.');
              }}
            >
              Fill into form
            </button>
          </div>
          <div className="grid gap-1 font-mono text-[var(--ink)]">
            <div>Email: <strong className="select-all">admin@scribeops.test</strong></div>
            <div>Password: <strong className="select-all">SecurePassword123!</strong></div>
          </div>
        </div>
      )}
      <div role="tablist" aria-label="Account mode" className="segmented-control">
        <button type="button" role="tab" className="segmented-tab" aria-selected={!createAccount} disabled={pending || googleBusy} onClick={() => {
          setCreateAccount(false); setSignupPassword(''); setSignupConfirmation(''); setError(''); setGoogleSetupNote(false);
        }}>Sign in</button>
        <button type="button" role="tab" className="segmented-tab" aria-selected={createAccount} disabled={pending || googleBusy} onClick={() => {
          setCreateAccount(true); setSignupPassword(''); setSignupConfirmation(''); setError(''); setGoogleSetupNote(false);
        }}>Create a workspace</button>
      </div>
      <p className="auth-support">
        {createAccount
          ? 'Start a free 14-day workspace trial. No payment card is needed and nothing is charged automatically.'
          : 'Continue with your Google account or sign in with your email and password.'}
      </p>
      <button type="button" className="button button--google" disabled={pending || googleBusy} onClick={() => void startGoogleAuth()}>
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.83z" />
          <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.96H1.27v3.1A12 12 0 0 0 12 24z" />
          <path fill="#FBBC05" d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.8.14-1.57.38-2.29V6.61H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.39l4.01-3.1z" />
          <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.61l4.01 3.1C6.23 6.86 8.88 4.75 12 4.75z" />
        </svg>
        <span>{googleBusy ? 'Waiting for Google…' : createAccount ? 'Continue with Google to create workspace' : 'Continue with Google'}</span>
      </button>
      {googleSetupNote && !googleAuth.available && <div className="auth-setup-note" role="status">
        <strong>Google Sign-In is not configured on this server yet.</strong>
        <span>Set <code>GOOGLE_CLIENT_ID</code> and <code>GOOGLE_CLIENT_SECRET</code> in your server environment, and authorize this callback URL in Google Cloud Console:</span>
        {googleAuth.callbackUrl && <code>{googleAuth.callbackUrl}</code>}
      </div>}
      <div className="auth-divider" aria-hidden="true"><span>{createAccount ? 'or create with email' : 'or sign in with email'}</span></div>
      {createAccount && <>
        <Input label="Your name" name="displayName" placeholder="e.g. Alex Rivera" required maxLength={120} autoComplete="name" />
        <Input label="Workspace name" name="workspace" placeholder="e.g. Northstar Studio" hint="Your company or team name shown in the sidebar." required maxLength={120} autoComplete="organization"
          value={signupWorkspace} onChange={event => setSignupWorkspace(event.target.value)} />
      </>}
      <Input label={createAccount ? "Work email" : "Email"} name="email" type="email" placeholder="e.g. alex@example.com" autoComplete="username" required maxLength={254}
        value={createAccount ? undefined : signinEmail} onChange={createAccount ? undefined : event => setSigninEmail(event.target.value)} />
      {createAccount ? <>
        <PasswordInput key="signup" label="Password" name="password" placeholder="Create a password" minLength={12} maxLength={256}
          aria-describedby="signup-password-rules signup-password-strength" aria-invalid={passwordTooLong || undefined}
          value={signupPassword} onChange={event => setSignupPassword(event.target.value)} autoComplete="new-password" required />
        <div className="auth-password-help">
          <p id="signup-password-rules" className="auth-support">Use at least 12 characters. A longer phrase with unrelated words is easier to remember.</p>
          <p id="signup-password-strength" role="status" className="auth-support">
            {strength > 0 && <>Strength estimate: {['', 'Weak', 'Fair', 'Strong'][strength]}. </>}
            {passwordTooLong ? 'Shorten the password for the characters used.' : signupPassword && (signupPassword.length < 12
              ? 'Minimum length not met.' : 'Minimum length met.')}
          </p>
          {strength > 0 && <meter aria-label="Password strength estimate" min={0} max={3} value={strength} />}
        </div>
        <PasswordInput label="Confirm password" name="passwordConfirmation" placeholder="Repeat password to confirm"
          hint="Enter the same password a second time to make sure both match." autoComplete="new-password"
          required minLength={12} maxLength={256} value={signupConfirmation}
          onChange={event => setSignupConfirmation(event.target.value)}
          aria-invalid={passwordMismatch || undefined} aria-describedby="signup-password-match" />
        <p id="signup-password-match" role="status" className="auth-support">
          {signupConfirmation && (passwordMismatch ? 'Passwords do not match.' : 'Passwords match.')}
        </p>
        <div className="auth-consent">
          <label><input ref={termsCheckbox} type="checkbox" name="acceptTerms" required checked={acceptTerms} onChange={event => setAcceptTerms(event.target.checked)} /> I agree to the Terms and Privacy Policy.</label>
          <div className="flex flex-wrap gap-x-3"><a className="text-link" href={sitePath('/policies#terms')}>Read the Terms</a><a className="text-link" href={sitePath('/policies#privacy')}>Read the Privacy Policy</a></div>
        </div>
      </> : <>
        <PasswordInput key="signin" label="Password" name="password" placeholder="Enter your password" autoComplete="current-password" required
          value={signinPassword} onChange={event => setSigninPassword(event.target.value)} />
        <a className="text-link auth-recovery" href={sitePath('/forgot-password')}>Forgot password?</a>
      </>}
      {!createAccount && new URLSearchParams(location.search).has('google-sign-in') && <p role="alert">Google sign-in was unsuccessful. Use a verified Gmail account already registered with ScribeOps, or sign in with your password.</p>}
      <Button type="submit" tone="primary" disabled={pending || googleBusy}>{createAccount ? 'Create workspace' : 'Sign in'}</Button>
      <Button tone="quiet" onClick={() => {
        setCreateAccount(!createAccount);
        setSignupPassword('');
        setSignupConfirmation('');
        setError('');
        setGoogleSetupNote(false);
      }} disabled={pending || googleBusy}>{createAccount ? 'Use an existing account' : 'Create a workspace'}</Button>
    </form>}
    {session && (page === 'settings' || !workspace) && !session.emailVerified && <form className="panel settings-panel" onSubmit={(event) => {
      event.preventDefault();
      const token = String(new FormData(event.currentTarget).get('token') ?? '').trim();
      void run(async () => {
        await api('/auth/email-verification/confirm', 'POST', { token });
        setSession({ ...session, emailVerified: true });
        setMessage('Email verified.');
      });
    }}>
      <h2>Verify your email</h2>
      <p>Verify {session.email} to use AI drafting.</p>
      <Button disabled={pending} onClick={() => void run(async () => {
        await api('/auth/email-verification', 'POST');
        setMessage('Verification email requested.');
      })}>Send verification code</Button>
      <Input label="Verification code" name="token" autoComplete="one-time-code" required maxLength={64} />
      <Button type="submit" disabled={pending}>Verify email</Button>
    </form>}
    {session && (page === 'settings' || !workspace) && <AccountTools onDeleted={() => {
      clearOfflinePointer();
      setSession(null); setWorkspace(null); setDraft(null); setMemory(''); setMessage('Account deleted.');
    }} />}
    {session && verificationSent && !session.emailVerified && <section className="panel settings-panel">
      <h2>Check your email</h2><p>Open the verification link when it arrives at {session.email}.</p>
    </section>}
    {workspace && <div key={page + ':' + (editorVisible && draft ? draft.id : 'no-draft')} className="m3-page-transition">
      {page === 'overview' && !readOnly && trialDays !== null && <div className="trial-banner" role="status">
        <strong>Trial: {trialDays} {trialDays === 1 ? 'day' : 'days'} left</strong><a className="text-link" href="#billing">See trial details</a>
      </div>}
      {welcome && page === 'overview' && !readOnly && <WorkspaceWelcome workspace={workspace.name} busy={pending}
        onClose={() => setWelcome(false)} onSave={details => void run(async () => {
          const next = await api<Pick<WorkspaceData, 'memory' | 'memoryRevision' | 'memorySavedAt'>>(path + '/memory', 'PUT', {
            memory: [workspace.memory, details].filter(Boolean).join('\n\n'), revision: workspace.memoryRevision,
          });
          setWorkspace({ ...workspace, ...next });
          setMemory(next.memory);
          setWelcome(false);
          setMessage('Business Memory saved.');
        })} />}
      {readOnly && <p className="tag tag--warning">Your free trial has ended. Paid plans are opening soon. Your documents are safe.</p>}
      {session && session.workspaces.length > 1 && <Select label="Active workspace" value={workspace.id} disabled={pending}
        onChange={(event) => {
          const id = event.target.value;
          void run(async () => {
            const next = await api<WorkspaceData>('/workspaces/' + id);
            clearOfflinePointer();
            setSummary(null); setSummaryFailed(false); setSelectedTemplate(null);
            setWorkspace(next); setMemory(next.memory); setDraft(null);
          });
        }}>
        {session.workspaces.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </Select>}
      {page === 'overview' && (summaryFailed ? <State kind="error" title="Workspace totals could not be loaded">
        <Button onClick={() => setSummaryRetry((count) => count + 1)}>Retry</Button>
      </State> : summary && summary.workspaceId === workspaceId ? <WorkspaceHome summary={summary.counts} canEdit={canEdit} emailVerified={Boolean(session?.emailVerified)} pending={pending || Boolean(draft)} onOpen={openDocument}
        onCreate={kind => { setKind(kind); setSelectedTemplate(null); location.hash = 'create'; }}
        onCreateSample={canEdit && !draft ? createSampleSop : undefined} />
        : <State kind="loading" title="Loading workspace totals…" />)}
      {page === 'profiles' && <MemoryProfiles key={'clients-' + workspace.id} workspaceId={workspace.id}
        owner={workspace.role === 'owner' && !readOnly} clientsOnly />}
      {page === 'memory' && <MemoryProfiles key={'memory-' + workspace.id} workspaceId={workspace.id} owner={workspace.role === 'owner' && !readOnly} />}
      {page === 'team' && <TeamTools key={'team-' + workspace.id} workspaceId={workspace.id} owner={workspace.role === 'owner' && !readOnly} onJoined={async (id) => {
        const next = await api<Session>('/workspaces');
        const joined = await api<WorkspaceData>('/workspaces/' + id);
        clearOfflinePointer();
        setSession(next); setWorkspace(joined); setMemory(joined.memory); setDraft(null); setSummary(null); setSelectedTemplate(null);
        location.hash = 'workspace';
      }} />}
      {page === 'settings' && <>
        {workspace.role === 'owner' && <MailQueueStatus workspaceId={workspace.id} />}
        <PrivacySettings />
        <section className="panel settings-panel">
          <h2>Appearance</h2>
          <p>System follows your device’s appearance preference.</p>
          {themeControl}
          <p role="status">{saved === null ? '' : saved ? 'Theme preference saved.' : 'The theme is active for this visit.'}</p>
        </section>
        {workspace.role === 'owner' && !readOnly && <WorkspaceBrand key={'brand-' + workspace.id} workspaceId={workspace.id} />}
      </>}
      {page === 'billing' && <Billing key={workspace.id} workspaceId={workspace.id} owner={workspace.role === 'owner'} />}
      {page === 'help' && <WorkspaceHelp />}
      {page === 'templates' && <TemplateLibrary key={workspace.id} workspaceId={workspace.id} owner={workspace.role === 'owner'}
        canEdit={canEdit && !draft} onSelect={(item) => { setSelectedTemplate(item); location.hash = 'create'; }} />}

      {page === 'memory' && <form className="panel settings-panel" onSubmit={(event) => {
        event.preventDefault();
        void run(async () => {
          const next = await api<Pick<WorkspaceData, 'memory' | 'memoryRevision' | 'memorySavedAt'>>(path + '/memory', 'PUT', {
            memory, revision: workspace.memoryRevision,
          });
          setWorkspace({ ...workspace, ...next });
          setMessage('Business Memory saved.');
        });
      }}>
        <h2>Workspace guidance</h2>
        <p>Save guidance the whole team can choose to use when drafting.</p>
        <label className="field workspace-notes">Workspace notes
          <textarea rows={6} value={memory} maxLength={8000} readOnly={workspace.role !== 'owner' || readOnly} onChange={(event) => setMemory(event.target.value)} />
        </label>
        {workspace.memorySavedAt && <p>Last saved <time dateTime={workspace.memorySavedAt}>{new Date(workspace.memorySavedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</time></p>}
        {workspace.role === 'owner' && !readOnly && <Button type="submit" disabled={pending}>Save Business Memory</Button>}
      </form>}
      {page === 'create' && (canEdit ? draft ? <section className="panel settings-panel">
        <h2>A document is open</h2>
        <a className="text-link" href={documentRoute(draft.id)}>Return to {draft.title}</a>
      </section> : <form className="settings-panel creation-form" onSubmit={(event) => {
          event.preventDefault();
          const fields = Object.fromEntries(new FormData(event.currentTarget));
          void run(async () => {
            const next = await api<Draft>(path + '/documents', 'POST', {
              ...fields, templateId: selectedTemplate?.id,
            });
            await loadWorkspace(workspace.id, workspace.documentPage);
           
            setDraft(next);
            setDirtyDraftId(null);
            setSelectedTemplate(null);
            setMessage('Draft created.');
            location.hash = documentRoute(next.id);
          });
        }}>
          {selectedTemplate ? <div className="flex flex-wrap items-center gap-2">
            <p>Template: {selectedTemplate.title}</p>
            <Button onClick={() => setSelectedTemplate(null)}>Clear template</Button>
          </div> : <>
          <p className="muted">Choose the kind of document you want to build, or start from a <a className="text-link" href="#templates">saved or starter template</a>.</p>
          <fieldset>
            <legend>Document type</legend>
            <div className="document-type-big-grid">
              {(Object.entries(kinds) as [keyof typeof kinds, string][]).map(([key, label]) => {
                const Icon = kindIcons[key];
                const checked = kind === key;
                return <label key={key} className={checked ? 'document-card document-card--selected' : 'document-card'}>
                  <input type="radio" name="kind" value={key} checked={checked} aria-describedby={`kind-desc-${key}`} onChange={() => setKind(key)} />
                  <span className="document-card-icon" aria-hidden="true"><Icon size={22} /></span>
                  <div className="document-card-copy">
                    <strong>{label}</strong>
                    <span id={`kind-desc-${key}`}>{kindDescriptions[key]}</span>
                  </div>
                </label>;
              })}
            </div>
          </fieldset>
          </>}
          <Input key={selectedTemplate?.id ?? "new"} label="New document title" hint="Give this document a clear name your team can recognize later." name="title" defaultValue={selectedTemplate?.title ?? ""} required maxLength={160} />
          {selectedTemplate && <TemplateClient key={workspace.id + selectedTemplate.id} workspaceId={workspace.id} />}
          <Button type="submit" tone="primary" disabled={pending}>Create draft</Button>
        </form> : <State kind="empty" title="Document creation requires editor access">
          <a className="text-link" href="#documents">Browse documents</a>
        </State>)}
      {page === 'documents' && <>
      {!editorVisible && <section className="panel settings-panel document-library" aria-label="Workspace documents">
        {draft && <a className="text-link" href={documentRoute(draft.id)}>Return to {draft.title}</a>}
        <div className="onboarding-head">
          <div>
            <h2>Document library</h2>
            <p className="muted">{workspace.documentPage.total} {workspace.documentPage.total === 1 ? 'document' : 'documents'}</p>
          </div>
          {canEdit && <a className="button button--primary" href="#create">Create document</a>}
        </div>
        <form key={workspace.id + JSON.stringify(workspace.documentPage)} className="library-filters" onSubmit={(event) => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          void run(() => loadWorkspace(workspace.id, {
            search: String(fields.get('search') ?? ''),
            kind: String(fields.get('filterKind') ?? ''),
            status: String(fields.get('status') ?? ''),
            sort: String(fields.get('sort') ?? 'updated'),
            client: String(fields.get('client') ?? ''),
          }));
        }}>
          <div className="library-search-field">
            <Input label="Search document titles" name="search" type="search" placeholder="Search by document title" maxLength={160} defaultValue={workspace.documentPage.search} />
          </div>
          <Select label="Filter by document type" name="filterKind" defaultValue={workspace.documentPage.kind} onChange={(event) => {
            const form = event.currentTarget.form;
            if (!form) return;
            const fields = new FormData(form);
            void run(() => loadWorkspace(workspace.id, {
              search: String(fields.get('search') ?? ''),
              kind: String(fields.get('filterKind') ?? ''),
              status: String(fields.get('status') ?? ''),
              sort: String(fields.get('sort') ?? 'updated'),
              client: String(fields.get('client') ?? ''),
            }));
          }}>
            <option value="">All types</option>
            {Object.entries(kinds).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </Select>
          <Select label="Filter by document status" name="status" defaultValue={workspace.documentPage.status} onChange={(event) => {
            const form = event.currentTarget.form;
            if (!form) return;
            const fields = new FormData(form);
            void run(() => loadWorkspace(workspace.id, {
              search: String(fields.get('search') ?? ''),
              kind: String(fields.get('filterKind') ?? ''),
              status: String(fields.get('status') ?? ''),
              sort: String(fields.get('sort') ?? 'updated'),
              client: String(fields.get('client') ?? ''),
            }));
          }}>
            <option value="">All statuses</option>
            <option value="draft">Draft</option>
            <option value="needs-review">Needs review</option>
            <option value="approved">Approved</option>
            <option value="archived">Archived</option>
          </Select>
          <Select label="Filter by client" name="client" defaultValue={workspace.documentPage.client} onChange={(event) => {
            const form = event.currentTarget.form;
            if (!form) return;
            const fields = new FormData(form);
            void run(() => loadWorkspace(workspace.id, {
              search: String(fields.get('search') ?? ''),
              kind: String(fields.get('filterKind') ?? ''),
              status: String(fields.get('status') ?? ''),
              sort: String(fields.get('sort') ?? 'updated'),
              client: String(fields.get('client') ?? ''),
            }));
          }}>
            <option value="">All clients</option>
            {workspace.documentClients.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </Select>
          <Select label="Sort documents" name="sort" defaultValue={workspace.documentPage.sort} onChange={(event) => {
            const form = event.currentTarget.form;
            if (!form) return;
            const fields = new FormData(form);
            void run(() => loadWorkspace(workspace.id, {
              search: String(fields.get('search') ?? ''),
              kind: String(fields.get('filterKind') ?? ''),
              status: String(fields.get('status') ?? ''),
              sort: String(fields.get('sort') ?? 'updated'),
              client: String(fields.get('client') ?? ''),
            }));
          }}>
            <option value="updated">Recently updated</option>
            <option value="title">Title</option>
          </Select>
          <div className="flex flex-wrap gap-2"><Button type="submit">Apply filters</Button>
            <Button disabled={pending} onClick={() => void run(() => loadWorkspace(workspace.id))}>Clear filters</Button></div>
        </form>
        {workspace.documents.length === 0 ? <State kind="empty" title="No matching documents">
          <p className="muted">Try clearing a filter or create a new document above.</p>
        </State> :
          <ul>{workspace.documents.map((item) => <li key={item.id} className="library-item">
            <Button tone="quiet" disabled={pending} onClick={() => openDocument(item.id)}>{item.title} · {item.archived ? 'Archived' : documentStatusLabels[item.status]}</Button>
            <span className="library-item-meta">{kinds[item.kind]}</span>
          </li>)}</ul>}
        {(workspace.documentPage.page > 1 || workspace.documentPage.hasNext) &&
          <nav aria-label="Document pages" className="flex flex-wrap items-center gap-2">
            <Button disabled={pending || workspace.documentPage.page === 1} onClick={() =>
              void run(() => loadWorkspace(workspace.id, workspace.documentPage, workspace.documentPage.page - 1))}>Previous</Button>
            <span role="status">Page {workspace.documentPage.page}</span>
            <Button disabled={pending || !workspace.documentPage.hasNext} onClick={() =>
              void run(() => loadWorkspace(workspace.id, workspace.documentPage, workspace.documentPage.page + 1))}>Next</Button>
          </nav>}
      </section>}
      {draft && <div hidden={!editorVisible}>
      <div className={canEdit && !draft.archived && draft.status !== 'approved' ? 'editor-workspace-grid editor-workspace-grid--split' : 'editor-workspace-grid'}>
      <div className="editor-side-column">
        {draft && canEdit && !draft.archived && draft.status !== 'approved' && (draft.kind === 'report' ? <ClientReport key={'report-' + draft.id} workspaceId={workspace.id} documentId={draft.id}
          currentText={draft.content} disabled={pending || syncing || !online || conflict} onDraft={(content) => applyGeneratedText(draft.id, content)} />
          : <DocumentGuide key={'guide-' + draft.id} workspaceId={workspace.id} documentId={draft.id} kind={draft.kind}
            currentText={draft.content} disabled={pending || syncing || !online || conflict} onDraft={(content) => applyGeneratedText(draft.id, content)} />)}
        {draft?.kind === 'sop' && !pending && !syncing && !conflict && draft.status !== 'approved' && !draft.archived && canEdit &&
          <DocumentSections content={draft.content} onChange={content => editDocument({ ...draft, content })} />}
        {draft && <DocumentHistory key={'history-' + draft.id + ':' + draft.revision}
          path={path + '/documents/' + draft.id + '/revisions'} currentRevision={draft.revision}
          onRestore={canEdit && online && !syncing && !recoveryConflict && !draft.archived ? revision => void run(async () => {
            const restored = await api<Draft>(path + '/documents/' + draft.id + '/revisions/' + revision + '/restore', 'POST', { currentRevision: draft.revision });
            setDraft(restored);
            setDirtyDraftId(null);
            setMessage('Earlier revision restored as a draft.');
            await loadWorkspace(workspace.id, workspace.documentPage);
          }) : undefined} />}
      </div>
      <div className="editor-main-column">
      {!online && draft && <p className="tag tag--warning" role="status">{canEdit && !draft.archived && draft.status !== 'approved'
        ? 'You are offline. Changes to this document stay in this tab and will save when you reconnect.' : 'You are offline. Reconnect to use this document online.'}</p>}
      {online && draft && localNotice && <p className="status-banner" role="status">{localNotice}</p>}
      {draft && remoteDraft && <section className="panel settings-panel" aria-label="Document edit conflict">
        <h3>A newer version was saved</h3>
        <p role="status">Your edits are still in the editor. Compare the saved version before choosing which text to keep.</p>
        <Input label="Saved document title" value={remoteDraft.title} readOnly />
        <label className="field">Latest saved text<textarea value={remoteDraft.content} readOnly /></label>
        <div className="flex flex-wrap gap-2">
          <Button disabled={!canEdit || remoteDraft.archived || remoteDraft.status === 'approved'} onClick={() => {
            editDocument({ ...remoteDraft, title: draft.title, content: draft.content });
            setRemoteDraft(null);
            setLocalNotice('Your text is ready to review and save.');
          }}>Keep my edits</Button>
          <Button onClick={() => {
            if (session) cacheLocalDraft(draftKey(session.email, workspace.id, draft.id), null);
            if (queuedDraft.current?.draft.id === draft.id) queuedDraft.current = null;
            editedDocument.current = null;
            setDirtyDraftId(null);
            setDraft(remoteDraft);
            setRemoteDraft(null);
            setLocalNotice('Saved version restored in the editor.');
          }}>Use latest saved version</Button>
        </div>
      </section>}
      {draft && recoveryConflict && <div className="flex flex-wrap gap-2">
        <Button disabled={pending || syncing || !online} onClick={() => {
          setRecoveryConflict(false);
          setLocalNotice('Recovered text kept in the editor. Save it when you are ready.');
        }}>Keep recovered text</Button>
        <Button disabled={pending || syncing || !online} onClick={() => void run(async () => {
          const saved = await api<Draft>(path + '/documents/' + draft.id);
          if (session) cacheLocalDraft(draftKey(session.email, workspace.id, draft.id), null);
          if (queuedDraft.current?.draft.id === draft.id) queuedDraft.current = null;
          editedDocument.current = null;
          setDirtyDraftId(null);
          setDraft(saved);
          setRecoveryConflict(false);
          setLocalNotice('Saved version restored in the editor.');
        })}>Use saved version</Button>
      </div>}
      {draft && <form className="panel settings-panel" onSubmit={(event) => {
        event.preventDefault();
        const submitter = (event.nativeEvent as SubmitEvent).submitter;
        const value = submitter?.getAttribute('value');
        const status = value === 'approved' || value === 'needs-review' ? value : 'draft';
        if (!navigator.onLine || savingDraft.current || syncing || conflict) return;
        void run(async () => {
          savingDraft.current = true;
          try {
            const next = await api<Draft>(path + '/documents/' + draft.id, 'PUT', { ...draft, status });
            setDraft(next);
            setDirtyDraftId(null);
            syncChannel.current?.postMessage('saved');
          } catch (problem) {
            if (!(problem instanceof ApiError) || problem.status !== 409) throw problem;
            const latest = await api<Draft>(path + '/documents/' + draft.id);
            editedDocument.current = draft;
            applyRemoteDraft(latest);
            return;
          } finally { savingDraft.current = false; }
          if (session) cacheLocalDraft(draftKey(session.email, workspace.id, draft.id), null);
          if (queuedDraft.current?.draft.id === draft.id) queuedDraft.current = null;
          editedDocument.current = null;
          setLocalNotice('');
          setMessage(status === 'approved' ? 'Document approved.' : status === 'needs-review' ? 'Document sent for review.' : 'Draft saved.');
          await loadWorkspace(workspace.id, workspace.documentPage);
        });
      }}>
        <div className="editor-header-row">
          <h2>{kinds[draft.kind]} · {draft.archived ? 'Archived' : documentStatusLabels[draft.status]}</h2>
          <span className={dirtyDraftId === draft.id ? 'editor-save-state editor-save-state--dirty' : 'editor-save-state editor-save-state--saved'}>
            {draft.archived ? 'Archived · Read-only' : draft.status === 'approved' ? 'Approved · Ready for PDF'
              : dirtyDraftId === draft.id ? 'Unsaved edits in this tab' : 'All saved changes synced'}
          </span>
        </div>
        <Input label="Document title" value={draft.title} required readOnly={!canEdit || draft.archived || draft.status === 'approved' || pending || syncing || conflict} maxLength={160}
          onChange={(event) => editDocument({ ...draft, title: event.target.value })} />
        <div className="editor-mode-toolbar">
          <div role="tablist" aria-label="Editor view" className="segmented-control">
            <button type="button" role="tab" className="segmented-tab" aria-selected={editorMode === 'edit'}
              onClick={() => setEditorMode('edit')}>
              <Pencil size={15} aria-hidden="true" /> Edit text
            </button>
            <button type="button" role="tab" className="segmented-tab" aria-selected={editorMode === 'preview'}
              onClick={() => setEditorMode('preview')}>
              <Eye size={15} aria-hidden="true" /> Preview look
            </button>
          </div>
          <Button tone="neutral" onClick={() => void copyDraftText()} disabled={!draft.content}>
            {copiedDocText ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
            {copiedDocText ? 'Copied' : 'Copy text'}
          </Button>
        </div>
        {editorMode === 'edit' ? <>
          {canEdit && !draft.archived && draft.status !== 'approved' && !pending && !syncing && !conflict && <div className="editor-format-helpers" aria-label="Formatting helpers">
            <span>Quick insert</span>
            <Button tone="quiet" onClick={() => appendFormatSnippet('1. New section\nWrite a short summary here.')}>+ Section</Button>
            <Button tone="quiet" onClick={() => appendFormatSnippet('1) First step\n2) Next step')}>+ Steps</Button>
            <Button tone="quiet" onClick={() => appendFormatSnippet('- Key point\n- Check before sharing')}>+ Bullets</Button>
          </div>}
          <label className="field">Document text
            <textarea className="editor-textarea" value={draft.content} readOnly={!canEdit || draft.archived || draft.status === 'approved' || pending || syncing || conflict} maxLength={16000}
              onChange={(event) => editDocument({ ...draft, content: event.target.value })} />
            <span className="field-meta-row">
              <span>{draft.content.length.toLocaleString()} / 16,000 characters</span>
              <span>{draft.status === 'approved' ? 'Select Start a new draft to make changes.' : 'You can save a draft anytime to keep a revision.'}</span>
            </span>
          </label>
        </> : <div className="editor-preview-pane" role="region" aria-label="Formatted document preview">
          <FormattedDocumentPreview content={draft.content} />
        </div>}
        <div className="flex flex-wrap items-center gap-2">
          {canEdit && !draft.archived && draft.status === 'approved' && <Button type="submit" disabled={pending || syncing || !online}>Start a new draft</Button>}
          {canEdit && !draft.archived && draft.status !== 'approved' && <>
            <Button type="submit" disabled={pending || syncing || !online || conflict}>Save draft</Button>
            <Button type="submit" value="needs-review" disabled={pending || syncing || conflict || !online || !draft.content.trim()}>Send for review</Button>
          </>}
          {workspace.role === 'owner' && canEdit && !draft.archived && draft.status !== 'approved' && <Button type="submit" value="approved" tone="primary" disabled={pending || syncing || conflict || !online || !draft.content.trim()}>
            Approve document
          </Button>}
          {draft.status === 'approved' && <a className="button button--neutral" href={sitePath(`/api${path}/documents/${draft.id}/pdf`)}>Download approved PDF</a>}
          {(canEdit || workspace.role === 'owner') && <details className="more-actions-menu">
            <summary className="button button--neutral">More actions</summary>
            <div className="more-actions-list">
              {editorVisible && canEdit && !draft.archived && <SaveTemplate key={draft.id} title={draft.title} content={draft.content} pending={pending} onSave={async (title, content) => {
                await api(path + '/templates', 'POST', { documentId: draft.id, title, content });
                setMessage('Template saved.');
              }} />}
              {canEdit && <Button disabled={pending} onClick={() => void run(async () => {
                await api<Draft>(path + '/documents/' + draft.id + '/duplicate', 'POST');
                await loadWorkspace(workspace.id, workspace.documentPage);
                setMessage('Saved text copied to a new draft.');
              })}>Duplicate saved document</Button>}
              {workspace.role === 'owner' && !readOnly && <Button disabled={pending || syncing || !online || conflict} onClick={() => void run(async () => {
                const next = await api<Draft>(path + '/documents/' + draft.id + '/archive', 'PUT', {
                  revision: draft.revision, archived: !draft.archived,
                });
                setDraft(next);
                setDirtyDraftId(null);
                await loadWorkspace(workspace.id, workspace.documentPage);
                setMessage(next.archived ? 'Document archived.' : 'Document restored.');
              })}>{draft.archived ? 'Restore document' : 'Archive saved document'}</Button>}
              {workspace.role === 'owner' && <Button disabled={pending || syncing || !online || conflict} onClick={() => { setError(''); setConfirmDelete(true); }}>Delete document</Button>}
            </div>
          </details>}
          <Button onClick={closeDocument} disabled={pending || syncing}>Close document</Button>
        </div>
      </form>}
      </div>
      </div>
      {confirmDelete && draft && <Dialog title="Delete document?" fallbackFocus={main} onClose={() => setConfirmDelete(false)}>
        <p>{readOnly || draft.archived ? draft.title + ' will be permanently deleted.' : draft.title + ' will move to Archived. You can undo this or restore it from the document list.'}</p>
        {error && <p role="alert">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setConfirmDelete(false)}>Cancel</Button>
          <Button disabled={pending} onClick={() => void run(async () => {
            if (readOnly || draft.archived) {
              await api(path + '/documents/' + draft.id, 'DELETE');
              setRecentlyArchived(undefined);
              setMessage('Document deleted.');
            } else {
              const archived = await api<Draft>(path + '/documents/' + draft.id + '/archive', 'PUT', { revision: draft.revision, archived: true });
              setRecentlyArchived({ id: archived.id, revision: archived.revision, workspaceId: workspace.id });
              setMessage('Document moved to Archived.');
            }
            setConfirmDelete(false);
            closeDocument();
            await loadWorkspace(workspace.id, workspace.documentPage);
          })}>{readOnly || draft.archived ? 'Permanently delete document' : 'Move to Archived'}</Button>
        </div>
      </Dialog>}
      </div>}
      </>}
    </div>}
  </>;
  if (workspace) return <WorkspaceShell current={page} workspace={workspace.name} detail={workspace.role}
    themeControl={<ThemeControl value={theme} onChange={changeTheme} />}
    main={main} search={<WorkspaceSearch key={workspace.id} workspaceId={workspace.id} onDocument={openDocument} />} actions={headerActions} canCreate={canEdit}>{content}</WorkspaceShell>;
  if (!session) return <>
    <a className="skip-link" href="#account-content">Skip to content</a>
    <PublicHeader account={createAccount ? 'signup' : 'signin'} theme={theme} changeTheme={changeTheme} />
    <main id="account-content" ref={main} tabIndex={-1} className="main-content launch-workspace auth-page">{content}</main>
  </>;
  return <main ref={main} tabIndex={-1} className="main-content launch-workspace">
    <header className="section-heading"><strong>{brand.name}</strong><div className="flex flex-wrap gap-2">{headerActions}<ThemeControl value={theme} onChange={changeTheme} /></div></header>
    {content}
  </main>;
}
