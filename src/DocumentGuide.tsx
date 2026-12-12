import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  ChefHat,
  Database,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api, ApiError } from './api';
import { applyRefinementText, computeChangedSnippets } from './document-refine';
import DocumentReviewView from './DocumentReviewView';
import { documentKindLabels, maxGuideFieldLength } from './guides';
import { maxSelectedProfiles, profileScope } from './memory-fields';
import type { MemoryProfile } from './memory-fields';
import { KIND_PRESETS, synthesizeDocument } from './sop-generator';
import type { DocumentPreset } from './sop-generator';
import { Button, Dialog } from './ui';

type Progress = { fields: Record<string, string>; step: number; revision: number };

const DEPARTMENT_TAGS = [
  'Operations',
  'Client Success',
  'Engineering',
  'Customer Support',
];

const ROLE_TAGS = [
  'All Team Members',
  'Team Leads',
  'Specialists',
];

function cleanInitialSubject(title?: string): string {
  const trimmed = title?.trim() ?? '';
  if (!trimmed || ['Untitled SOP', ...Object.values(documentKindLabels).map(label => 'Untitled ' + label)].some(title => title.toLowerCase() === trimmed.toLowerCase())) return '';
  return trimmed;
}

function formatPromptStep(raw: string): string {
  let s = raw.trim();
  s = s.replace(/^[-*•\d.)\s]+/, '').replace(/^and\s+/i, '').trim();
  if (!s) return '';
  s = s.charAt(0).toUpperCase() + s.slice(1);
  s = s.replace(/[,;]+$/, '');
  if (!/[.!?]$/.test(s)) s += '.';
  return s;
}

function parseStepsFromPrompt(
  prompt: string,
  subject: string,
  department = '',
  role = '',
  memoryGuidance = '',
): string[] {
  const cleanPrompt = prompt.trim();
  if (!cleanPrompt) return [];

  const lines = cleanPrompt
    .split('\n')
    .map((line) => line.replace(/^\s*(?:\d+[.)]|[-*•])\s*/, '').trim())
    .filter((line) => line.length > 0);

  if (lines.length >= 2) {
    return lines.map((l) => formatPromptStep(l));
  }

  const rawSteps: string[] = [];
  const sentences = cleanPrompt
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const sentence of sentences) {
    const match = sentence.match(
      /(?:include|including|includes|involve|involves|covers?|featuring|consists? of)\s+(.+)/i,
    );
    const textToAnalyze = match ? match[1] : sentence;

    if (textToAnalyze.includes(',') || /\b(?:and|then)\b/i.test(textToAnalyze)) {
      const parts = textToAnalyze
        .split(/,\s*(?:and\s+)?|\s+and\s+|\s*;\s*|\s+then\s+/i)
        .map((p) => p.trim())
        .filter((p) => p.length >= 3 && !/^(?:e\.g|etc|also|additionally)$/i.test(p));

      if (parts.length >= 2) {
        for (const part of parts) {
          rawSteps.push(formatPromptStep(part));
        }
        continue;
      }
    }

    if (textToAnalyze.length > 8 && !/^(?:we need|we want|this is a|please|create a)\b/i.test(textToAnalyze)) {
      rawSteps.push(formatPromptStep(textToAnalyze));
    }
  }

  const unique = Array.from(new Set(rawSteps)).filter(Boolean);

  if (unique.length >= 2) {
    const hasFinal = unique.some((s) => /check|review|sign-off|approve|closure|verify|audit|handover/i.test(s));
    if (!hasFinal) {
      const finalRole = role ? `${role}` : department ? `${department} team` : 'team lead';
      const guidanceNote = memoryGuidance.trim() ? ' and log compliance records' : '';
      unique.push(`Conduct final quality review${guidanceNote} and record sign-off with ${finalRole}.`);
    }
    return unique;
  }

  if (unique.length === 1) {
    const single = unique[0].replace(/[.!?]$/, '');
    return [
      `Review initial requirements and prepare prerequisites for ${subject || 'this procedure'}.`,
      `${single}.`,
      `Document outcomes and log updates in ${department || 'operations'} workflow records.`,
      `Verify completion and obtain final sign-off.`,
    ];
  }

  return [];
}

function autoGrowTextarea(el: HTMLTextAreaElement | null) {
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${Math.max(el.scrollHeight, 38)}px`;
}

function parseProcedureSteps(raw?: string): string[] {
  if (!raw?.trim()) return [];
  return raw
    .split('\n')
    .map((line) => line.replace(/^\s*(?:\d+[.)]|[-*•])\s*/, '').trim())
    .filter(Boolean);
}

function serializeProcedureSteps(steps: string[]): string {
  return steps
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s, idx) => `${idx + 1}. ${s}`)
    .join('\n');
}

function truncateGuideField(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length <= maxGuideFieldLength) return trimmed;
  return trimmed.slice(0, maxGuideFieldLength).trimEnd();
}

export type WizardDraft = {
  id: string;
  title: string;
  kind: string;
  content: string;
  revision: number;
  status: 'draft' | 'needs-review' | 'approved';
  archived: boolean;
};

export default function DocumentGuide({
  workspaceId,
  documentId,
  kind,
  documentTitle,
  draftRevision,
  draftStatus,
  currentText,
  disabled,
  canApprove,
  onDraft,
  onSyncDraft,
  onWriteManually,
  onComplete,
}: {
  workspaceId: string;
  documentId: string;
  kind: string;
  documentTitle?: string;
  draftRevision?: number;
  draftStatus?: 'draft' | 'needs-review' | 'approved';
  currentText: string;
  disabled: boolean;
  canApprove?: boolean;
  onDraft: (value: string) => void;
  onSyncDraft?: (next: WizardDraft) => void;
  onWriteManually?: () => void;
  onComplete?: (next: WizardDraft, status: 'draft' | 'needs-review' | 'approved') => void;
}) {
  const kindLabel = documentKindLabels[kind as keyof typeof documentKindLabels] ?? 'Document';
  const wizardLabel = kind === 'sop' ? 'SOP' : kindLabel.toLowerCase();
  const untitled = 'Untitled ' + wizardLabel;
  const toggleId = useId();
  const [step, setStep] = useState<number>(0);
  const [loaded, setLoaded] = useState(false);
  const [guideRevision, setGuideRevision] = useState(0);
  const [fields, setFields] = useState<Record<string, string>>(() => {
    const prefilled = cleanInitialSubject(documentTitle);
    return prefilled ? { subject: prefilled } : ({} as Record<string, string>);
  });
  const [stepsList, setStepsList] = useState<string[]>([]);
  const [composedForSubject, setComposedForSubject] = useState<string>('');
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(null);
  const [allTemplatesOpen, setAllTemplatesOpen] = useState(false);

  // Business Memory toggle (OFF by default) + privacy setting
  const [useBusinessMemory, setUseBusinessMemory] = useState(false);
  const [profiles, setProfiles] = useState<MemoryProfile[]>([]);
  const [selectedProfiles, setSelectedProfiles] = useState<string[]>([]);
  const [guidancePreview, setGuidancePreview] = useState<string>('');
  const [guidanceLoading, setGuidanceLoading] = useState(false);
  const [guidanceError, setGuidanceError] = useState('');

  // Generation & privacy states
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationError, setGenerationError] = useState('');
  const [aiAvailable, setAiAvailable] = useState(false);
  const [allowGemini, setAllowGemini] = useState(true);
  const [providerAvailable, setProviderAvailable] = useState(false);

  // Step 3 states
  const [draftContent, setDraftContent] = useState(currentText);
  const [draftTitle, setDraftTitle] = useState(cleanInitialSubject(documentTitle) || untitled);
  const [editMode, setEditMode] = useState(false);
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [changedSnippets, setChangedSnippets] = useState<string[]>([]);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiRefining, setAiRefining] = useState(false);
  const [aiError, setAiError] = useState('');
  const [saving, setSaving] = useState(false);
  const [statusNotice, setStatusNotice] = useState('');
  const [errorNotice, setErrorNotice] = useState('');
  const [completedBanner, setCompletedBanner] = useState('');

  const docRevisionRef = useRef<number>(draftRevision ?? 0);
  const guideRevisionRef = useRef<number>(guideRevision);
  const autoComposedEditedRef = useRef(false);
  const newStepInputRef = useRef<HTMLTextAreaElement>(null);
  const promptTextareaRef = useRef<HTMLTextAreaElement>(null);
  const autoSaveTimerRef = useRef<number | null>(null);
  const initialTitleRef = useRef(documentTitle ?? '');
  const initialContentRef = useRef(currentText);

  useEffect(() => {
    initialTitleRef.current = documentTitle ?? '';
  }, [documentTitle]);

  useEffect(() => {
    initialContentRef.current = currentText;
  }, [currentText]);

  useEffect(() => {
    if (typeof draftRevision === 'number') {
      docRevisionRef.current = draftRevision;
    }
  }, [draftRevision]);

  useEffect(() => {
    guideRevisionRef.current = guideRevision;
  }, [guideRevision]);

  const guidePath = `/workspaces/${workspaceId}/documents/${documentId}/guide`;
  const docPath = `/workspaces/${workspaceId}/documents/${documentId}`;
  const allPresets = KIND_PRESETS[kind] ?? KIND_PRESETS.sop;
  const visibleTemplates = allPresets.slice(0, 3);
  const hasMoreTemplates = allPresets.length > visibleTemplates.length;

  useEffect(() => {
    if (step === 2) {
      document.querySelectorAll<HTMLTextAreaElement>('.sop-step-textarea').forEach((ta) => {
        autoGrowTextarea(ta);
      });
    } else if (step === 0 && promptTextareaRef.current) {
      autoGrowTextarea(promptTextareaRef.current);
    }
  }, [step, stepsList, fields.prompt]);

  useEffect(() => {
    let active = true;
    void api<Progress>(guidePath)
      .then((saved) => {
        if (!active) return;
        guideRevisionRef.current = saved.revision;
        setGuideRevision(saved.revision);

        const startTitle = cleanInitialSubject(initialTitleRef.current);
        const startContent = initialContentRef.current;
        const savedSubject = cleanInitialSubject(saved.fields.subject);
        const initialSubject = savedSubject || startTitle || '';
        const mergedFields = {
          ...saved.fields,
          ...(initialSubject ? { subject: initialSubject } : { subject: '' }),
        };
        setFields(mergedFields);
        setDraftTitle(initialSubject || startTitle || untitled);

        const matched = allPresets.find((p) => p.title === initialSubject);
        if (matched) {
          setSelectedPresetId(matched.id);
        }

        const restoredSteps = parseProcedureSteps(saved.fields.procedure);
        if (restoredSteps.length > 0) {
          setStepsList(restoredSteps);
          setComposedForSubject(initialSubject);
          autoComposedEditedRef.current = typeof saved.step === 'number' && saved.step >= 2;
        }

        if (startContent.trim()) {
          setDraftContent(startContent);
        }

        // Restore step accurately: Step 3 (Screen 4: Review and approve) is kept on refresh!
        const restoredStep =
          typeof saved.step === 'number' && saved.step >= 0 && saved.step <= 3
            ? saved.step
            : startContent.trim()
              ? 3
              : 0;
        setStep(restoredStep);
        setLoaded(true);
      })
      .catch(() => {
        if (!active) return;
        setLoaded(true);
      });

    void api<{ ai: boolean; allowGemini?: boolean; providerAvailable?: boolean }>(`/workspaces/${workspaceId}/drafting`)
      .then((res) => {
        if (!active) return;
        setAiAvailable(Boolean(res.ai));
        setAllowGemini(res.allowGemini !== false);
        setProviderAvailable(Boolean(res.providerAvailable));
      })
      .catch(() => {
        if (!active) return;
        setAiAvailable(false);
        setProviderAvailable(false);
      });

    void api<MemoryProfile[]>(`/workspaces/${workspaceId}/profiles`)
      .then((list) => {
        if (active) setProfiles(list.filter((item) => item.type !== 'client'));
      })
      .catch(() => {
        if (active) setProfiles([]);
      });

    return () => {
      active = false;
    };
  }, [guidePath, workspaceId, allPresets, untitled]);

  useEffect(() => {
    if (!useBusinessMemory) return;
    let active = true;
    void api<{ memory: string }>(`/workspaces/${workspaceId}/drafting/guidance`, 'POST', {
      useMemory: true,
      profileIds: selectedProfiles,
    })
      .then((result) => {
        if (!active) return;
        setGuidancePreview(result.memory);
        setGuidanceError('');
        setGuidanceLoading(false);
      })
      .catch((problem) => {
        if (!active) return;
        setGuidanceError(problem instanceof Error ? problem.message : 'Business Memory could not be loaded.');
        setGuidanceLoading(false);
      });
    return () => {
      active = false;
    };
  }, [useBusinessMemory, selectedProfiles, workspaceId]);

  const persistGuide = useCallback(
    async (targetStep: number, nextFields: Record<string, string>, stepsSnapshot = stepsList) => {
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }

      const procedureText = serializeProcedureSteps(stepsSnapshot);
      const cleanSubject = nextFields.subject?.trim() || cleanInitialSubject(initialTitleRef.current);
      if (!cleanSubject && !procedureText) return null;

      const sanitized: Record<string, string> = {
        ...nextFields,
        ...(cleanSubject ? { subject: truncateGuideField(cleanSubject) } : {}),
        purpose: truncateGuideField(
          nextFields.purpose || `Standardize the workflow for ${cleanSubject || 'this procedure'}.`,
        ),
      };
      if (procedureText) {
        sanitized.procedure = truncateGuideField(procedureText);
      }

      const payloadFields = Object.fromEntries(
        Object.entries(sanitized)
          .filter(([, val]) => typeof val === 'string' && val.trim().length > 0)
          .map(([k, val]) => [k, truncateGuideField(val)]),
      );

      const sendSave = async (revision: number) =>
        api<Progress>(guidePath, 'PUT', {
          fields: payloadFields,
          step: Math.min(Math.max(targetStep, 0), 3),
          revision,
        });

      try {
        const saved = await sendSave(guideRevisionRef.current);
        guideRevisionRef.current = saved.revision;
        setGuideRevision(saved.revision);
        return saved;
      } catch (problem) {
        if (problem instanceof ApiError && problem.status === 409) {
          const latest = await api<Progress>(guidePath);
          guideRevisionRef.current = latest.revision;
          const retried = await sendSave(latest.revision);
          guideRevisionRef.current = retried.revision;
          setGuideRevision(retried.revision);
          return retried;
        }
        throw problem;
      }
    },
    [guidePath, stepsList],
  );

  const persistDocumentContent = useCallback(
    async (
      nextTitle: string,
      nextContent: string,
      status: 'draft' | 'needs-review' | 'approved' = draftStatus ?? 'draft',
    ) => {
      const cleanTitle = (nextTitle.trim() || fields.subject?.trim() || untitled).slice(0, 160);
      const saved = await api<WizardDraft>(docPath, 'PUT', {
        title: cleanTitle,
        content: nextContent,
        revision: docRevisionRef.current,
        status,
      });
      docRevisionRef.current = saved.revision;
      onSyncDraft?.(saved);
      return saved;
    },
    [docPath, draftStatus, fields.subject, onSyncDraft, untitled],
  );

  useEffect(() => {
    if (!loaded || isGenerating) return;
    if (!fields.subject?.trim() && stepsList.length === 0) return;

    autoSaveTimerRef.current = window.setTimeout(() => {
      autoSaveTimerRef.current = null;
      void persistGuide(step, fields, stepsList).catch(() => {
        /* Explicit buttons surface errors; background auto-save stays quiet. */
      });
    }, 800);

    return () => {
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, [fields, stepsList, step, loaded, isGenerating, persistGuide]);

  function composeStepsFromStep1(
    subjectVal: string,
    deptVal = fields.department || '',
    roleVal = fields.experience || '',
    promptVal = fields.prompt || '',
    memoryVal = guidancePreview || '',
  ) {
    if (allowGemini && promptVal.trim()) {
      const promptSteps = parseStepsFromPrompt(promptVal, subjectVal, deptVal, roleVal, memoryVal);
      if (promptSteps.length > 0) {
        return promptSteps;
      }
    }

    const synthesized = synthesizeDocument({
      kind,
      subject: subjectVal.trim() || kindLabel,
      department: deptVal,
      experience: roleVal,
      roles: fields.roles,
      customInstructions: useBusinessMemory ? memoryVal : '',
    });
    const parsed = parseProcedureSteps(synthesized.fields.procedure);
    return parsed.length > 0
      ? parsed
      : [
          'Review inputs and confirm scope before starting.',
          'Complete each core task following team standards.',
          'Verify final quality checklist before sign-off.',
        ];
  }

  function handleSelectPreset(preset: DocumentPreset) {
    setSelectedPresetId(preset.id);
    const updatedFields: Record<string, string> = {
      ...fields,
      subject: preset.title,
      department: preset.department,
      roles: preset.roles,
      experience: preset.experience,
      purpose: preset.purpose,
      scope: preset.scope,
      prerequisites: preset.prerequisites,
      resources: preset.resources,
      decisions: preset.decisions,
      exceptions: preset.exceptions,
      quality: preset.quality,
      governance: preset.governance,
      approval: preset.approval,
    };
    const nextSteps = parseProcedureSteps(preset.procedure);
    setFields(updatedFields);
    setDraftTitle(preset.title);
    setStepsList(nextSteps);
    setComposedForSubject(preset.title);
    autoComposedEditedRef.current = false;
    setAllTemplatesOpen(false);
    setErrorNotice('');
  }

  async function handleStep1Next() {
    const subjectVal = fields.subject?.trim() || '';
    if (!subjectVal || disabled) return;
    setErrorNotice('');

    let nextSteps = stepsList;
    if (nextSteps.length === 0 || (!autoComposedEditedRef.current && composedForSubject !== subjectVal)) {
      nextSteps = composeStepsFromStep1(
        subjectVal,
        fields.department,
        fields.experience,
        fields.prompt,
        guidancePreview,
      );
      setStepsList(nextSteps);
      setComposedForSubject(subjectVal);
      autoComposedEditedRef.current = false;
    }

    setStep(1);
    try {
      await persistGuide(1, fields, nextSteps);
    } catch {
      /* Preserve local navigation if offline/transient. */
    }
  }

  async function handleStep2Next() {
    setErrorNotice('');
    let nextSteps = stepsList;
    const subjectVal = fields.subject?.trim() || kindLabel;
    if (nextSteps.length === 0 || !autoComposedEditedRef.current) {
      nextSteps = composeStepsFromStep1(
        subjectVal,
        fields.department,
        fields.experience,
        fields.prompt,
        guidancePreview,
      );
      setStepsList(nextSteps);
      setComposedForSubject(subjectVal);
    }
    setStep(2);
    try {
      await persistGuide(2, fields, nextSteps);
    } catch {
      /* preserve navigation */
    }
  }

  async function handleStepBack(target: number) {
    setErrorNotice('');
    setStatusNotice('');
    setGenerationError('');
    setAiError('');
    setStep(target);
    try {
      await persistGuide(target, fields, stepsList);
    } catch {
      /* Keep navigation responsive and preserve edits. */
    }
  }

  function updateStepText(index: number, value: string) {
    autoComposedEditedRef.current = true;
    setStepsList((prev) => prev.map((item, idx) => (idx === index ? value : item)));
  }

  function addProcedureStep() {
    autoComposedEditedRef.current = true;
    setStepsList((prev) => [...prev, '']);
    window.setTimeout(() => {
      if (newStepInputRef.current) {
        newStepInputRef.current.focus();
        autoGrowTextarea(newStepInputRef.current);
      }
    }, 20);
  }

  function deleteProcedureStep(index: number) {
    if (stepsList.length <= 1) return;
    autoComposedEditedRef.current = true;
    setStepsList((prev) => prev.filter((_, idx) => idx !== index));
  }

  function moveProcedureStep(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= stepsList.length) return;
    autoComposedEditedRef.current = true;
    setStepsList((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  }

  async function handleCreateSop() {
    const cleanSteps = stepsList.map((s) => s.trim()).filter(Boolean);
    if (!cleanSteps.length || disabled) return;

    const cleanSubject = fields.subject?.trim() || cleanInitialSubject(documentTitle) || kindLabel;
    const procedureText = serializeProcedureSteps(cleanSteps);

    setIsGenerating(true);
    setGenerationError('');
    setErrorNotice('');
    setStatusNotice('');
    setAiError('');

    try {
      await persistGuide(2, fields, cleanSteps);

      let finalMarkdown = '';
      if (allowGemini && aiAvailable) {
        const guidancePayload = useBusinessMemory
          ? {
              useMemory: true,
              profileIds: selectedProfiles,
              ...(guidancePreview ? { guidancePreview } : {}),
            }
          : {};
        const aiResult = await api<{ content: string }>(`/workspaces/${workspaceId}/drafting`, 'POST', {
          documentId,
          useAi: true,
          ...guidancePayload,
        });
        finalMarkdown = aiResult.content;
      } else {
        const res = synthesizeDocument({
          kind,
          subject: cleanSubject,
          department: fields.department || 'Operations',
          experience: fields.experience || 'All Team Members',
          roles: fields.roles || (fields.experience ? `${fields.experience} (Responsible)` : undefined),
          purpose: fields.purpose,
          scope: fields.scope,
          prerequisites: fields.prerequisites,
          resources: fields.resources,
          procedure: procedureText,
          decisions: fields.decisions,
          exceptions: fields.exceptions,
          quality: fields.quality,
          governance: fields.governance,
          approval: fields.approval,
          customInstructions: useBusinessMemory ? guidancePreview : '',
        });
        finalMarkdown = res.markdown;
      }

      const savedDoc = await persistDocumentContent(cleanSubject, finalMarkdown, 'draft');
      setDraftTitle(savedDoc.title);
      setDraftContent(savedDoc.content);
      setUndoStack([]);
      setChangedSnippets([]);
      setEditMode(false);
      setStep(3);
      await persistGuide(3, fields, cleanSteps);
    } catch (problem) {
      const msg =
        problem instanceof ApiError
          ? problem.message
          : problem instanceof Error
            ? problem.message
            : 'Could not generate this draft right now. Check your details and try again.';
      setGenerationError(msg);
    } finally {
      setIsGenerating(false);
    }
  }

  async function handleAiRefine() {
    const prompt = aiPrompt.trim();
    if (!prompt || aiRefining || disabled) return;
    if (!allowGemini) {
      setAiError('AI editing is turned off in Settings > Privacy and AI drafting.');
      return;
    }

    setAiRefining(true);
    setAiError('');
    setErrorNotice('');
    setStatusNotice('');

    const previous = draftContent;
    try {
      let refined = '';
      if (aiAvailable && providerAvailable) {
        const guidancePayload = useBusinessMemory
          ? {
              useMemory: true,
              profileIds: selectedProfiles,
              ...(guidancePreview ? { guidancePreview } : {}),
            }
          : {};
        const result = await api<{ content: string }>(`/workspaces/${workspaceId}/drafting`, 'POST', {
          useAi: true,
          refineInstruction: prompt,
          currentContent: previous,
          ...guidancePayload,
        });
        refined = result.content;
      } else {
        refined = applyRefinementText(previous, prompt);
      }

      if (refined.length > 16000) {
        setAiError('This document is near the 16,000-character limit. Shorten it before adding more.');
        return;
      }

      const diffs = computeChangedSnippets(previous, refined);
      setUndoStack((prev) => [...prev, previous]);
      setChangedSnippets(diffs);
      setDraftContent(refined);
      setAiPrompt('');
      onDraft(refined);

      const savedDoc = await persistDocumentContent(draftTitle, refined, 'draft');
      setDraftContent(savedDoc.content);
      setStatusNotice('Edit applied and saved. Changed text is highlighted below.');
    } catch (problem) {
      setAiError(problem instanceof ApiError ? problem.message : 'Could not apply AI edit. Your document text is unchanged.');
    } finally {
      setAiRefining(false);
    }
  }

  async function handleUndoRefine() {
    if (undoStack.length === 0 || saving || disabled) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setChangedSnippets([]);
    setDraftContent(previous);
    onDraft(previous);
    setAiError('');
    setErrorNotice('');
    try {
      await persistDocumentContent(draftTitle, previous, 'draft');
      setStatusNotice('Reverted last AI edit.');
    } catch {
      setStatusNotice('Reverted last AI edit.');
    }
  }

  async function handleSaveStep3(status: 'draft' | 'needs-review' | 'approved') {
    if (saving || disabled || !draftContent.trim()) return;
    setSaving(true);
    setErrorNotice('');
    setStatusNotice('');
    try {
      const savedDoc = await persistDocumentContent(draftTitle, draftContent, status);
      if (status === 'draft') {
        setStatusNotice('Draft saved.');
      } else {
        setCompletedBanner(
          status === 'approved'
            ? 'Document approved. Opening your Document Library…'
            : 'Sent for review! Opening your Document Library…',
        );
        onComplete?.(savedDoc, status);
      }
    } catch (problem) {
      setErrorNotice(problem instanceof ApiError ? problem.message : 'Could not save document. Try again.');
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    function handleWizardKeys(event: KeyboardEvent) {
      if (document.querySelector('dialog[open]') || isGenerating || saving) return;
      const ctrlEnter = (event.ctrlKey || event.metaKey) && event.key === 'Enter';
      const altRight = event.altKey && event.key === 'ArrowRight';
      const altLeft = event.altKey && event.key === 'ArrowLeft';

      if (altLeft && step > 0) {
        event.preventDefault();
        void handleStepBack(step - 1);
        return;
      }

      if (ctrlEnter || altRight) {
        if (step === 0 && fields.subject?.trim()) {
          event.preventDefault();
          void handleStep1Next();
        } else if (step === 1 && stepsList.some((s) => s.trim())) {
          event.preventDefault();
          void handleCreateSop();
        }
      }
    }

    window.addEventListener('keydown', handleWizardKeys);
    return () => window.removeEventListener('keydown', handleWizardKeys);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, fields, stepsList, isGenerating, saving]);

  const stepTitles = ['Describe', 'Department & Role', 'Check steps', 'Review and approve'] as const;

  if (completedBanner) {
    return (
      <section className="panel sop-wizard-shell sop-wizard-state" aria-live="polite">
        <div className="sop-wizard-status-icon">
          <CheckCircle2 size={32} aria-hidden="true" />
        </div>
        <h2>{completedBanner}</h2>
        <p className="muted">Your document is saved in the library.</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button
            tone="primary"
            onClick={() => {
              location.hash = 'documents';
            }}
          >
            Open Document Library
          </Button>
        </div>
      </section>
    );
  }

  if (isGenerating) {
    return (
      <section className="panel sop-wizard-shell sop-wizard-state" aria-live="polite" aria-busy="true">
        <div className="sop-wizard-cooking-icon">
          <ChefHat size={34} aria-hidden="true" />
        </div>
        <h2>Creating your {wizardLabel}…</h2>
        <p className="muted">Formatting your procedure steps, roles, and quality checks.</p>
        <div className="cook-progress-bar-bg w-full max-w-[18rem]">
          <div className="cook-progress-bar-fill w-3/4 animate-pulse" />
        </div>
      </section>
    );
  }

  /* =====================================================================
     SCREEN 4 (STEP 3): FULL-PAGE NATURAL SCROLL DOCUMENT REVIEW & EDIT VIEW
     ===================================================================== */
  if (step === 3) {
    const primaryStatus = canApprove ? 'approved' : 'needs-review';
    return (
      <DocumentReviewView
        ariaLabel={`Step 4: Review and approve ${wizardLabel}`}
        kindLabel={kindLabel}
        title={draftTitle || untitled}
        statusLabel="Draft"
        statusTone="draft"
        content={draftContent}
        editMode={editMode}
        canEdit={true}
        canApprove={Boolean(canApprove)}
        saving={saving}
        disabled={disabled}
        backAriaLabel="Back to steps"
        onBack={() => void handleStepBack(2)}
        onChangeMode={setEditMode}
        onChangeTitle={setDraftTitle}
        onChangeContent={(nextMarkdown) => {
          setDraftContent(nextMarkdown);
          onDraft(nextMarkdown);
        }}
        onSaveDraft={() => void handleSaveStep3('draft')}
        onPrimaryAction={() => void handleSaveStep3(primaryStatus)}
        errorNotice={errorNotice}
        statusNotice={statusNotice}
        changedSnippets={changedSnippets}
        onClearChangedSnippets={() => setChangedSnippets([])}
        showAiBar={true}
        allowAi={allowGemini}
        aiPrompt={aiPrompt}
        onChangeAiPrompt={setAiPrompt}
        aiRefining={aiRefining}
        aiError={aiError}
        undoCount={undoStack.length}
        onApplyAiRefine={() => void handleAiRefine()}
        onUndoAiRefine={() => void handleUndoRefine()}
        moreItems={
          onWriteManually
            ? [
                {
                  key: 'manual',
                  label: 'Exit wizard to editor',
                  onSelect: onWriteManually,
                },
              ]
            : []
        }
      />
    );
  }

  /* =====================================================================
     SCREENS 1, 2, 3: VIEWPORT-FITTED WIZARD SHELL
     ===================================================================== */
  return (
    <section className="panel sop-wizard-shell" aria-label={`Guided ${wizardLabel} creation`}>
      <header className="sop-wizard-header">
        <div className="sop-wizard-header-top">
          <div>
            <span className="sop-wizard-step-label">
              Step {step + 1} of 4 · {stepTitles[step]}
            </span>
            <h2 className="sop-wizard-title">
              {step === 0 ? 'Describe your process' : step === 1 ? 'Department and role' : 'Check and adjust steps'}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {step === 0 && onWriteManually && (
              <Button tone="quiet" onClick={onWriteManually} className="sop-manual-link">
                Write manually
              </Button>
            )}
            <Button
              tone="quiet"
              onClick={() => {
                location.hash = 'documents';
              }}
              aria-label="Exit wizard"
            >
              Exit
            </Button>
          </div>
        </div>

        <div
          className="sop-wizard-progress"
          role="progressbar"
          aria-valuemin={1}
          aria-valuemax={4}
          aria-valuenow={step + 1}
          aria-label="Wizard progress"
        >
          {[0, 1, 2, 3].map((idx) => (
            <span
              key={idx}
              className={`sop-wizard-progress-seg ${
                idx < step ? 'sop-wizard-progress-seg--done' : idx === step ? 'sop-wizard-progress-seg--active' : ''
              }`}
            />
          ))}
        </div>
      </header>

      <div className="sop-wizard-body">
        {generationError && (
          <div role="alert" className="status-banner status-banner--error sop-wizard-error">
            <div className="grid gap-1">
              <strong>Could not create {wizardLabel}</strong>
              <span>{generationError}</span>
            </div>
            <Button tone="primary" onClick={() => void handleCreateSop()} disabled={disabled}>
              Try again
            </Button>
          </div>
        )}

        {errorNotice && (
          <p role="alert" className="status-banner status-banner--error text-sm font-semibold">
            {errorNotice}
          </p>
        )}

        {/* SCREEN 1 (STEP 0): DESCRIBE */}
        {step === 0 && (
          <div className="sop-step-content m3-fade-slide-up">
            <label className="field">
              <span>Process name (required)</span>
              <input
                type="text"
                value={fields.subject || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedPresetId(null);
                  setComposedForSubject('');
                  autoComposedEditedRef.current = false;
                  setFields((prev) => ({ ...prev, subject: val }));
                  setDraftTitle(val || untitled);
                }}
                placeholder="e.g. Weekly client onboarding checklist"
                maxLength={maxGuideFieldLength}
                required
              />
            </label>

            <label className="field sop-prompt-field">
              <div className="flex items-center justify-between">
                <span>Describe what you need (optional)</span>
                {!allowGemini && (
                  <span className="text-xs text-[var(--muted)] font-normal">
                    AI drafting is off — prompt won't be used
                  </span>
                )}
              </div>
              <textarea
                ref={promptTextareaRef}
                className="sop-prompt-textarea"
                rows={2}
                value={fields.prompt || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  setComposedForSubject('');
                  autoComposedEditedRef.current = false;
                  setFields((prev) => ({ ...prev, prompt: val }));
                  autoGrowTextarea(e.target);
                }}
                placeholder="e.g. We onboard marketing clients. Include a contract check, access setup and a kickoff call."
                maxLength={maxGuideFieldLength}
              />
              {!allowGemini && (
                <p className="status-banner status-banner--info text-xs m-0" role="status">
                  AI drafting is turned off in Settings. This prompt won't be used; standard local templates will be used instead.
                </p>
              )}
            </label>

            <div className="sop-step-block">
              <div className="sop-step-block-head">
                <span className="sop-field-label">Quick templates</span>
                {hasMoreTemplates && (
                  <Button tone="quiet" onClick={() => setAllTemplatesOpen(true)}>
                    See all
                  </Button>
                )}
              </div>
              <div className="sop-template-row">
                {visibleTemplates.map((preset) => {
                  const selected = selectedPresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={`quick-tap-chip ${selected ? 'quick-tap-chip--active' : ''}`}
                      onClick={() => handleSelectPreset(preset)}
                    >
                      <Sparkles size={15} aria-hidden="true" />
                      <span>{preset.title}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Business Memory Toggle (OFF by default) */}
            <div className="sop-memory-card">
              <div className="sop-memory-head">
                <label htmlFor={toggleId} className="sop-memory-switch-label">
                  <Database size={16} aria-hidden="true" />
                  <span>Use business memory</span>
                </label>
                <input
                  id={toggleId}
                  type="checkbox"
                  role="switch"
                  className="sop-memory-switch"
                  checked={useBusinessMemory}
                  disabled={disabled}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setUseBusinessMemory(checked);
                    if (!checked) {
                      setGuidancePreview('');
                      setGuidanceError('');
                      setGuidanceLoading(false);
                    } else {
                      setGuidanceLoading(true);
                      setGuidanceError('');
                    }
                  }}
                />
              </div>
              <p className="muted text-xs m-0">
                {useBusinessMemory
                  ? 'Review which notes will be included before creating your draft.'
                  : 'Off by default. Turn on to include team guidance or saved profiles.'}
              </p>

              {useBusinessMemory && (
                <div className="sop-memory-body">
                  {profiles.length > 0 && (
                    <div className="sop-memory-profiles">
                      <span className="sop-field-label text-xs">Optional profiles (up to {maxSelectedProfiles})</span>
                      <div className="quick-tap-grid">
                        {profiles.map((profile) => {
                          const active = selectedProfiles.includes(profile.id);
                          const limitDisabled = !active && selectedProfiles.length >= maxSelectedProfiles;
                          return (
                            <button
                              key={profile.id}
                              type="button"
                              disabled={limitDisabled || disabled}
                              className={`quick-tap-chip ${active ? 'quick-tap-chip--active' : ''}`}
                              onClick={() =>
                                setSelectedProfiles((prev) =>
                                  prev.includes(profile.id)
                                    ? prev.filter((id) => id !== profile.id)
                                    : [...prev, profile.id],
                                )
                              }
                            >
                              <span>{profile.label}</span>
                              <small className="opacity-75">· {profileScope[profile.type]}</small>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="sop-memory-preview-box" aria-live="polite">
                    <strong className="text-xs">What will be sent</strong>
                    {guidanceLoading ? (
                      <p className="muted text-xs m-0">Loading saved Business Memory…</p>
                    ) : guidanceError ? (
                      <p role="alert" className="text-xs text-[var(--danger-ink)] m-0">
                        {guidanceError}
                      </p>
                    ) : (
                      <pre className="sop-memory-preview-text">
                        {guidancePreview.trim() || 'No workspace notes or profiles saved yet. Visit Business Memory to add guidance.'}
                      </pre>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* SCREEN 2 (STEP 1): DEPARTMENT & ROLE TAGS */}
        {step === 1 && (
          <div className="sop-step-content m3-fade-slide-up">
            <p className="muted text-sm m-0">
              Select department and role tags to tailor your procedure steps, or skip to use defaults.
            </p>

            <div className="sop-two-col">
              <div className="sop-step-block">
                <span className="sop-field-label">Department (optional)</span>
                <div className="quick-tap-grid">
                  {DEPARTMENT_TAGS.map((dept) => (
                    <button
                      key={dept}
                      type="button"
                      className={`quick-tap-chip ${fields.department === dept ? 'quick-tap-chip--active' : ''}`}
                      onClick={() =>
                        setFields((prev) => ({ ...prev, department: prev.department === dept ? '' : dept }))
                      }
                    >
                      {dept}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  aria-label="Custom department"
                  value={fields.department || ''}
                  onChange={(e) => setFields((prev) => ({ ...prev, department: e.target.value }))}
                  placeholder="Or type a department..."
                  maxLength={maxGuideFieldLength}
                />
              </div>

              <div className="sop-step-block">
                <span className="sop-field-label">Who follows this? (optional)</span>
                <div className="quick-tap-grid">
                  {ROLE_TAGS.map((role) => (
                    <button
                      key={role}
                      type="button"
                      className={`quick-tap-chip ${fields.experience === role ? 'quick-tap-chip--active' : ''}`}
                      onClick={() =>
                        setFields((prev) => ({
                          ...prev,
                          experience: prev.experience === role ? '' : role,
                          roles: prev.experience === role ? '' : `${role} (Responsible)`,
                        }))
                      }
                    >
                      {role}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  aria-label="Custom role"
                  value={fields.experience || ''}
                  onChange={(e) =>
                    setFields((prev) => ({
                      ...prev,
                      experience: e.target.value,
                      roles: e.target.value ? `${e.target.value} (Responsible)` : '',
                    }))
                  }
                  placeholder="Or type a role..."
                  maxLength={maxGuideFieldLength}
                />
              </div>
            </div>
          </div>
        )}

        {/* SCREEN 3 (STEP 2): CHECK STEPS */}
        {step === 2 && (
          <div className="sop-step-content m3-fade-slide-up">
            {!allowGemini && (
              <p className="status-banner text-xs m-0" role="status">
                AI drafting is off in Privacy Settings. Your draft will be created locally using structured templates.
              </p>
            )}

            <div className="sop-step-block-head">
              <p className="muted text-sm m-0">
                Review the steps for <strong>{fields.subject || 'your ' + wizardLabel}</strong>. Edit, reorder, or add steps below.
              </p>
              <Button
                tone="quiet"
                onClick={() => {
                  const recomposed = composeStepsFromStep1(
                    fields.subject || kindLabel,
                    fields.department,
                    fields.experience,
                    fields.prompt,
                    guidancePreview,
                  );
                  setStepsList(recomposed);
                  autoComposedEditedRef.current = false;
                }}
              >
                <RotateCcw size={15} aria-hidden="true" />
                <span>Re-compose</span>
              </Button>
            </div>

            <ol className="sop-steps-editor" aria-label="Procedure steps">
              {stepsList.map((text, idx) => (
                <li key={idx} className="sop-step-item">
                  <span className="sop-step-num" aria-hidden="true">
                    {idx + 1}
                  </span>
                  <textarea
                    ref={idx === stepsList.length - 1 ? newStepInputRef : undefined}
                    className="sop-step-textarea"
                    rows={1}
                    aria-label={`Step ${idx + 1}`}
                    value={text}
                    onChange={(e) => {
                      updateStepText(idx, e.target.value);
                      autoGrowTextarea(e.target);
                    }}
                    placeholder={`Describe step ${idx + 1}...`}
                    maxLength={280}
                  />
                  <div className="sop-step-controls">
                    <Button
                      tone="quiet"
                      aria-label={`Move step ${idx + 1} up`}
                      disabled={idx === 0}
                      onClick={() => moveProcedureStep(idx, -1)}
                    >
                      <ArrowUp size={16} aria-hidden="true" />
                    </Button>
                    <Button
                      tone="quiet"
                      aria-label={`Move step ${idx + 1} down`}
                      disabled={idx === stepsList.length - 1}
                      onClick={() => moveProcedureStep(idx, 1)}
                    >
                      <ArrowDown size={16} aria-hidden="true" />
                    </Button>
                    <Button
                      tone="quiet"
                      aria-label={`Delete step ${idx + 1}`}
                      disabled={stepsList.length <= 1}
                      onClick={() => deleteProcedureStep(idx)}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </Button>
                  </div>
                </li>
              ))}
            </ol>

            <div>
              <Button tone="neutral" onClick={addProcedureStep}>
                <Plus size={16} aria-hidden="true" />
                <span>Add step</span>
              </Button>
            </div>
          </div>
        )}
      </div>

      <footer className="sop-wizard-footer">
        <div className="sop-wizard-footer-left">
          {step > 0 && (
            <Button
              tone="neutral"
              onClick={() => void handleStepBack(step - 1)}
              disabled={saving || isGenerating}
            >
              <ArrowLeft size={16} aria-hidden="true" />
              <span>Back</span>
            </Button>
          )}
        </div>

        <div className="sop-wizard-footer-right">
          {step === 0 && (
            <Button
              tone="primary"
              onClick={() => void handleStep1Next()}
              disabled={!fields.subject?.trim() || disabled}
            >
              <span>Next</span>
              <ArrowRight size={16} aria-hidden="true" />
            </Button>
          )}

          {step === 1 && (
            <>
              <Button tone="quiet" onClick={() => void handleStep2Next()} disabled={disabled}>
                Skip
              </Button>
              <Button tone="primary" onClick={() => void handleStep2Next()} disabled={disabled}>
                <span>Next</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Button>
            </>
          )}

          {step === 2 && (
            <Button
              tone="primary"
              onClick={() => void handleCreateSop()}
              disabled={!stepsList.some((s) => s.trim()) || disabled || isGenerating}
            >
              <span>Create {wizardLabel}</span>
              <ArrowRight size={16} aria-hidden="true" />
            </Button>
          )}
        </div>
      </footer>

      {allTemplatesOpen && (
        <Dialog title="Choose a template" onClose={() => setAllTemplatesOpen(false)}>
          <div className="sop-template-modal-list">
            {allPresets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`sop-template-modal-item ${
                  selectedPresetId === preset.id ? 'sop-template-modal-item--active' : ''
                }`}
                onClick={() => handleSelectPreset(preset)}
              >
                <strong>{preset.title}</strong>
                <span>{preset.department}</span>
              </button>
            ))}
          </div>
        </Dialog>
      )}
    </section>
  );
}
