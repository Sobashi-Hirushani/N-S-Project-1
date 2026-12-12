import PublicHeader from './PublicHeader';
import { sitePath } from './site-path';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Archive, ArchiveRestore, BookmarkPlus, Check, Copy, Files, Home, Trash2 } from 'lucide-react';
import { brand } from './brand';
import Billing from './Billing';
import DocumentGuide from './DocumentGuide';
import ClientReport from './ClientReport';
import { DocumentHistory, SaveTemplateDialog, TemplateLibrary } from './DocumentLibraryTools';
import type { Template } from './DocumentLibraryTools';
import DocumentReviewView from './DocumentReviewView';
import type { DocumentBadgeTone, DocumentMoreItem } from './DocumentReviewView';
import { applyRefinementText, computeChangedSnippets } from './document-refine';
import { api, ApiError, downloadAuthenticatedFile, setAuthToken } from './api';
import { AccountTools, DataExportTools, MemoryProfiles, PrivacySettings, TeamTools } from './WorkspaceTools';
import { Button, Dialog, Input, Select, State, Toast } from './ui';
import { themes, useTheme } from './theme';
import WorkspaceSearch from './WorkspaceSearch';
import PasswordInput from './PasswordInput';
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
  memory: 'Business Memory', team: 'Team Members', settings: 'Settings',
  billing: 'Billing & Usage', help: 'Help & Support',
} as const;
type WorkspacePage = keyof typeof workspacePages;

function documentRoute(id: string) {
  return '#documents/' + id;
}

function readWorkspacePage(): WorkspacePage {
  const page = location.hash.slice(1).split('/', 1)[0];
  return Object.hasOwn(workspacePages, page) ? page as WorkspacePage : 'overview';
}

type WorkspaceItem = { id: string; name: string; role: 'owner' | 'editor' | 'viewer' };
type Session = { email: string; emailVerified: boolean; workspaces: WorkspaceItem[] };
const documentStatusLabels = { draft: 'Draft', 'needs-review': 'Needs review', approved: 'Approved' };
type Draft = { id: string; title: string; kind: keyof typeof kinds; content: string; revision: number; status: keyof typeof documentStatusLabels; updatedAt?: string | null; archived: boolean };
type DocumentFilters = { search: string; kind: string; status: string; sort: string; client: string };
type WorkspaceData = WorkspaceItem & {
  memory: string;
  memoryRevision: number;
  memorySavedAt: string | null;
  documents: Omit<Draft, 'content'>[];
  documentClients: { id: string; label: string }[];
  documentPage: DocumentFilters & { page: number; hasNext: boolean; total: number };
};

type MemoryStructuredFields = {
  whatWeDo: string;
  tone: string;
  rules: string;
  wordsToAvoid: string;
  notes: string;
};

function parseStructuredMemory(raw: string): MemoryStructuredFields {
  const result: MemoryStructuredFields = { whatWeDo: '', tone: '', rules: '', wordsToAvoid: '', notes: '' };
  if (!raw.trim()) return result;

  const sections = raw.split(/\n{2,}/);
  const leftover: string[] = [];
  const labelMap: { prefix: RegExp; key: keyof MemoryStructuredFields }[] = [
    { prefix: /^what we do:\s*/i, key: 'whatWeDo' },
    { prefix: /^tone:\s*/i, key: 'tone' },
    { prefix: /^rules:\s*/i, key: 'rules' },
    { prefix: /^words to avoid:\s*/i, key: 'wordsToAvoid' },
    { prefix: /^additional notes:\s*/i, key: 'notes' },
  ];

  for (const block of sections) {
    const trimmed = block.trim();
    const matched = labelMap.find(({ prefix }) => prefix.test(trimmed));
    if (matched) {
      const value = trimmed.replace(matched.prefix, '').trim();
      result[matched.key] = result[matched.key] ? `${result[matched.key]}\n${value}` : value;
    } else if (trimmed) {
      leftover.push(trimmed);
    }
  }
  if (leftover.length > 0) {
    result.notes = [result.notes, ...leftover].filter(Boolean).join('\n\n');
  }
  return result;
}

function serializeStructuredMemory(fields: MemoryStructuredFields): string {
  const parts = [
    fields.whatWeDo.trim() ? `What we do:\n${fields.whatWeDo.trim()}` : '',
    fields.tone.trim() ? `Tone:\n${fields.tone.trim()}` : '',
    fields.rules.trim() ? `Rules:\n${fields.rules.trim()}` : '',
    fields.wordsToAvoid.trim() ? `Words to avoid:\n${fields.wordsToAvoid.trim()}` : '',
    fields.notes.trim() ? `Additional notes:\n${fields.notes.trim()}` : '',
  ].filter(Boolean);
  return parts.join('\n\n').slice(0, 8000);
}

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

const wizardFlagKey = (workspaceId: string, documentId: string) =>
  `scribeops.wizard:${workspaceId}:${documentId}`;

function hasWizardFlag(workspaceId: string, documentId: string): boolean {
  try {
    return sessionStorage.getItem(wizardFlagKey(workspaceId, documentId)) === '1';
  } catch {
    return false;
  }
}

function setWizardFlag(workspaceId: string, documentId: string) {
  try {
    sessionStorage.setItem(wizardFlagKey(workspaceId, documentId), '1');
  } catch { /* Storage can be unavailable. */ }
}

function clearWizardFlag(workspaceId: string, documentId: string) {
  try {
    sessionStorage.removeItem(wizardFlagKey(workspaceId, documentId));
  } catch { /* Storage can be unavailable. */ }
}

async function loadSessionData() {
  const session = await api<Session>('/workspaces');
  const requested = new URLSearchParams(location.search).get('open');
  const id = session.workspaces.find(item => item.id === requested)?.id ?? session.workspaces[0]?.id;
  const workspace = id ? await api<WorkspaceData>('/workspaces/' + id) : null;
  return { session, workspace };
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
  const [signinEmail, setSigninEmail] = useState('');
  const [signinPassword, setSigninPassword] = useState('');
  const [dirtyDraftId, setDirtyDraftId] = useState<string | null>(null);
  const [manualEditorIds, setManualEditorIds] = useState<Record<string, boolean>>({});
  const [editorMode, setEditorMode] = useState<'edit' | 'preview'>('preview');
  const [copiedDocText, setCopiedDocText] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [saveTemplateOpen, setSaveTemplateOpen] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [aiAvailable, setAiAvailable] = useState(false);
  const [allowGemini, setAllowGemini] = useState(true);
  const [providerAvailable, setProviderAvailable] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiRefining, setAiRefining] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiUndoStack, setAiUndoStack] = useState<string[]>([]);
  const [changedSnippets, setChangedSnippets] = useState<string[]>([]);
  const [pending, setPending] = useState(true);
  const [memoryTab, setMemoryTab] = useState<'guidance' | 'profiles'>('guidance');
  const [memoryDraft, setMemoryDraft] = useState<{ base: string; fields: MemoryStructuredFields } | null>(null);
  const [memorySearchDebounce, setMemorySearchDebounce] = useState<number | null>(null);
  const [docSearchInput, setDocSearchInput] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const { theme, changeTheme, saved } = useTheme();

  const editorVisible = Boolean(draft && routeHash === documentRoute(draft.id));
  const memoryFields = memoryDraft && memoryDraft.base === memory ? memoryDraft.fields : parseStructuredMemory(memory);
  function updateMemoryField(key: keyof MemoryStructuredFields, value: string) {
    setMemoryDraft({ base: memory, fields: { ...memoryFields, [key]: value } });
  }

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(''), 4500);
    return () => window.clearTimeout(timer);
  }, [message]);

  useEffect(() => {
    function handleUnauthorized() {
      clearOfflinePointer();
      setSession(null);
      setWorkspace(null);
      setDraft(null);
      setMemory('');
      setError('Your session expired. Sign in again to continue.');
    }
    function handleStorageSync(event: StorageEvent) {
      if (event.key === 'scribeops_auth_token' && !event.newValue) {
        clearOfflinePointer();
        setSession(null);
        setWorkspace(null);
        activeDraft.current = null;
        setDraft(null);
        setMemory('');
      }
    }
    window.addEventListener('scribeops:unauthorized', handleUnauthorized);
    window.addEventListener('storage', handleStorageSync);
    return () => {
      window.removeEventListener('scribeops:unauthorized', handleUnauthorized);
      window.removeEventListener('storage', handleStorageSync);
    };
  }, []);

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
    setDocSearchInput(next.documentPage.search);
    setWorkspace(next);
  }

  const refreshDocumentList = useEffectEvent(() => {
    if (page !== 'documents' && workspace) void run(() => loadWorkspace(workspace.id, workspace.documentPage));
  });

  const openFromHash = useEffectEvent((id: string) => {
    if (workspace && activeDraft.current?.id !== id) {
      openDocument(id);
    }
  });

  useEffect(() => {
    function navigate() {
      routeChanged.current = true;
      setConfirmDelete(false);
      setHistoryOpen(false);
      setSaveTemplateOpen(false);
      const nextPage = readWorkspacePage();
      setPage(nextPage);
      setRouteHash(location.hash);
      const docMatch = /^#documents\/([a-f0-9-]{36})$/i.exec(location.hash);
      if (docMatch) {
        openFromHash(docMatch[1]);
        return;
      }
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
      const saved = workspace && id
        ? await api<Draft>('/workspaces/' + workspace.id + '/documents/' + id).catch(() => null) : null;
      if (!active) return;
      setSession(session);
      setWorkspace(workspace);
      setMemory(workspace?.memory ?? '');
      setDocSearchInput(workspace?.documentPage.search ?? '');
      if (saved && copy && !saved.archived && saved.status !== 'approved') {
        const recovered = { ...saved, title: copy.title, content: copy.content };
        editedDocument.current = recovered;
        setDraft(recovered);
        setDirtyDraftId(recovered.id);
        setRecoveryConflict(hasRecoveryConflict(copy, saved));
        setLocalNotice(recoveryNotice(copy, saved));
      } else if (saved) {
        setDraft(saved);
      }
    }).catch((problem: unknown) => {
      if (active && problem instanceof ApiError && problem.status === 401) clearOfflinePointer();
      if (active && !(problem instanceof ApiError && problem.status === 401)) {
        setError('The workspace service is unavailable. Reload to retry.');
      }
    }).finally(() => { if (active) setPending(false); });
    return () => { active = false; };
  }, []);

  function authenticate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const email = String(fields.email || signinEmail || '').trim();
    const password = String(fields.password || signinPassword || '');
    void run(async () => {
      const res = await api<{ email: string; token?: string; created?: boolean }>('/auth/signin', 'POST', { email, password });
      if (res?.token) setAuthToken(res.token);
      const next = await loadSessionData();
      setSession(next.session);
      setSigninEmail('');
      setSigninPassword('');
      setWorkspace(next.workspace);
      setMemory(next.workspace?.memory ?? '');
      activeDraft.current = null;
      setDraft(null);
      setDirtyDraftId(null);
      setSummary(null);
      setSelectedTemplate(null);
      setPage('overview');
      setRouteHash('');
      if (location.hash) {
        history.replaceState(null, '', location.pathname + location.search);
      }
      setMessage(res?.created ? 'Workspace created and signed in.' : 'Signed in.');
    });
  }

  const path = workspace ? '/workspaces/' + workspace.id : '';
  const [mountedAt] = useState(Date.now);
  const [writeAccess, setWriteAccess] = useState<{ id: string; editable: boolean; expiry: number | null }>();
  const readOnly = Boolean(workspace && writeAccess?.id === workspace.id && !writeAccess.editable);
  const trialDays = writeAccess?.id === workspace?.id && writeAccess?.expiry
    ? Math.max(0, Math.ceil((writeAccess.expiry - mountedAt) / 86400000)) : null;
  const canEdit = !readOnly && (workspace?.role === 'owner' || workspace?.role === 'editor');
  const useSopWizard = Boolean(
    workspace &&
      draft &&
      canEdit &&
      !draft.archived &&
      draft.status !== 'approved' &&
      draft.kind !== 'report' &&
      !manualEditorIds[draft.id] &&
      ((!draft.content.trim() && draft.revision === 0) || hasWizardFlag(workspace.id, draft.id)),
  );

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
    void api<{ ai: boolean; allowGemini?: boolean; providerAvailable?: boolean }>('/workspaces/' + workspaceId + '/drafting').then(res => {
      if (!active) return;
      setAiAvailable(Boolean(res.ai));
      setAllowGemini(res.allowGemini !== false);
      setProviderAvailable(Boolean(res.providerAvailable));
    }).catch(() => {});
    return () => { active = false; };
  }, [workspaceId, page, editorVisible]);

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
    void run(async () => {
      const next = await api<Draft>(path + '/documents/' + id);
      if (workspace && next.content.trim()) {
        clearWizardFlag(workspace.id, next.id);
      }
      const copy = workspace && session && canEdit && !next.archived && next.status !== 'approved'
        ? readLocalDraft(draftKey(session.email, workspace.id, id), id) : null;
      const recovered = copy ? { ...next, title: copy.title, content: copy.content } : null;
      const resolved = recovered ?? next;
      editedDocument.current = recovered;
      setDirtyDraftId(recovered ? next.id : null);
      setEditorMode('preview');
      setCopiedDocText(false);
      setHistoryOpen(false);
      setSaveTemplateOpen(false);
      setAiPrompt('');
      setAiError('');
      setAiUndoStack([]);
      setChangedSnippets([]);
      setRemoteDraft(null);
      setRecoveryConflict(Boolean(copy && hasRecoveryConflict(copy, next)));
      setLocalNotice(copy ? recoveryNotice(copy, next) : '');
      activeDraft.current = resolved;
      setDraft(resolved);
      location.hash = documentRoute(next.id);
    });
  }

  function closeDocument() {
    if (workspace && draft) clearWizardFlag(workspace.id, draft.id);
    if (!remoteDraft && !recoveryConflict) clearOfflinePointer();
    setRemoteDraft(null);
    activeDraft.current = null;
    setDraft(null);
    setDirtyDraftId(null);
    setEditorMode('preview');
    setCopiedDocText(false);
    setHistoryOpen(false);
    setSaveTemplateOpen(false);
    setAiPrompt('');
    setAiError('');
    setAiUndoStack([]);
    setChangedSnippets([]);
    setRecoveryConflict(false);
    setLocalNotice('');
    editedDocument.current = null;
    location.hash = 'documents';
    if (workspace) {
      void loadWorkspace(workspace.id, workspace.documentPage).catch(() => {});
    }
  }

  async function saveDocumentStatus(status: 'draft' | 'needs-review' | 'approved') {
    if (!draft || !workspace || !navigator.onLine || savingDraft.current || syncing || conflict) return;
    const wasApproved = draft.status === 'approved';
    await run(async () => {
      savingDraft.current = true;
      try {
        const next = await api<Draft>(path + '/documents/' + draft.id, 'PUT', { ...draft, status });
        setDraft(next);
        setDirtyDraftId(null);
        if (status === 'approved') {
          setEditorMode('preview');
        }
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
      setMessage(
        status === 'approved'
          ? 'Document approved.'
          : status === 'needs-review'
            ? 'Document sent for review.'
            : wasApproved
              ? 'Started a new draft.'
              : 'Draft saved.',
      );
      await loadWorkspace(workspace.id, workspace.documentPage);
    });
  }

  async function handleSavedDocAiRefine() {
    if (!draft || !workspace) return;
    const prompt = aiPrompt.trim();
    if (!prompt || aiRefining || pending || syncing || conflict || !online) return;
    if (!allowGemini) {
      setAiError('AI editing is off in Settings. Edit directly using the Edit tab above.');
      return;
    }
    setAiRefining(true);
    setAiError('');
    const previous = draft.content;
    try {
      let refined = '';
      if (aiAvailable && providerAvailable) {
        const result = await api<{ content: string }>(path + '/drafting', 'POST', {
          useAi: true,
          refineInstruction: prompt,
          currentContent: previous,
        });
        refined = result.content;
      } else {
        refined = applyRefinementText(previous, prompt);
      }

      if (refined.length > 16000) {
        setAiError('This document is near the 16,000-character limit. Shorten the text before adding more.');
        return;
      }

      const diffs = computeChangedSnippets(previous, refined);
      setAiUndoStack((prev) => [...prev, previous]);
      setChangedSnippets(diffs);
      setAiPrompt('');
      const updated: Draft = { ...draft, content: refined };
      editDocument(updated);

      if (navigator.onLine && !savingDraft.current) {
        savingDraft.current = true;
        try {
          const savedDoc = await api<Draft>(path + '/documents/' + draft.id, 'PUT', {
            title: updated.title,
            content: updated.content,
            revision: updated.revision,
            status: updated.status,
          });
          setDraft(savedDoc);
          activeDraft.current = savedDoc;
          editedDocument.current = null;
          setDirtyDraftId(null);
          if (session) cacheLocalDraft(draftKey(session.email, workspace.id, draft.id), null);
          syncChannel.current?.postMessage('saved');
          setMessage('Edit applied and saved.');
          void loadWorkspace(workspace.id, workspace.documentPage).catch(() => {});
        } finally {
          savingDraft.current = false;
        }
      } else {
        setMessage('Edit applied.');
      }
    } catch (problem) {
      setAiError(problem instanceof ApiError ? problem.message : 'Could not apply AI edit. Your text is unchanged.');
    } finally {
      setAiRefining(false);
    }
  }

  async function handleSavedDocAiUndo() {
    if (!draft || !workspace || aiUndoStack.length === 0 || aiRefining || pending || syncing) return;
    const previous = aiUndoStack[aiUndoStack.length - 1];
    setAiUndoStack((prev) => prev.slice(0, -1));
    setChangedSnippets([]);
    setAiError('');
    const reverted: Draft = { ...draft, content: previous };
    editDocument(reverted);

    if (navigator.onLine && !conflict && !savingDraft.current) {
      savingDraft.current = true;
      try {
        const savedDoc = await api<Draft>(path + '/documents/' + draft.id, 'PUT', {
          title: reverted.title,
          content: reverted.content,
          revision: reverted.revision,
          status: reverted.status,
        });
        setDraft(savedDoc);
        activeDraft.current = savedDoc;
        editedDocument.current = null;
        setDirtyDraftId(null);
        if (session) cacheLocalDraft(draftKey(session.email, workspace.id, draft.id), null);
        syncChannel.current?.postMessage('saved');
        void loadWorkspace(workspace.id, workspace.documentPage).catch(() => {});
      } catch {
        /* keep reverted local draft ready for save */
      } finally {
        savingDraft.current = false;
      }
    }
    setMessage('Reverted last AI edit.');
  }

  async function handleDownloadPdf() {
    if (!draft || downloadingPdf) return;
    setDownloadingPdf(true);
    setError('');
    try {
      await downloadAuthenticatedFile(path + '/documents/' + draft.id + '/pdf', 'approved-document.pdf');
    } catch (problem) {
      setError(problem instanceof ApiError ? problem.message : 'The approved PDF could not be downloaded.');
    } finally {
      setDownloadingPdf(false);
    }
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
    : session ? 'Your workspace' : 'Sign in';
  const headerActions = (
    <>
      <a
        className="button button--quiet header-home-button"
        href={sitePath('/')}
        aria-label="Home · landing page"
        onClick={() => {
          setHistoryOpen(false);
          setSaveTemplateOpen(false);
        }}
      >
        <Home size={16} aria-hidden="true" />
        <span>Home</span>
      </a>
      {session && (
        <Button
          onClick={() =>
            void run(async () => {
              await api('/auth/logout', 'POST');
              setAuthToken(null);
              clearOfflinePointer();
              if (queuedDraft.current) cacheLocalDraft(queuedDraft.current.key, null);
              queuedDraft.current = null;
              setLocalNotice('');
              setSession(null);
              setWorkspace(null);
              activeDraft.current = null;
              setDraft(null);
              setMemory('');
              setSummary(null);
              setSelectedTemplate(null);
              setRecentlyArchived(undefined);
              setPage('overview');
              setRouteHash('');
              history.replaceState(null, '', sitePath('/?workspace=1'));
              setMessage('Signed out.');
            })
          }
          disabled={pending || syncing}
        >
          Sign out
        </Button>
      )}
    </>
  );
  const mobileMenuItems = (
    <>
      <a
        className="button button--neutral w-full justify-center flex items-center gap-2"
        href={sitePath('/')}
        aria-label="Home · landing page"
        onClick={() => {
          setHistoryOpen(false);
          setSaveTemplateOpen(false);
        }}
      >
        <Home size={16} aria-hidden="true" />
        <span>Home</span>
      </a>
      {session && (
        <Button
          tone="quiet"
          className="w-full justify-center"
          onClick={() =>
            void run(async () => {
              await api('/auth/logout', 'POST');
              setAuthToken(null);
              clearOfflinePointer();
              if (queuedDraft.current) cacheLocalDraft(queuedDraft.current.key, null);
              queuedDraft.current = null;
              setLocalNotice('');
              setSession(null);
              setWorkspace(null);
              activeDraft.current = null;
              setDraft(null);
              setMemory('');
              setSummary(null);
              setSelectedTemplate(null);
              setRecentlyArchived(undefined);
              setPage('overview');
              setRouteHash('');
              history.replaceState(null, '', sitePath('/?workspace=1'));
              setMessage('Signed out.');
            })
          }
          disabled={pending || syncing}
        >
          Sign out
        </Button>
      )}
    </>
  );
  const serializedMemory = serializeStructuredMemory(memoryFields);
  const memoryDirty = Boolean(workspace && serializedMemory !== (workspace.memory ?? '').trim() && serializedMemory !== workspace.memory);
  const docFiltersActive = Boolean(
    workspace &&
      (workspace.documentPage.search ||
        workspace.documentPage.kind ||
        workspace.documentPage.status ||
        workspace.documentPage.sort !== 'updated'),
  );
  const content = (
    <>
      <div className={editorVisible ? 'sr-only' : 'page-heading'}>
        <div>
          <h1 ref={editorVisible ? editorHeading : undefined} tabIndex={editorVisible ? -1 : undefined}>
            {title}
          </h1>
        </div>
      </div>
      {pending && (
        <p role="status" className="sr-only">
          Working…
        </p>
      )}
      <Toast message={message} onDismiss={() => setMessage('')} />
      {recentlyArchived && workspace?.id === recentlyArchived.workspaceId && !readOnly && (
        <div className="mb-3">
          <Button
            disabled={pending}
            onClick={() =>
              void run(async () => {
                await api(path + '/documents/' + recentlyArchived.id + '/archive', 'PUT', {
                  revision: recentlyArchived.revision,
                  archived: false,
                });
                setRecentlyArchived(undefined);
                setMessage('Document restored.');
                await loadWorkspace(workspace.id, workspace.documentPage);
              })
            }
          >
            Undo removal
          </Button>
        </div>
      )}
      <div ref={errorRef}>
        {error && !confirmDelete && (
          <p role="alert" className="status-banner status-banner--error">
            {error}
            {workspace && /limit|trial/i.test(error) && (
              <>
                {' '}
                <a className="text-link" href="#billing">
                  View Billing &amp; Usage
                </a>
              </>
            )}
          </p>
        )}
      </div>
    {!session && <form className="panel settings-panel auth-form" onSubmit={authenticate}>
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
      <p className="auth-support">
        Sign in with your email and password. New accounts and workspaces are created automatically (use at least 12 characters for a new password).
      </p>
      <Input label="Email" name="email" type="email" placeholder="e.g. alex@example.com" autoComplete="username" required maxLength={254}
        value={signinEmail} onChange={event => setSigninEmail(event.target.value)} />
      <PasswordInput key="signin" label="Password" name="password" placeholder="Enter your password" autoComplete="current-password" required
        value={signinPassword} onChange={event => setSigninPassword(event.target.value)} />
      <a className="text-link auth-recovery" href={sitePath('/forgot-password')}>Forgot password?</a>
      <Button type="submit" tone="primary" disabled={pending}>Sign in</Button>
    </form>}
    {workspace && <div key={page + ':' + (editorVisible && draft ? draft.id : 'no-draft')} className="m3-page-transition">
      {page === 'overview' && !readOnly && trialDays !== null && <div className="trial-banner" role="status">
        <strong>Trial: {trialDays} {trialDays === 1 ? 'day' : 'days'} left</strong><a className="text-link" href="#billing">See trial details</a>
      </div>}
      {readOnly && <p className="tag tag--warning">Your free trial has ended. Paid plans are opening soon. Your documents are safe.</p>}
      {session && session.workspaces.length > 1 && <Select label="Active workspace" value={workspace.id} disabled={pending}
        onChange={(event) => {
          const id = event.target.value;
          void run(async () => {
            const next = await api<WorkspaceData>('/workspaces/' + id);
            clearOfflinePointer();
            setSummary(null); setSummaryFailed(false); setSelectedTemplate(null);
            setWorkspace(next); setMemory(next.memory); activeDraft.current = null; setDraft(null);
          });
        }}>
        {session.workspaces.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </Select>}
      {page === 'overview' && (summaryFailed ? <State kind="error" title="Workspace totals could not be loaded">
        <Button onClick={() => setSummaryRetry((count) => count + 1)}>Retry</Button>
      </State> : summary && summary.workspaceId === workspaceId ? <WorkspaceHome summary={summary.counts} canEdit={canEdit} pending={pending} onOpen={openDocument}
        onCreate={(nextKind) => {
          setKind(nextKind);
          setSelectedTemplate(null);
          if (nextKind !== 'report' && canEdit) {
            void run(async () => {
              const created = await api<Draft>(path + '/documents', 'POST', { kind: nextKind, title: `Untitled ${kinds[nextKind] ?? 'Document'}` });
              await loadWorkspace(workspace.id, workspace.documentPage);
              setWizardFlag(workspace.id, created.id);
              editedDocument.current = null;
              setRemoteDraft(null);
              setRecoveryConflict(false);
              setLocalNotice('');
              setSummary(null);
              setSummaryRetry((c) => c + 1);
              activeDraft.current = created;
              setDraft(created);
              setDirtyDraftId(null);
              location.hash = documentRoute(created.id);
            });
          } else {
            location.hash = 'create';
          }
        }} />
        : <State kind="loading" title="Loading workspace totals…" />)}
      {page === 'memory' && (
        <div className="workspace-page-stack workspace-overview-stack">
          <div role="tablist" aria-label="Business Memory sections" className="segmented-control memory-tabs">
            <button
              type="button"
              role="tab"
              className="segmented-tab"
              aria-selected={memoryTab === 'guidance'}
              onClick={() => setMemoryTab('guidance')}
            >
              Team guidance
            </button>
            <button
              type="button"
              role="tab"
              className="segmented-tab"
              aria-selected={memoryTab === 'profiles'}
              onClick={() => setMemoryTab('profiles')}
            >
              Profiles
            </button>
          </div>

          {memoryTab === 'guidance' ? (
            <form
              className="panel settings-panel"
              onSubmit={(event) => {
                event.preventDefault();
                if (!memoryDirty) return;
                void run(async () => {
                  const next = await api<Pick<WorkspaceData, 'memory' | 'memoryRevision' | 'memorySavedAt'>>(path + '/memory', 'PUT', {
                    memory: serializedMemory,
                    revision: workspace.memoryRevision,
                  });
                  setWorkspace({ ...workspace, ...next });
                  setMemory(next.memory);
                  setMessage('Business Memory saved.');
                });
              }}
            >
              <h2>Team guidance</h2>
              <p className="muted">Save shared standards your team can include when drafting documents.</p>
              <div className="memory-structured-grid">
                <label className="field">
                  <span>What we do</span>
                  <textarea
                    rows={3}
                    value={memoryFields.whatWeDo}
                    maxLength={2000}
                    placeholder="e.g. B2B operations consulting for growing service teams"
                    readOnly={workspace.role !== 'owner' || readOnly}
                    onChange={(event) => updateMemoryField('whatWeDo', event.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Tone</span>
                  <textarea
                    rows={3}
                    value={memoryFields.tone}
                    maxLength={1500}
                    placeholder="e.g. Clear, direct, friendly, active voice"
                    readOnly={workspace.role !== 'owner' || readOnly}
                    onChange={(event) => updateMemoryField('tone', event.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Rules</span>
                  <textarea
                    rows={3}
                    value={memoryFields.rules}
                    maxLength={2000}
                    placeholder="e.g. Name an owner role and sign-off step in every procedure"
                    readOnly={workspace.role !== 'owner' || readOnly}
                    onChange={(event) => updateMemoryField('rules', event.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Words to avoid</span>
                  <textarea
                    rows={3}
                    value={memoryFields.wordsToAvoid}
                    maxLength={1000}
                    placeholder="e.g. synergy, utilize, ASAP"
                    readOnly={workspace.role !== 'owner' || readOnly}
                    onChange={(event) => updateMemoryField('wordsToAvoid', event.target.value)}
                  />
                </label>
              </div>
              <label className="field workspace-notes">
                <span>Existing notes</span>
                <textarea
                  rows={4}
                  value={memoryFields.notes}
                  maxLength={4000}
                  placeholder="Any additional team notes or legacy guidance preserved here"
                  readOnly={workspace.role !== 'owner' || readOnly}
                  onChange={(event) => updateMemoryField('notes', event.target.value)}
                />
              </label>
              {workspace.memorySavedAt && (
                <p className="muted text-xs">
                  Last saved{' '}
                  <time dateTime={workspace.memorySavedAt}>
                    {new Date(workspace.memorySavedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
                  </time>
                </p>
              )}
              {workspace.role === 'owner' && !readOnly && (
                <div>
                  <Button type="submit" tone="primary" disabled={pending || !memoryDirty}>
                    Save Business Memory
                  </Button>
                </div>
              )}
            </form>
          ) : (
            <MemoryProfiles key={'memory-' + workspace.id} workspaceId={workspace.id} owner={workspace.role === 'owner' && !readOnly} />
          )}
        </div>
      )}
      {page === 'team' && <TeamTools key={'team-' + workspace.id} workspaceId={workspace.id} owner={workspace.role === 'owner' && !readOnly} onJoined={async (id) => {
        const next = await api<Session>('/workspaces');
        const joined = await api<WorkspaceData>('/workspaces/' + id);
        clearOfflinePointer();
        setSession(next); setWorkspace(joined); setMemory(joined.memory); setDraft(null); setSummary(null); setSelectedTemplate(null);
        location.hash = 'workspace';
      }} />}
      {page === 'settings' && <div className="workspace-page-stack workspace-overview-stack">
        <section className="panel settings-panel">
          <h2>Theme</h2>
          <p className="muted">System follows your device’s appearance preference.</p>
          {themeControl}
          {saved !== null && <p role="status" className="muted text-xs">{saved ? 'Theme preference saved.' : 'The theme is active for this visit.'}</p>}
        </section>
        <PrivacySettings />
        <DataExportTools />
        {session && <AccountTools onDeleted={() => {
          setAuthToken(null);
          clearOfflinePointer();
          setSession(null); setWorkspace(null); activeDraft.current = null; setDraft(null); setMemory(''); setMessage('Account deleted.');
        }} />}
      </div>}
      {page === 'billing' && <Billing key={workspace.id} workspaceId={workspace.id} owner={workspace.role === 'owner'} />}
      {page === 'help' && <WorkspaceHelp />}
      {page === 'templates' && <TemplateLibrary key={workspace.id} workspaceId={workspace.id} owner={workspace.role === 'owner'}
        canEdit={canEdit} onSelect={(item) => { setSelectedTemplate(item); location.hash = 'create'; }} />}
      {page === 'create' && (canEdit ? <form className="workspace-page-stack panel settings-panel creation-form" onSubmit={(event) => {
          event.preventDefault();
          const fields = Object.fromEntries(new FormData(event.currentTarget));
          const isDirectWizard = kind !== 'report' && !selectedTemplate;
          void run(async () => {
            const next = await api<Draft>(path + '/documents', 'POST', {
              ...fields,
              title: isDirectWizard ? `Untitled ${kinds[kind] ?? 'Document'}` : fields.title,
              templateId: selectedTemplate?.id,
            });
            await loadWorkspace(workspace.id, workspace.documentPage);
            if (next.kind !== 'report' && !selectedTemplate) {
              setWizardFlag(workspace.id, next.id);
            }
            editedDocument.current = null;
            setRemoteDraft(null);
            setRecoveryConflict(false);
            setLocalNotice('');
            setSummary(null);
            setSummaryRetry((c) => c + 1);
            activeDraft.current = next;
            setDraft(next);
            setDirtyDraftId(null);
            setSelectedTemplate(null);
            setMessage(isDirectWizard ? '' : 'Draft created.');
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
          {(kind === 'report' || selectedTemplate) && (
            <Input key={selectedTemplate?.id ?? "new"} label="New document title" hint="Give this document a clear name your team can recognize later." name="title" defaultValue={selectedTemplate?.title ?? ""} required maxLength={160} />
          )}
          <div>
            <Button type="submit" tone="primary" disabled={pending}>
              {kind !== 'report' && !selectedTemplate ? `Start ${kinds[kind]} wizard` : 'Create draft'}
            </Button>
          </div>
        </form> : <State kind="empty" title="Document creation requires editor access">
          <a className="text-link" href="#documents">Browse documents</a>
        </State>)}
      {page === 'documents' && <>
      {!editorVisible && <section className="workspace-page-stack panel settings-panel document-library" aria-label="Workspace documents">
        <div className="onboarding-head">
          <div>
            <h2>Document library</h2>
            <p className="muted tabular-nums">{workspace.documentPage.total} {workspace.documentPage.total === 1 ? 'document' : 'documents'}</p>
          </div>
          {canEdit && <a className="button button--primary" href="#create">Create document</a>}
        </div>
        <div className="library-filters">
          <div className="library-search-field">
            <Input
              label="Search document titles"
              name="search"
              type="search"
              placeholder="Search by document title"
              maxLength={160}
              value={docSearchInput}
              onChange={(event) => {
                const value = event.target.value;
                setDocSearchInput(value);
                if (memorySearchDebounce !== null) window.clearTimeout(memorySearchDebounce);
                setMemorySearchDebounce(window.setTimeout(() => {
                  void loadWorkspace(workspace.id, { ...workspace.documentPage, search: value });
                }, 220));
              }}
            />
          </div>
          <Select
            label="Filter by document type"
            name="filterKind"
            value={workspace.documentPage.kind}
            onChange={(event) => {
              void run(() => loadWorkspace(workspace.id, { ...workspace.documentPage, search: docSearchInput, kind: event.target.value }));
            }}
          >
            <option value="">All types</option>
            {Object.entries(kinds).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </Select>
          <Select
            label="Filter by document status"
            name="status"
            value={workspace.documentPage.status}
            onChange={(event) => {
              void run(() => loadWorkspace(workspace.id, { ...workspace.documentPage, search: docSearchInput, status: event.target.value }));
            }}
          >
            <option value="">All statuses</option>
            <option value="draft">Draft</option>
            <option value="needs-review">Needs review</option>
            <option value="approved">Approved</option>
            <option value="archived">Archived</option>
          </Select>
          <Select
            label="Sort documents"
            name="sort"
            value={workspace.documentPage.sort}
            onChange={(event) => {
              void run(() => loadWorkspace(workspace.id, { ...workspace.documentPage, search: docSearchInput, sort: event.target.value }));
            }}
          >
            <option value="updated">Recently updated</option>
            <option value="title">Title</option>
          </Select>
          {docFiltersActive && (
            <div className="flex items-end">
              <Button
                tone="neutral"
                disabled={pending}
                onClick={() => {
                  setDocSearchInput('');
                  void run(() => loadWorkspace(workspace.id));
                }}
              >
                Clear
              </Button>
            </div>
          )}
        </div>
        {workspace.documents.length === 0 ? <State kind="empty" title="No matching documents">
          <p className="muted">Try clearing filters or create a new document above.</p>
        </State> :
          <ul>{workspace.documents.map((item) => <li key={item.id} className="library-item">
            <Button tone="quiet" disabled={pending} onClick={() => openDocument(item.id)}>
              {item.title} · {item.archived ? 'Archived' : documentStatusLabels[item.status]}
            </Button>
            <span className="library-item-meta">
              <span>{kinds[item.kind]}</span>
              {item.updatedAt && (
                <>
                  <span aria-hidden="true"> · </span>
                  <time dateTime={item.updatedAt}>
                    {new Date(item.updatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                  </time>
                </>
              )}
            </span>
          </li>)}</ul>}
        {(workspace.documentPage.page > 1 || workspace.documentPage.hasNext) &&
          <nav aria-label="Document pages" className="flex flex-wrap items-center gap-2">
            <Button disabled={pending || workspace.documentPage.page === 1} onClick={() =>
              void run(() => loadWorkspace(workspace.id, workspace.documentPage, workspace.documentPage.page - 1))}>Previous</Button>
            <span role="status" className="tabular-nums">Page {workspace.documentPage.page}</span>
            <Button disabled={pending || !workspace.documentPage.hasNext} onClick={() =>
              void run(() => loadWorkspace(workspace.id, workspace.documentPage, workspace.documentPage.page + 1))}>Next</Button>
          </nav>}
      </section>}
      {draft && <div hidden={!editorVisible}>
      {useSopWizard ? (
        <DocumentGuide
          key={'guide-' + draft.id}
          workspaceId={workspace.id}
          documentId={draft.id}
          kind={draft.kind}
          documentTitle={draft.title}
          draftRevision={draft.revision}
          draftStatus={draft.status}
          currentText={draft.content}
          disabled={pending || syncing || !online || conflict}
          canApprove={workspace.role === 'owner' && canEdit}
          onDraft={(content) => applyGeneratedText(draft.id, content)}
          onSyncDraft={(next) => {
            const updated: Draft = {
              ...next,
              kind: draft.kind,
            };
            setDraft(updated);
            setDirtyDraftId(null);
            void loadWorkspace(workspace.id, workspace.documentPage);
          }}
          onWriteManually={() => {
            clearWizardFlag(workspace.id, draft.id);
            setManualEditorIds((prev) => ({ ...prev, [draft.id]: true }));
          }}
          onComplete={(next, status) => {
            clearWizardFlag(workspace.id, draft.id);
            activeDraft.current = null;
            setDraft(null);
            setDirtyDraftId(null);
            editedDocument.current = null;
            setSummary(null);
            setSummaryRetry((c) => c + 1);
            setMessage(
              status === 'approved'
                ? `“${next.title}” approved and added to your Document Library.`
                : `“${next.title}” sent for review.`,
            );
            void loadWorkspace(workspace.id, workspace.documentPage);
            location.hash = 'documents';
          }}
        />
      ) : (() => {
        const docEditable = canEdit && !draft.archived && draft.status !== 'approved';
        const statusLabel = draft.archived ? 'Archived' : draft.status === 'approved' ? 'Approved' : draft.status === 'needs-review' ? 'In review' : 'Draft';
        const statusTone: DocumentBadgeTone = draft.archived ? 'archived' : draft.status === 'approved' ? 'approved' : draft.status === 'needs-review' ? 'review' : 'draft';
        const primaryStatus: 'approved' | 'needs-review' = workspace.role === 'owner' ? 'approved' : 'needs-review';
        const moreItems: DocumentMoreItem[] = [
          {
            key: 'copy',
            label: copiedDocText ? 'Copied' : 'Copy text',
            icon: copiedDocText ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />,
            disabled: !draft.content,
            onSelect: () => void copyDraftText(),
          },
          ...(canEdit && !draft.archived
            ? [
                {
                  key: 'save-template',
                  label: 'Save as template',
                  icon: <BookmarkPlus size={16} aria-hidden="true" />,
                  disabled: pending || syncing,
                  onSelect: () => setSaveTemplateOpen(true),
                },
              ]
            : []),
          ...(canEdit
            ? [
                {
                  key: 'duplicate',
                  label: 'Duplicate',
                  icon: <Files size={16} aria-hidden="true" />,
                  disabled: pending || syncing,
                  onSelect: () =>
                    void run(async () => {
                      await api<Draft>(path + '/documents/' + draft.id + '/duplicate', 'POST');
                      await loadWorkspace(workspace.id, workspace.documentPage);
                      setMessage('Saved text copied to a new draft.');
                    }),
                },
              ]
            : []),
          ...(workspace.role === 'owner' && !readOnly
            ? [
                {
                  key: 'archive',
                  label: draft.archived ? 'Restore document' : 'Archive document',
                  icon: draft.archived ? <ArchiveRestore size={16} aria-hidden="true" /> : <Archive size={16} aria-hidden="true" />,
                  disabled: pending || syncing || !online || conflict,
                  onSelect: () =>
                    void run(async () => {
                      const next = await api<Draft>(path + '/documents/' + draft.id + '/archive', 'PUT', {
                        revision: draft.revision,
                        archived: !draft.archived,
                      });
                      setDraft(next);
                      setDirtyDraftId(null);
                      await loadWorkspace(workspace.id, workspace.documentPage);
                      setMessage(next.archived ? 'Document archived.' : 'Document restored.');
                    }),
                },
              ]
            : []),
          ...(workspace.role === 'owner'
            ? [
                {
                  key: 'delete',
                  label: 'Delete document',
                  icon: <Trash2 size={16} aria-hidden="true" />,
                  tone: 'danger' as const,
                  disabled: pending || syncing || !online || conflict,
                  onSelect: () => {
                    setError('');
                    setConfirmDelete(true);
                  },
                },
              ]
            : []),
        ];

        const topBanners = (
          <>
            {!online && (
              <p className="tag tag--warning" role="status">
                {docEditable
                  ? 'You are offline. Changes to this document stay in this tab and will save when you reconnect.'
                  : 'You are offline. Reconnect to use this document online.'}
              </p>
            )}
            {online && localNotice && (
              <p className="status-banner" role="status">
                {localNotice}
              </p>
            )}
            {remoteDraft && (
              <section className="panel settings-panel" aria-label="Document edit conflict">
                <h3>A newer version was saved</h3>
                <p role="status">Your edits are still in the editor. Compare the saved version before choosing which text to keep.</p>
                <Input label="Saved document title" value={remoteDraft.title} readOnly />
                <label className="field">
                  Latest saved text
                  <textarea value={remoteDraft.content} readOnly />
                </label>
                <div className="flex flex-wrap gap-2">
                  <Button
                    disabled={!canEdit || remoteDraft.archived || remoteDraft.status === 'approved'}
                    onClick={() => {
                      editDocument({ ...remoteDraft, title: draft.title, content: draft.content });
                      setRemoteDraft(null);
                      setLocalNotice('Your text is ready to review and save.');
                    }}
                  >
                    Keep my edits
                  </Button>
                  <Button
                    onClick={() => {
                      if (session) cacheLocalDraft(draftKey(session.email, workspace.id, draft.id), null);
                      if (queuedDraft.current?.draft.id === draft.id) queuedDraft.current = null;
                      editedDocument.current = null;
                      setDirtyDraftId(null);
                      setDraft(remoteDraft);
                      setRemoteDraft(null);
                      setLocalNotice('Saved version restored in the editor.');
                    }}
                  >
                    Use latest saved version
                  </Button>
                </div>
              </section>
            )}
            {recoveryConflict && (
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={pending || syncing || !online}
                  onClick={() => {
                    setRecoveryConflict(false);
                    setLocalNotice('Recovered text kept in the editor. Save it when you are ready.');
                  }}
                >
                  Keep recovered text
                </Button>
                <Button
                  disabled={pending || syncing || !online}
                  onClick={() =>
                    void run(async () => {
                      const savedDoc = await api<Draft>(path + '/documents/' + draft.id);
                      if (session) cacheLocalDraft(draftKey(session.email, workspace.id, draft.id), null);
                      if (queuedDraft.current?.draft.id === draft.id) queuedDraft.current = null;
                      editedDocument.current = null;
                      setDirtyDraftId(null);
                      setDraft(savedDoc);
                      setRecoveryConflict(false);
                      setLocalNotice('Saved version restored in the editor.');
                    })
                  }
                >
                  Use saved version
                </Button>
              </div>
            )}
          </>
        );

        const editPanelBeforeEditor =
          docEditable && draft.kind === 'report' ? (
            <details className="panel settings-panel report-builder-panel">
              <summary className="font-semibold cursor-pointer">Client report metrics builder</summary>
              <div className="mt-3">
                <ClientReport
                  key={'report-' + draft.id}
                  workspaceId={workspace.id}
                  documentId={draft.id}
                  currentText={draft.content}
                  disabled={pending || syncing || !online || conflict}
                  onDraft={(nextContent) => applyGeneratedText(draft.id, nextContent)}
                />
              </div>
            </details>
          ) : undefined;

        return (
          <>
            <DocumentReviewView
              ariaLabel={`${kinds[draft.kind]}: ${draft.title}`}
              title={draft.title}
              statusLabel={statusLabel}
              statusTone={statusTone}
              kindLabel={kinds[draft.kind]}
              showPaperHeader={true}
              content={draft.content}
              editMode={editorMode === 'edit'}
              canEdit={canEdit}
              isApproved={draft.status === 'approved'}
              isArchived={draft.archived}
              canApprove={workspace.role === 'owner' && canEdit}
              saving={savingDraft.current || pending}
              disabled={pending || syncing || !online || conflict}
              downloadingPdf={downloadingPdf}
              titleDisabled={pending || syncing || conflict}
              editorDisabled={pending || syncing || conflict}
              backLabel="Back"
              backAriaLabel="Back to All Documents"
              onBack={closeDocument}
              onChangeMode={(edit) => setEditorMode(edit ? 'edit' : 'preview')}
              onChangeTitle={(nextTitle) => editDocument({ ...draft, title: nextTitle })}
              onChangeContent={(nextMarkdown) => editDocument({ ...draft, content: nextMarkdown })}
              onSaveDraft={() => void saveDocumentStatus('draft')}
              onPrimaryAction={() => void saveDocumentStatus(primaryStatus)}
              onStartNewDraft={() => void saveDocumentStatus('draft')}
              onDownloadPdf={() => void handleDownloadPdf()}
              onOpenHistory={() => setHistoryOpen(true)}
              moreItems={moreItems}
              topBanners={topBanners}
              editPanelBeforeEditor={editPanelBeforeEditor}
              statusNotice={
                dirtyDraftId === draft.id && docEditable ? 'Unsaved changes in this tab. Click Save draft to store a new revision.' : ''
              }
              changedSnippets={changedSnippets}
              onClearChangedSnippets={() => setChangedSnippets([])}
              showAiBar={true}
              allowAi={allowGemini}
              aiPrompt={aiPrompt}
              onChangeAiPrompt={setAiPrompt}
              aiRefining={aiRefining}
              aiError={aiError}
              undoCount={aiUndoStack.length}
              onApplyAiRefine={() => void handleSavedDocAiRefine()}
              onUndoAiRefine={() => void handleSavedDocAiUndo()}
            />

            {historyOpen && (
              <Dialog
                title="Revision history"
                sheet
                className="dialog--drawer"
                fallbackFocus={main}
                onClose={() => setHistoryOpen(false)}
              >
                <DocumentHistory
                  key={'history-' + draft.id + ':' + draft.revision}
                  drawerMode
                  path={path + '/documents/' + draft.id + '/revisions'}
                  currentRevision={draft.revision}
                  onRestore={
                    canEdit && online && !syncing && !recoveryConflict && !draft.archived
                      ? (revision) =>
                          void run(async () => {
                            const restored = await api<Draft>(
                              path + '/documents/' + draft.id + '/revisions/' + revision + '/restore',
                              'POST',
                              { currentRevision: draft.revision },
                            );
                            setDraft(restored);
                            activeDraft.current = restored;
                            setDirtyDraftId(null);
                            setHistoryOpen(false);
                            setEditorMode('preview');
                            setMessage('Earlier revision restored as a draft.');
                            await loadWorkspace(workspace.id, workspace.documentPage);
                          })
                      : undefined
                  }
                />
              </Dialog>
            )}

            {saveTemplateOpen && (
              <SaveTemplateDialog
                key={'save-template-' + draft.id}
                title={draft.title}
                content={draft.content}
                onClose={() => setSaveTemplateOpen(false)}
                onSave={async (templateTitle, templateContent) => {
                  await api(path + '/templates', 'POST', {
                    documentId: draft.id,
                    title: templateTitle,
                    content: templateContent,
                  });
                  setMessage('Template saved.');
                }}
              />
            )}
          </>
        );
      })()}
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
  </>);
  if (workspace) return <WorkspaceShell current={page} workspace={workspace.name} detail={workspace.role}
    mobileMenuItems={mobileMenuItems}
    main={main} search={<WorkspaceSearch key={workspace.id} workspaceId={workspace.id} onDocument={openDocument} />} actions={headerActions} canCreate={canEdit}>{content}</WorkspaceShell>;
  if (!session) return <>
    <a className="skip-link" href="#account-content">Skip to content</a>
    <PublicHeader account="signin" theme={theme} changeTheme={changeTheme} />
    <main id="account-content" ref={main} tabIndex={-1} className="main-content launch-workspace auth-page">{content}</main>
  </>;
  return <main ref={main} tabIndex={-1} className="main-content launch-workspace">
    <header className="section-heading"><strong>{brand.name}</strong><div className="flex flex-wrap gap-2">{headerActions}</div></header>
    {content}
    <DataExportTools />
    <AccountTools onDeleted={() => {
      setAuthToken(null);
      clearOfflinePointer();
      setSession(null); setWorkspace(null); activeDraft.current = null; setDraft(null); setMemory(''); setMessage('Account deleted.');
    }} />
  </main>;
}
