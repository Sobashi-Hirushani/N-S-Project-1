import starterTemplates from '../config/starter-templates.json' with { type: 'json' };
import { documentKindLabels as kinds } from './guides';
import PublicHeader from './PublicHeader';
import { sitePath } from './site-path';
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Archive, ArchiveRestore, BookmarkPlus, Check, Copy, Files, Home, Trash2 } from 'lucide-react';
import { brand } from './brand';
import Billing from './Billing';
import ClientReport from './ClientReport';
import { DocumentHistory, SaveTemplateDialog, TemplateLibrary, TypeTemplatePicker } from './DocumentLibraryTools';
import type { Template } from './DocumentLibraryTools';
import DocumentReviewView from './DocumentReviewView';
import type { DocumentBadgeTone, DocumentMoreItem } from './DocumentReviewView';
import { computeChangedSnippets } from './document-refine';
import { api, ApiError, downloadAuthenticatedFile, setAuthToken } from './api';
import { shouldWarnBeforeUnload } from './form-recovery';
import { AccountTools, AiConnectionStatus, DataExportTools, MemoryProfiles, PrivacySettings, TeamTools } from './WorkspaceTools';
import { Button, Dialog, Input, Select, State, Toast } from './ui';
import { themes, useTheme } from './theme';
import WorkspaceSearch from './WorkspaceSearch';
import PasswordInput from './PasswordInput';
import TemplateFiller from './TemplateFiller';
import type { FilledDraftSavePayload } from './TemplateFiller';
import { createBlankTemplate, extractUnfilledPlaceholders } from './template-filler';
import { resolveDocumentSaveGate } from './save-gates';
import { WorkspaceShell } from './WorkspaceShell';
import { WorkspaceHelp, WorkspaceHome } from './WorkspaceHome';
import type { DocumentSummary } from './WorkspaceHome';

import { BarChart3, CheckSquare, FileText, FileType, GraduationCap, ShieldCheck } from 'lucide-react';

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

function createRoute(kind?: string | null, templateId?: string | null) {
  if (!kind) return '#create';
  if (!templateId) return `#create/${encodeURIComponent(kind)}`;
  return `#create/${encodeURIComponent(kind)}/${encodeURIComponent(templateId)}`;
}

function readCreateParams(): { kind: keyof typeof kinds | null; templateId: string | null } {
  const cleanHash = location.hash.slice(1);
  if (cleanHash === 'sop') return { kind: 'sop', templateId: null };
  if (cleanHash === 'reports') return { kind: 'report', templateId: null };
  const parts = cleanHash.split('/');
  if (parts[0] !== 'create') return { kind: null, templateId: null };
  const rawKind = parts[1] ? decodeURIComponent(parts[1]) : '';
  const validKind = Object.hasOwn(kinds, rawKind) ? (rawKind as keyof typeof kinds) : null;
  const rawTemplate = parts[2] ? decodeURIComponent(parts[2]) : null;
  return { kind: validKind, templateId: rawTemplate };
}

function readWorkspacePage(): WorkspacePage {
  const page = location.hash.slice(1).split('/', 1)[0];
  if (page === 'sop' || page === 'reports' || page === 'wizard') return 'create';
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

function cacheLocalDraft(key: string, draft: LocalDraft | null): boolean {
  try {
    if (draft) {
      sessionStorage.setItem(key, JSON.stringify(draft));
      sessionStorage.setItem(offlineActiveKey, key);
      return true;
    }
    sessionStorage.removeItem(key);
    if (sessionStorage.getItem(offlineActiveKey) === key) clearOfflinePointer();
    return true;
  } catch {
    return false;
  }
}

function clearAllLegacyWizardFlags() {
  try {
    for (let idx = sessionStorage.length - 1; idx >= 0; idx--) {
      const k = sessionStorage.key(idx);
      if (k && k.startsWith('scribeops.wizard:')) {
        sessionStorage.removeItem(k);
      }
    }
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
  const [blankSessionSeq, setBlankSessionSeq] = useState(0);
  const [failedTemplateId, setFailedTemplateId] = useState<string | null>(null);
  const [kind, setKind] = useState<keyof typeof kinds>(() => readCreateParams().kind ?? 'sop');
  const [summary, setSummary] = useState<{ workspaceId: string; counts: DocumentSummary } | null>(null);
  const [summaryFailed, setSummaryFailed] = useState(false);
  const [summaryRetry, setSummaryRetry] = useState(0);
  const [recentlyArchived, setRecentlyArchived] = useState<{ workspaceId: string; id: string; revision: number }>();
  const [justSavedTemplate, setJustSavedTemplate] = useState<Template | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const main = useRef<HTMLElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const routeChanged = useRef(false);
  const [session, setSession] = useState<Session | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceData | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [localNotice, setLocalNotice] = useState('');
  const [storageWarning, setStorageWarning] = useState('');
  const storageWarnedRef = useRef(false);
  const [offlineCopySaved, setOfflineCopySaved] = useState(false);
  const [templateUnsavedNoRecovery, setTemplateUnsavedNoRecovery] = useState(false);
  const [clientReportDirty, setClientReportDirty] = useState(false);
  const [pendingLeaveHash, setPendingLeaveHash] = useState<string | null>(null);
  const lastSafeHashRef = useRef(location.hash);
  const bypassLeaveGuardRef = useRef(false);
  const unsavedWithoutRecoveryRef = useRef(false);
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
  const [editorMode, setEditorMode] = useState<'edit' | 'preview'>('preview');
  const [copiedDocText, setCopiedDocText] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [saveTemplateOpen, setSaveTemplateOpen] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [placeholderWarning, setPlaceholderWarning] = useState<{
    action: 'pdf' | 'approve';
    placeholders: string[];
  } | null>(null);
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
      setPendingLeaveHash(null);
      setDirtyDraftId(null);
      setOfflineCopySaved(false);
      setTemplateUnsavedNoRecovery(false);
      setClientReportDirty(false);
      setMemoryDraft(null);
      setSession(null);
      setWorkspace(null);
      setDraft(null);
      setMemory('');
      setError('Your session expired. Sign in again to continue.');
    }
    function handleStorageSync(event: StorageEvent) {
      if (event.key === 'scribeops_auth_token' && !event.newValue) {
        clearOfflinePointer();
        setPendingLeaveHash(null);
        setDirtyDraftId(null);
        setOfflineCopySaved(false);
        setTemplateUnsavedNoRecovery(false);
        setClientReportDirty(false);
        setMemoryDraft(null);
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
    clearAllLegacyWizardFlags();
    if (location.hash === '#sop') {
      location.replace('#create/sop');
    } else if (location.hash === '#reports') {
      location.replace('#create/report');
    } else if (/^#wizard(?:\/|$)/i.test(location.hash)) {
      location.replace('#create');
    }

    function navigate() {
      if (location.hash === '#sop') {
        location.replace('#create/sop');
        return;
      }
      if (location.hash === '#reports') {
        location.replace('#create/report');
        return;
      }
      if (/^#wizard(?:\/|$)/i.test(location.hash)) {
        location.replace('#create');
        return;
      }

      if (!bypassLeaveGuardRef.current && unsavedWithoutRecoveryRef.current && location.hash !== lastSafeHashRef.current) {
        const requestedHash = location.hash;
        history.replaceState(null, '', location.pathname + location.search + lastSafeHashRef.current);
        setPendingLeaveHash(requestedHash);
        return;
      }
      bypassLeaveGuardRef.current = false;
      lastSafeHashRef.current = location.hash;

      routeChanged.current = true;
      setConfirmDelete(false);
      setHistoryOpen(false);
      setSaveTemplateOpen(false);
      setJustSavedTemplate(null);
      const nextPage = readWorkspacePage();
      setPage(nextPage);
      setRouteHash(location.hash);
      if (nextPage === 'create') {
        const params = readCreateParams();
        if (params.kind) setKind(params.kind);
        if (!params.templateId) setSelectedTemplate(null);
      } else {
        setSelectedTemplate(null);
        setTemplateUnsavedNoRecovery(false);
        setClientReportDirty(false);
      }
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
        if (!saved.content.trim()) setEditorMode('edit');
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
      setOfflineCopySaved(false);
      setTemplateUnsavedNoRecovery(false);
      setClientReportDirty(false);
      setMemoryDraft(null);
      setPendingLeaveHash(null);
      setSummary(null);
      setSelectedTemplate(null);
      setPage('overview');
      setRouteHash('');
      lastSafeHashRef.current = '';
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
  const createParams = page === 'create' ? readCreateParams() : { kind: null, templateId: null };
  const resolvedTemplate = (() => {
    if (page !== 'create' || !createParams.templateId) return null;
    const targetKind = createParams.kind ?? kind;
    const targetId = createParams.templateId;
    if (selectedTemplate && selectedTemplate.id === targetId && selectedTemplate.content !== undefined) {
      return selectedTemplate;
    }
    if (targetId === `blank-${targetKind}` || targetId.startsWith('blank-')) {
      return createBlankTemplate(targetKind, kinds[targetKind]);
    }
    return (starterTemplates as Template[]).find((item) => item.id === targetId) ?? null;
  })();

  useEffect(() => {
    if (!workspace?.id || page !== 'create' || !createParams.templateId || resolvedTemplate || failedTemplateId === createParams.templateId) {
      return;
    }
    const targetId = createParams.templateId;
    let active = true;
    const detailRequest = /^copy-[a-f0-9-]{36}$/i.test(targetId)
      ? api<Draft>(`/workspaces/${workspace.id}/documents/${targetId.slice(5)}`).then(doc => ({
          id: targetId, kind: doc.kind, title: ('Copy of ' + doc.title).slice(0, 160), content: doc.content,
        }))
      : api<Template>(`/workspaces/${workspace.id}/templates/${targetId}`);
    void detailRequest
      .then((detail) => {
        if (active) {
          setFailedTemplateId(null);
          setSelectedTemplate(detail);
        }
      })
      .catch(() => {
        if (active) setFailedTemplateId(targetId);
      });
    return () => {
      active = false;
    };
  }, [workspace?.id, page, createParams.kind, createParams.templateId, kind, resolvedTemplate, failedTemplateId]);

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
    const persisted = cacheLocalDraft(key, copy);
    setOfflineCopySaved(persisted);
    if (!persisted && !storageWarnedRef.current) {
      storageWarnedRef.current = true;
      setStorageWarning('Browser storage is full or disabled, so offline draft recovery is unavailable. Keep this tab open until you can save.');
    }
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
      setDirtyDraftId(null);
      setOfflineCopySaved(false);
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
    else setOfflineCopySaved(false);
  }

  function openTemplateForFill(item: Template) {
    const resolvedKind = (Object.hasOwn(kinds, item.kind) ? item.kind : 'sop') as keyof typeof kinds;
    if (item.id.startsWith('blank-')) {
      try {
        if (session?.email && workspace?.id) {
          const blankKey = `scribeops.filler.v2:${encodeURIComponent(session.email.toLowerCase())}:${workspace.id}:${item.id}`;
          sessionStorage.removeItem(blankKey);
          localStorage.removeItem(blankKey);
        }
        if (workspace?.id) {
          sessionStorage.removeItem(`scribeops.filler:${workspace.id}:${item.id}`);
        }
      } catch { /* ignore storage errors */ }
      setBlankSessionSeq((seq) => seq + 1);
    }
    setJustSavedTemplate(null);
    setKind(resolvedKind);
    setSelectedTemplate(item);
    location.hash = createRoute(resolvedKind, item.id);
  }

  function openDocument(id: string) {
    void run(async () => {
      const next = await api<Draft>(path + '/documents/' + id);
      const copy = workspace && session && canEdit && !next.archived && next.status !== 'approved'
        ? readLocalDraft(draftKey(session.email, workspace.id, id), id) : null;
      const recovered = copy ? { ...next, title: copy.title, content: copy.content } : null;
      const resolved = recovered ?? next;
      editedDocument.current = recovered;
      setDirtyDraftId(recovered ? next.id : null);
      setEditorMode(!resolved.content.trim() && canEdit ? 'edit' : 'preview');
      setCopiedDocText(false);
      setHistoryOpen(false);
      setSaveTemplateOpen(false);
      setJustSavedTemplate(null);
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

  function closeDocument(force = false) {
    if (!force && unsavedWithoutRecoveryRef.current) {
      setPendingLeaveHash('#documents');
      return;
    }
    bypassLeaveGuardRef.current = true;
    if (!remoteDraft && !recoveryConflict) clearOfflinePointer();
    setRemoteDraft(null);
    activeDraft.current = null;
    setDraft(null);
    setDirtyDraftId(null);
    setOfflineCopySaved(false);
    setClientReportDirty(false);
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

  async function saveDocumentStatus(status: 'draft' | 'needs-review' | 'approved', force = false) {
    if (!draft || !workspace || !navigator.onLine || savingDraft.current || syncing || conflict) return;
    if (!force) {
      const placeholders = status === 'approved' ? extractUnfilledPlaceholders(draft.content) : [];
      if (resolveDocumentSaveGate({ action: status, unfilledPlaceholders: placeholders }) === 'unfilled') {
        setPlaceholderWarning({ action: 'approve', placeholders });
        return;
      }
    }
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
    if (!providerAvailable) {
      setAiError("AI isn't set up on this server. Edit directly using the Edit tab above.");
      return;
    }
    setAiRefining(true);
    setAiError('');
    const previous = draft.content;
    try {
      const result = await api<{ content: string }>(path + '/drafting', 'POST', {
        useAi: true,
        refineInstruction: prompt,
        currentContent: previous,
      });
      const refined = result.content;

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

  async function handleDownloadPdf(force = false) {
    if (!draft || downloadingPdf) return;
    if (!force) {
      const placeholders = extractUnfilledPlaceholders(draft.content);
      if (resolveDocumentSaveGate({ action: 'pdf', unfilledPlaceholders: placeholders }) === 'unfilled') {
        setPlaceholderWarning({ action: 'pdf', placeholders });
        return;
      }
    }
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
              setPendingLeaveHash(null);
              setDirtyDraftId(null);
              setOfflineCopySaved(false);
              setTemplateUnsavedNoRecovery(false);
              setClientReportDirty(false);
              setMemoryDraft(null);
              setPage('overview');
              setRouteHash('');
              lastSafeHashRef.current = '';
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
              setPendingLeaveHash(null);
              setDirtyDraftId(null);
              setOfflineCopySaved(false);
              setTemplateUnsavedNoRecovery(false);
              setClientReportDirty(false);
              setMemoryDraft(null);
              setPage('overview');
              setRouteHash('');
              lastSafeHashRef.current = '';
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
  const baselineMemory = serializeStructuredMemory(parseStructuredMemory(memory));
  const serializedMemory = serializeStructuredMemory(memoryFields);
  const memoryDirty = Boolean(
    workspace &&
      memoryDraft &&
      memoryDraft.base === memory &&
      serializedMemory !== baselineMemory,
  );
  const workspaceUnsavedWithoutRecovery = shouldWarnBeforeUnload({
    hasUnsavedChanges: Boolean(dirtyDraftId || memoryDirty || clientReportDirty),
    hasRecoveryCopy: Boolean(dirtyDraftId && offlineCopySaved && !memoryDirty && !clientReportDirty),
  });
  const anyUnsavedWithoutRecovery = workspaceUnsavedWithoutRecovery || templateUnsavedNoRecovery;
  unsavedWithoutRecoveryRef.current = anyUnsavedWithoutRecovery;

  useEffect(() => {
    if (!workspaceUnsavedWithoutRecovery) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [workspaceUnsavedWithoutRecovery]);

  const handleTemplateRecoveryStatusChange = useCallback(
    ({ hasUnsavedChanges, hasRecoveryCopy }: { hasUnsavedChanges: boolean; hasRecoveryCopy: boolean }) => {
      setTemplateUnsavedNoRecovery(shouldWarnBeforeUnload({ hasUnsavedChanges, hasRecoveryCopy }));
    },
    [],
  );

  const handleClientReportDirtyChange = useCallback((dirty: boolean) => {
    setClientReportDirty(dirty);
  }, []);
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
      {justSavedTemplate && (
        <div role="status" className="status-banner status-banner--success flex flex-wrap items-center justify-between gap-2 mb-3">
          <span>Template “{justSavedTemplate.title}” saved to My templates.</span>
          <div className="flex flex-wrap gap-2">
            <Button
              tone="primary"
              onClick={() => openTemplateForFill(justSavedTemplate)}
            >
              Use template
            </Button>
            <a
              className="button button--neutral"
              href="#templates"
              onClick={() => setJustSavedTemplate(null)}
            >
              View My templates
            </a>
          </div>
        </div>
      )}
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
            setDirtyDraftId(null); setOfflineCopySaved(false); setTemplateUnsavedNoRecovery(false); setClientReportDirty(false); setMemoryDraft(null);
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
          const targetHash = createRoute(nextKind);
          if (location.hash === targetHash) {
            if (unsavedWithoutRecoveryRef.current) {
              setPendingLeaveHash(targetHash);
            } else {
              lastSafeHashRef.current = targetHash;
              setRouteHash(targetHash);
              setPage('create');
            }
          } else {
            location.hash = targetHash;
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
                  setMemoryDraft(null);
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
        setDirtyDraftId(null); setOfflineCopySaved(false); setTemplateUnsavedNoRecovery(false); setClientReportDirty(false); setMemoryDraft(null);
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
        {workspace.role === 'owner' && <AiConnectionStatus workspaceId={workspace.id} />}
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
        canEdit={canEdit} onSelect={openTemplateForFill} />}
      {page === 'create' && (canEdit ? (
        createParams.templateId ? (
          !resolvedTemplate ? (
            failedTemplateId === createParams.templateId ? <State kind="error" title="This template could not be opened.">
              <Button onClick={() => setFailedTemplateId(null)}>Try again</Button>
              <a className="text-link" href={createRoute(createParams.kind ?? kind)}>Back to templates</a>
            </State> : <State kind="loading" title="Loading template…" />
          ) : (
            <TemplateFiller
              key={`${session?.email}:${workspace.id}:${resolvedTemplate.id}:${resolvedTemplate.id.startsWith('blank-') ? blankSessionSeq : 'tpl'}`}
              workspaceId={workspace.id}
              accountEmail={session?.email ?? ''}
              template={resolvedTemplate}
              canApprove={workspace.role === 'owner'}
              allowGemini={allowGemini}
              aiAvailable={aiAvailable && providerAvailable}
              disabled={pending || syncing || !online}
              onBack={() => {
                const targetKind = (Object.hasOwn(kinds, resolvedTemplate.kind) ? resolvedTemplate.kind : kind) as keyof typeof kinds;
                bypassLeaveGuardRef.current = true;
                setTemplateUnsavedNoRecovery(false);
                unsavedWithoutRecoveryRef.current = false;
                setSelectedTemplate(null);
                location.hash = createRoute(targetKind);
              }}
              onSaveDocument={async (payload: FilledDraftSavePayload) => {
                const savedDoc = await api<Draft>(
                  path + '/documents',
                  'POST',
                  {
                    kind: payload.kind,
                    title: payload.title,
                    initialContent: payload.content,
                    status: payload.status,
                    ...(payload.reportPayload ? { reportPayload: payload.reportPayload } : {}),
                  },
                  { headers: { 'Idempotency-Key': payload.idempotencyKey } },
                );
                await loadWorkspace(workspace.id, workspace.documentPage);
                setSummary(null);
                setSummaryRetry((c) => c + 1);
                editedDocument.current = null;
                setRemoteDraft(null);
                setRecoveryConflict(false);
                setLocalNotice('');
                setDirtyDraftId(null);
                setOfflineCopySaved(false);
                setTemplateUnsavedNoRecovery(false);
                unsavedWithoutRecoveryRef.current = false;
                bypassLeaveGuardRef.current = true;
                setSelectedTemplate(null);
                activeDraft.current = savedDoc;
                setDraft(savedDoc);
                setEditorMode('preview');
                location.hash = documentRoute(savedDoc.id);
                if (payload.downloadPdf && savedDoc.status === 'approved') {
                  try {
                    await downloadAuthenticatedFile(path + '/documents/' + savedDoc.id + '/pdf', 'approved-document.pdf');
                    setMessage('Approved and exported branded PDF.');
                  } catch (pdfProblem) {
                    setError(
                      pdfProblem instanceof ApiError
                        ? pdfProblem.message
                        : 'Document approved and saved, but the PDF download failed. Use Download approved PDF below.',
                    );
                  }
                } else {
                  setMessage(
                    savedDoc.status === 'approved'
                      ? 'Document approved and saved.'
                      : 'Filled draft saved for review.',
                  );
                }
              }}
              onRecoveryStatusChange={handleTemplateRecoveryStatusChange}
            />
          )
        ) : createParams.kind ? (
          <TypeTemplatePicker
            key={`picker-${workspace.id}-${createParams.kind}`}
            workspaceId={workspace.id}
            kind={createParams.kind}
            onBack={() => {
              setSelectedTemplate(null);
              location.hash = 'create';
            }}
            onSelect={openTemplateForFill}
          />
        ) : (
          <form
            className="workspace-page-stack panel settings-panel creation-form"
            onSubmit={(event) => {
              event.preventDefault();
              setSelectedTemplate(null);
              location.hash = createRoute(kind);
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--line)]">
              <p className="muted m-0">Pick a document type, choose a template or blank page, and fill only the details you need.</p>
              <a className="button button--neutral" href="#templates">Browse templates</a>
            </div>
            <fieldset>
              <legend>Document type</legend>
              <div className="document-type-big-grid">
                {(Object.entries(kinds) as [keyof typeof kinds, string][]).map(([key, label]) => {
                  const Icon = kindIcons[key];
                  const checked = kind === key;
                  return (
                    <label key={key} className={checked ? 'document-card document-card--selected' : 'document-card'}>
                      <input
                        type="radio"
                        name="kind"
                        value={key}
                        checked={checked}
                        aria-describedby={`kind-desc-${key}`}
                        onChange={() => setKind(key)}
                      />
                      <span className="document-card-icon" aria-hidden="true"><Icon size={22} /></span>
                      <div className="document-card-copy">
                        <strong>{label}</strong>
                        <span id={`kind-desc-${key}`}>{kindDescriptions[key]}</span>
                      </div>
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <div>
              <Button type="submit" tone="primary" disabled={pending}>
                Create
              </Button>
            </div>
          </form>
        )
      ) : <State kind="empty" title="Document creation requires editor access">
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
      {(() => {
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
                  onSelect: () => openTemplateForFill({
                    id: 'copy-' + draft.id,
                    kind: draft.kind,
                    title: ('Copy of ' + draft.title).slice(0, 160),
                    content: draft.content,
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
            {storageWarning && (
              <div role="alert" className="status-banner status-banner--warning flex flex-wrap items-center justify-between gap-2">
                <span>{storageWarning}</span>
                <Button tone="quiet" onClick={() => setStorageWarning('')}>
                  Dismiss
                </Button>
              </div>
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
                  onDraft={(nextContent) => editDocument({ ...draft, content: nextContent })}
                  onDirtyChange={handleClientReportDirtyChange}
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
              onBack={() => closeDocument()}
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
                  const createdTemplate = await api<{ id: string; title: string; kind: string }>(
                    path + '/templates',
                    'POST',
                    {
                      documentId: draft.id,
                      title: templateTitle,
                      content: templateContent,
                    },
                  );
                  setJustSavedTemplate({
                    id: createdTemplate.id,
                    title: createdTemplate.title || templateTitle,
                    kind: createdTemplate.kind || draft.kind,
                    content: templateContent,
                  });
                  setMessage('Template saved to My templates.');
                }}
              />
            )}

            {placeholderWarning && (
              <Dialog
                title="Unfilled placeholders detected"
                fallbackFocus={main}
                onClose={() => setPlaceholderWarning(null)}
              >
                <p>
                  This document contains {placeholderWarning.placeholders.length} unfilled{' '}
                  {placeholderWarning.placeholders.length === 1 ? 'placeholder' : 'placeholders'}:{' '}
                  {placeholderWarning.placeholders.join(', ')}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    onClick={() => {
                      if (docEditable) setEditorMode('edit');
                      setPlaceholderWarning(null);
                    }}
                  >
                    Review document
                  </Button>
                  <Button
                    tone="primary"
                    onClick={() => {
                      const action = placeholderWarning.action;
                      setPlaceholderWarning(null);
                      if (action === 'pdf') {
                        void handleDownloadPdf(true);
                      } else {
                        void saveDocumentStatus('approved', true);
                      }
                    }}
                  >
                    {placeholderWarning.action === 'pdf' ? 'Export PDF anyway' : 'Approve anyway'}
                  </Button>
                </div>
              </Dialog>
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
            closeDocument(true);
            await loadWorkspace(workspace.id, workspace.documentPage);
          })}>{readOnly || draft.archived ? 'Permanently delete document' : 'Move to Archived'}</Button>
        </div>
      </Dialog>}
      </div>}
      </>}
      {pendingLeaveHash && (
        <Dialog title="Leave with unsaved changes?" fallbackFocus={main} onClose={() => setPendingLeaveHash(null)}>
          <p>
            You have unsaved changes without a browser recovery copy. Leaving now will discard them.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button tone="primary" onClick={() => setPendingLeaveHash(null)}>
              Stay and keep editing
            </Button>
            <Button
              onClick={() => {
                const targetHash = pendingLeaveHash;
                setPendingLeaveHash(null);
                bypassLeaveGuardRef.current = true;
                unsavedWithoutRecoveryRef.current = false;
                setTemplateUnsavedNoRecovery(false);
                setClientReportDirty(false);
                setDirtyDraftId(null);
                setOfflineCopySaved(false);
                setMemoryDraft(null);
                editedDocument.current = null;
                if (targetHash === '#documents' && draft && editorVisible) {
                  closeDocument(true);
                } else if (location.hash === targetHash) {
                  lastSafeHashRef.current = targetHash;
                  setRouteHash(targetHash);
                  setPage(readWorkspacePage());
                } else {
                  location.hash = targetHash;
                }
              }}
            >
              Discard and leave
            </Button>
          </div>
        </Dialog>
      )}
    </div>}
  </>);
  if (workspace) return <WorkspaceShell current={page} workspace={workspace.name} detail={workspace.role}
    mobileMenuItems={mobileMenuItems}
    main={main} search={<WorkspaceSearch key={workspace.id} workspaceId={workspace.id} onDocument={openDocument} onSelectTemplate={openTemplateForFill} />} actions={headerActions} canCreate={canEdit}>{content}</WorkspaceShell>;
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
