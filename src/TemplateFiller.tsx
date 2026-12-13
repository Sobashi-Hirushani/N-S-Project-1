import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Download,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import commercial from '../config/commercial.json';
import { api, ApiError } from './api';
import DocumentPreviewRenderer from './DocumentPreviewRenderer';
import { documentKindLabels } from './guides';
import type { MemoryProfile } from './memory-fields';
import {
  buildValidServerReportPayload,
  computeReportComparisons,
  downloadSampleReportCsv,
  formatComputedDelta,
  getDefaultReportDates,
  isValidDecimalInput,
  MAX_REPORT_METRICS,
  QUICK_METRIC_PRESETS,
} from './report-metrics';
import type { ClientReportPayload, ReportMetricRow } from './report-metrics';
import { sitePath } from './site-path';
import {
  extractTemplateFields,
  extractUnfilledPlaceholders,
  isAiFillableField,
  isBlankTemplate,
  renderFilledTemplate,
} from './template-filler';
import type {
  FieldSource,
  FillableTemplateInput,
  TemplateFieldDef,
} from './template-filler';
import { Toast, Button, Select } from './ui';

export type FilledDraftSavePayload = {
  kind: string;
  title: string;
  content: string;
  status: 'draft' | 'needs-review' | 'approved';
  downloadPdf?: boolean;
  reportPayload?: ClientReportPayload | null;
};

type FillTemplateResponse = {
  filledFields: Record<string, string>;
  fieldSources: Record<string, FieldSource>;
  content: string;
};

type ImportResult = {
  metrics: { metric: string; unit?: string; total: string }[];
};

const EMPTY_METRIC_ROW: ReportMetricRow = { metric: '', unit: '', current: '', previous: '' };

export default function TemplateFiller({
  workspaceId,
  accountEmail,
  template,
  canApprove,
  allowGemini,
  aiAvailable,
  disabled,
  backLabel = 'Back to templates',
  onBack,
  onSaveDocument,
}: {
  workspaceId: string;
  accountEmail: string;
  template: FillableTemplateInput;
  canApprove: boolean;
  allowGemini: boolean;
  aiAvailable: boolean;
  disabled: boolean;
  backLabel?: string;
  onBack: () => void;
  onSaveDocument: (payload: FilledDraftSavePayload) => Promise<void>;
}) {
  const isBlank = isBlankTemplate(template);
  const isReport = template.kind === 'report';
  const fields = useMemo(() => extractTemplateFields(template), [template]);
  const primaryFields = useMemo(() => (isBlank ? [] : fields.slice(0, 2)), [fields, isBlank]);
  const extraFields = useMemo(() => (isBlank ? fields : fields.slice(2)), [fields, isBlank]);

  const kindLabel =
    documentKindLabels[template.kind as keyof typeof documentKindLabels] ??
    template.kind.replaceAll('-', ' ');

  const storageKey = `scribeops.filler.v2:${encodeURIComponent(accountEmail.toLowerCase())}:${workspaceId}:${template.id}`;
  const legacyKey = `scribeops.filler:${workspaceId}:${template.id}`;
  const lastPublished = useRef<string | null>(null);
  const initialDefaults = useMemo(() => {
    const fallbackTitle = isBlank ? '' : template.title;
    try {
      const raw = sessionStorage.getItem(storageKey) ?? localStorage.getItem(storageKey) ?? sessionStorage.getItem(legacyKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return {
            docTitle: typeof parsed.docTitle === 'string' ? parsed.docTitle : fallbackTitle,
            values: parsed.values && typeof parsed.values === 'object' ? (parsed.values as Record<string, string>) : {},
            sources: parsed.sources && typeof parsed.sources === 'object' ? (parsed.sources as Record<string, FieldSource>) : {},
            selectedClientId: typeof parsed.selectedClientId === 'string' ? parsed.selectedClientId : '',
            requirements: typeof parsed.requirements === 'string' ? parsed.requirements : '',
            reportMetrics: Array.isArray(parsed.reportMetrics) && parsed.reportMetrics.length > 0
              ? (parsed.reportMetrics as ReportMetricRow[])
              : isReport ? [{ ...EMPTY_METRIC_ROW }] : [],
            reportSource: typeof parsed.reportSource === 'string' ? parsed.reportSource : 'Analytics Dashboard',
            reportPeriodStart: typeof parsed.reportPeriodStart === 'string' ? parsed.reportPeriodStart : getDefaultReportDates().period.start,
            reportPeriodEnd: typeof parsed.reportPeriodEnd === 'string' ? parsed.reportPeriodEnd : getDefaultReportDates().period.end,
          };
        }
      }
    } catch { /* ignore storage errors */ }
    const dates = getDefaultReportDates();
    return {
      docTitle: fallbackTitle,
      values: {} as Record<string, string>,
      sources: {} as Record<string, FieldSource>,
      requirements: '',
      selectedClientId: '',
      reportMetrics: isReport ? [{ ...EMPTY_METRIC_ROW }] : [],
      reportSource: 'Analytics Dashboard',
      reportPeriodStart: dates.period.start,
      reportPeriodEnd: dates.period.end,
    };
  }, [storageKey, legacyKey, template.title, isBlank, isReport]);

  const [docTitle, setDocTitle] = useState(initialDefaults.docTitle);
  const [values, setValues] = useState<Record<string, string>>(initialDefaults.values);
  const [sources, setSources] = useState<Record<string, FieldSource>>(initialDefaults.sources);
  const [requirements, setRequirements] = useState(initialDefaults.requirements);
  const [useMemory, setUseMemory] = useState(false);
  const previewHeading = useRef<HTMLHeadingElement>(null);
  const formPanel = useRef<HTMLDivElement>(null);
  const [moreOpen, setMoreOpen] = useState(false);

  // Report metrics state (only active when kind === 'report')
  const [reportMetrics, setReportMetrics] = useState<ReportMetricRow[]>(initialDefaults.reportMetrics);
  const [reportSource, setReportSource] = useState(initialDefaults.reportSource);
  const [reportPeriodStart, setReportPeriodStart] = useState(initialDefaults.reportPeriodStart);
  const [reportPeriodEnd, setReportPeriodEnd] = useState(initialDefaults.reportPeriodEnd);
  const [importTarget, setImportTarget] = useState<'current' | 'previous'>('current');
  const [importMapping, setImportMapping] = useState('');
  const [importingFile, setImportingFile] = useState(false);
  const [uploadMb, setUploadMb] = useState(commercial.uploadMegabytes);

  const [profiles, setProfiles] = useState<MemoryProfile[]>([]);
  const [selectedClientId, setSelectedClientId] = useState(initialDefaults.selectedClientId);

  const [fillingAi, setFillingAi] = useState(false);
  const [savingAction, setSavingAction] = useState<'draft' | 'pdf' | null>(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const [uncheckedAiKeys, setUncheckedAiKeys] = useState<string[]>(() =>
    Object.entries(initialDefaults.sources)
      .filter(([, src]) => src === 'ai')
      .map(([k]) => k),
  );
  const [quickCheck, setQuickCheck] = useState<'draft' | 'pdf' | null>(null);
  const [unfilledWarning, setUnfilledWarning] = useState<{ mode: 'draft' | 'pdf'; placeholders: string[] } | null>(null);
  const [focusKeyAfterExpand, setFocusKeyAfterExpand] = useState<string | null>(null);

  const fieldRefs = useRef<Record<string, HTMLInputElement | HTMLTextAreaElement | null>>({});
  const csvFileInputRef = useRef<HTMLInputElement>(null);
  const titleInputId = useId();
  const reqInputId = useId();
  const moreDetailsId = useId();
  const importTargetId = useId();
  const importMappingId = useId();
  const reportSourceId = useId();
  const reportStartId = useId();
  const reportEndId = useId();

  useEffect(() => {
    if (!statusMessage) return;
    const timer = window.setTimeout(() => setStatusMessage(''), 5000);
    return () => window.clearTimeout(timer);
  }, [statusMessage]);

  useEffect(() => {
    for (const field of formPanel.current?.querySelectorAll('textarea') ?? []) {
      field.style.height = 'auto';
      field.style.height = `${field.scrollHeight + field.offsetHeight - field.clientHeight}px`;
    }
  }, [values, requirements, moreOpen]);

  const recoverableForm = JSON.stringify({
    docTitle, values, sources, requirements, reportMetrics, reportSource, reportPeriodStart, reportPeriodEnd, selectedClientId,
  });
  const initialForm = useRef(recoverableForm);
  useEffect(() => {
    if (recoverableForm === initialForm.current && lastPublished.current === null) return;
    try {
      sessionStorage.setItem(storageKey, recoverableForm);
      sessionStorage.removeItem(legacyKey);
    } catch { /* Tab storage can be unavailable. */ }
    try {
      localStorage.setItem(storageKey, recoverableForm);
      lastPublished.current = recoverableForm;
    } catch { /* This tab still retains its own copy when possible. */ }
  }, [storageKey, legacyKey, recoverableForm]);

  useEffect(() => {
    let active = true;
    void api<MemoryProfile[]>(`/workspaces/${workspaceId}/profiles`)
      .then((list) => {
        if (active) setProfiles(list);
      })
      .catch(() => {
        if (active) setProfiles([]);
      });
    if (isReport) {
      void api<{ megabytes: number }>(`/workspaces/${workspaceId}/reports/import-limits`)
        .then((res) => {
          if (active && typeof res.megabytes === 'number') setUploadMb(res.megabytes);
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [workspaceId, isReport]);

  useEffect(() => {
    if (!focusKeyAfterExpand) return;
    const target = fieldRefs.current[focusKeyAfterExpand];
    if (target) {
      target.focus();
      setFocusKeyAfterExpand(null);
    }
  }, [focusKeyAfterExpand, moreOpen]);

  const clientProfiles = useMemo(
    () => profiles.filter((p) => p.type === 'client'),
    [profiles],
  );

  const activeMetricRows = useMemo(
    () => reportMetrics.filter((r) => r.metric.trim() || r.current.trim() || r.previous.trim()),
    [reportMetrics],
  );

  const computedComparisons = useMemo(
    () => computeReportComparisons(reportMetrics),
    [reportMetrics],
  );

  const effectiveDocTitle = useMemo(
    () => docTitle.trim() || template.title,
    [docTitle, template.title],
  );

  const liveMarkdown = useMemo(
    () =>
      renderFilledTemplate(template, values, fields, {
        highlightBlanks: true,
        docTitle: effectiveDocTitle,
        requirements,
        reportMetrics: isReport ? activeMetricRows : undefined,
      }),
    [template, values, fields, effectiveDocTitle, requirements, isReport, activeMetricRows],
  );

  const finalSaveMarkdown = useMemo(
    () =>
      renderFilledTemplate(template, values, fields, {
        highlightBlanks: false,
        docTitle: effectiveDocTitle,
        requirements,
        reportMetrics: isReport ? activeMetricRows : undefined,
      }),
    [template, values, fields, effectiveDocTitle, requirements, isReport, activeMetricRows],
  );

  function clearSavedDraftState() {
    try {
      sessionStorage.removeItem(storageKey);
      sessionStorage.removeItem(legacyKey);
      if (localStorage.getItem(storageKey) === recoverableForm) localStorage.removeItem(storageKey);
    } catch { /* ignore */ }
  }



  function handleFieldChange(key: string, nextValue: string) {
    setValues((prev) => ({ ...prev, [key]: nextValue }));
    setSources((prev) => {
      const next = { ...prev };
      if (nextValue.trim()) next[key] = 'user';
      else delete next[key];
      return next;
    });
    setUncheckedAiKeys((prev) => {
      const next = prev.filter((item) => item !== key);
      if (next.length === 0) setQuickCheck(null);
      return next;
    });
  }

  function handleClientSelect(clientId: string) {
    setSelectedClientId(clientId);
    const chosen = clientProfiles.find((c) => c.id === clientId);
    if (!chosen) return;
    const clientField = fields.find((f) =>
      ['clientName', 'clientScope', 'clientAccounts'].includes(f.key),
    );
    if (clientField) {
      handleFieldChange(clientField.key, chosen.label);
    }
    if (isBlank && !docTitle.trim()) {
      setDocTitle(`${chosen.label} ${kindLabel}`.slice(0, 160));
    } else if (!isBlank && !docTitle.includes(chosen.label)) {
      setDocTitle(`${template.title} — ${chosen.label}`.slice(0, 160));
    }
  }

  function updateMetricRow(index: number, patch: Partial<ReportMetricRow>) {
    setReportMetrics((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row)),
    );
  }

  function addMetricRow(preset?: { metric: string; unit: string }) {
    if (preset) {
      const emptyIdx = reportMetrics.findIndex(
        (r) => !r.metric.trim() && !r.unit.trim() && !r.current.trim() && !r.previous.trim(),
      );
      if (emptyIdx >= 0) {
        updateMetricRow(emptyIdx, preset);
        return;
      }
    }
    if (reportMetrics.length >= MAX_REPORT_METRICS) return;
    setReportMetrics((prev) => [...prev, { ...EMPTY_METRIC_ROW, ...preset }]);
  }

  function removeMetricRow(index: number) {
    setReportMetrics((prev) => {
      if (prev.length <= 1) return [{ ...EMPTY_METRIC_ROW }];
      return prev.filter((_, idx) => idx !== index);
    });
  }

  async function handleImportMetricsFile(file: File | null) {
    if (!file || importingFile || disabled) return;
    setErrorMessage('');
    setStatusMessage('');

    const format = file.name.split('.').pop()?.toLowerCase();
    if (!format || !['csv', 'xlsx', 'pdf'].includes(format) || file.size > uploadMb * 1024 * 1024) {
      setErrorMessage(`Choose a CSV, XLSX, or text PDF file up to ${uploadMb} MB.`);
      return;
    }
    if (importMapping && format !== 'csv') {
      setErrorMessage('Google Analytics and Search Console presets require a CSV file.');
      return;
    }

    setImportingFile(true);
    try {
      const query = importMapping ? `?${new URLSearchParams({ mapping: importMapping })}` : '';
      const response = await fetch(
        sitePath(`/api/workspaces/${workspaceId}/reports/import/${format}${query}`),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: file,
        },
      );
      const parsed = await response.json();
      if (!response.ok) {
        throw new Error(parsed.error ?? 'The report file could not be imported.');
      }

      const imported = (parsed as ImportResult).metrics ?? [];
      const merged = reportMetrics
        .filter((r) => r.metric.trim() || r.unit.trim() || r.current.trim() || r.previous.trim())
        .map((r) => ({ ...r }));

      for (const entry of imported) {
        const idx = merged.findIndex(
          (item) =>
            item.metric.trim().normalize('NFKC').toLowerCase() ===
            entry.metric.normalize('NFKC').toLowerCase(),
        );
        const existing = merged[idx];
        if (existing && entry.unit && existing.unit && existing.unit !== entry.unit) {
          throw new Error(
            `Units differ for ${entry.metric}. Use the same unit in both periods.`,
          );
        }
        if (existing) {
          merged[idx] = {
            ...existing,
            unit: existing.unit || entry.unit || '',
            [importTarget]: entry.total,
          };
        } else {
          merged.push({
            metric: entry.metric,
            unit: entry.unit || '',
            current: importTarget === 'current' ? entry.total : '',
            previous: importTarget === 'previous' ? entry.total : '',
          });
        }
      }

      if (merged.length > MAX_REPORT_METRICS) {
        throw new Error(`Use at most ${MAX_REPORT_METRICS} metrics per report.`);
      }

      setReportMetrics(merged.length ? merged : [{ ...EMPTY_METRIC_ROW }]);
      setReportSource(file.name.slice(0, 120));
      setStatusMessage(
        `Imported ${imported.length} ${imported.length === 1 ? 'metric' : 'metrics'} for ${importTarget} period with code-calculated deltas.`,
      );
    } catch (problem) {
      setErrorMessage(
        problem instanceof Error ? problem.message : 'The report file could not be imported.',
      );
    } finally {
      setImportingFile(false);
      if (csvFileInputRef.current) csvFileInputRef.current.value = '';
    }
  }

  async function handleFillWithAi() {
    if (fillingAi || disabled) return;
    setErrorMessage('');
    setStatusMessage('');
    setQuickCheck(null);

    if (!allowGemini) {
      setErrorMessage('AI is turned off in Settings. Your entries were kept.');
      return;
    }
    if (!aiAvailable) {
      setErrorMessage("AI isn't set up on this server. Your entries were kept.");
      return;
    }

    const blankAiFields = fields.filter(
      (f) => isAiFillableField(f) && !(values[f.key] ?? '').trim(),
    );
    if (blankAiFields.length === 0) {
      setStatusMessage('All text fields already have your data.');
      return;
    }

    setFillingAi(true);
    try {
      const payload = {
        useMemory,
        templateTitle: effectiveDocTitle,
        templateKind: template.kind,
        templateContent: template.content ?? '',
        requirements: requirements.trim() || (isBlank ? `Create a ${kindLabel} titled "${effectiveDocTitle}".` : ''),
        fields: fields.map((f) => ({
          key: f.key,
          label: f.label,
          hint: f.hint ?? f.placeholder,
          fieldType: f.type ?? 'text',
          allowAi: isAiFillableField(f),
          value: values[f.key] ?? '',
        })),
      };

      const result = await api<FillTemplateResponse>(
        `/workspaces/${workspaceId}/drafting/fill-template`,
        'POST',
        payload,
      );

      const newlyAiFilled: string[] = [];
      const nextValues = { ...values };
      const nextSources = { ...sources };

      for (const field of fields) {
        const current = (values[field.key] ?? '').trim();
        if (current) {
          nextValues[field.key] = values[field.key];
          continue;
        }
        const aiVal = (result.filledFields?.[field.key] ?? '').trim();
        const aiSrc = result.fieldSources?.[field.key];
        if (aiVal && aiSrc === 'ai' && isAiFillableField(field)) {
          nextValues[field.key] = aiVal;
          nextSources[field.key] = 'ai';
          newlyAiFilled.push(field.key);
        }
      }

      setValues(nextValues);
      setSources(nextSources);

      if (newlyAiFilled.length > 0) {
        setUncheckedAiKeys((prev) => Array.from(new Set([...prev, ...newlyAiFilled])));
        setStatusMessage(
          `AI filled ${newlyAiFilled.length} ${newlyAiFilled.length === 1 ? 'field' : 'fields'}. Review marked fields before export.`,
        );
      } else {
        setStatusMessage('No blank text fields were filled. Numbers and dates stay blank until you add them.');
      }
    } catch (problem) {
      if (problem instanceof ApiError) {
        if (problem.status === 401) {
          setErrorMessage('Please sign in again. Your entries were kept.');
        } else if (problem.status === 429) {
          setErrorMessage('AI is busy, try again in a minute. Your entries were kept.');
        } else if (problem.status === 403) {
          setErrorMessage(problem.message || 'AI is turned off in Settings. Your entries were kept.');
        } else if (problem.status >= 500) {
          setErrorMessage(problem.message || "AI isn't set up on this server. Your entries were kept.");
        } else {
          setErrorMessage(problem.message || 'AI could not fill the blanks right now. Your entries were kept.');
        }
      } else {
        setErrorMessage('AI could not fill the blanks right now. Your entries were kept.');
      }
    } finally {
      setFillingAi(false);
    }
  }

  async function submitSave(mode: 'draft' | 'pdf') {
    if (savingAction || disabled) return;
    if (mode === 'pdf' && !canApprove) return;

    if (isReport) {
      const invalidDecimal = reportMetrics.find(
        (r) => !isValidDecimalInput(r.current) || !isValidDecimalInput(r.previous),
      );
      if (invalidDecimal) {
        setErrorMessage('Enter plain decimal numbers (up to 6 decimal places) in report metric rows.');
        return;
      }
    }

    const cleanTitle = docTitle.trim();
    if (!cleanTitle) {
      setErrorMessage('Give your document a title before saving.');
      formPanel.current?.querySelector<HTMLInputElement>('#' + CSS.escape(titleInputId))?.focus();
      return;
    }
    if (finalSaveMarkdown.length > 16000) {
      setErrorMessage('This document is too long. Shorten the text before saving.');
      return;
    }
    const contentToSave = finalSaveMarkdown.trim();
    if (!contentToSave) {
      setErrorMessage('Add document details before saving.');
      return;
    }

    const reportPayload = isReport
      ? buildValidServerReportPayload({
          clientId: selectedClientId,
          clientName: values.clientName || (clientProfiles.find((c) => c.id === selectedClientId)?.label ?? ''),
          periodStart: reportPeriodStart,
          periodEnd: reportPeriodEnd,
          source: reportSource,
          metrics: reportMetrics,
        })
      : null;
    if (isReport && activeMetricRows.length > 0 && !reportPayload) {
      setErrorMessage('Check the client, reporting dates, source, and metric rows before saving.');
      setMoreOpen(true);
      return;
    }

    setSavingAction(mode);
    setErrorMessage('');
    setQuickCheck(null);
    try {
      await onSaveDocument({
        kind: template.kind,
        title: cleanTitle,
        content: contentToSave,
        status: mode === 'draft' ? 'draft' : 'approved',
        downloadPdf: mode === 'pdf',
        reportPayload,
      });
      clearSavedDraftState();
    } catch (problem) {
      setErrorMessage(
        problem instanceof ApiError ? problem.message : 'Could not save this document. Try again.',
      );
    } finally {
      setSavingAction(null);
    }
  }

  function requestSave(mode: 'draft' | 'pdf') {
    if (mode === 'pdf') {
      const placeholders = extractUnfilledPlaceholders(finalSaveMarkdown);
      if (placeholders.length > 0) {
        setUnfilledWarning({ mode, placeholders });
        return;
      }
    }
    if (uncheckedAiKeys.length && mode === 'pdf') setQuickCheck(mode);
    else void submitSave(mode);
  }

  function handleReviewPlaceholders(placeholders: string[]) {
    setUnfilledWarning(null);
    if (!placeholders.length) return;
    const targetToken = placeholders[0].toLowerCase();
    const matchedField = fields.find((f) =>
      f.token?.toLowerCase() === targetToken ||
      targetToken.includes(f.key.toLowerCase()) ||
      targetToken.includes(f.label.toLowerCase()),
    );
    if (matchedField) {
      const isExtra = extraFields.some((f) => f.key === matchedField.key);
      if (isExtra && !moreOpen) {
        setMoreOpen(true);
        setFocusKeyAfterExpand(matchedField.key);
      } else {
        fieldRefs.current[matchedField.key]?.focus();
      }
    }
  }

  function handleReviewAiFields() {
    const firstKey = uncheckedAiKeys[0];
    setQuickCheck(null);
    if (!firstKey) return;
    const isInExtra = extraFields.some((f) => f.key === firstKey);
    if (isInExtra && !moreOpen) {
      setMoreOpen(true);
      setFocusKeyAfterExpand(firstKey);
      return;
    }
    fieldRefs.current[firstKey]?.focus();
  }

  function renderFieldInput(field: TemplateFieldDef) {
    const val = values[field.key] ?? '';
    const isAiFilled = sources[field.key] === 'ai';
    const inputId = `tpl-field-${field.key}`;

    return (
      <div
        key={field.key}
        className={`template-filler-field-row ${isAiFilled ? 'template-filler-field-row--ai' : ''}`}
      >
        <div className="template-filler-field-label-row">
          <label htmlFor={inputId}>{field.label}</label>
          {isAiFilled && (
            <span className="template-filler-ai-tag">
              <Sparkles size={12} aria-hidden="true" />
              <span>AI filled</span>
            </span>
          )}
        </div>
        {field.type === 'textarea' ? (
          <textarea
            id={inputId}
            ref={(el) => {
              fieldRefs.current[field.key] = el;
            }}
            rows={2}
            value={val}
            placeholder={field.placeholder}
            maxLength={700}
            disabled={busy}
            onChange={(e) => handleFieldChange(field.key, e.target.value)}
          />
        ) : (
          <input
            id={inputId}
            ref={(el) => {
              fieldRefs.current[field.key] = el;
            }}
            type={field.type === 'date' ? 'date' : 'text'}
            inputMode={field.type === 'number' ? 'decimal' : undefined}
            value={val}
            placeholder={field.placeholder}
            maxLength={700}
            disabled={busy}
            onChange={(e) => handleFieldChange(field.key, e.target.value)}
          />
        )}
      </div>
    );
  }

  const busy = Boolean(fillingAi || savingAction || importingFile || disabled);
  const uncheckedCount = uncheckedAiKeys.length;
  const aiCountInExtra = extraFields.filter((f) => sources[f.key] === 'ai').length;

  return (
    <section
      className="workspace-page-stack template-filler-shell"
      aria-label={`Fill template: ${isBlank ? `Blank ${kindLabel}` : template.title}`}
    >
      <div className="template-filler-header">
        <Button tone="quiet" onClick={onBack} disabled={busy}>
          <ArrowLeft size={16} aria-hidden="true" />
          <span>{backLabel}</span>
        </Button>
        <div className="template-filler-heading-copy">
          <span className="template-filler-kind-label">{kindLabel}</span>
          <h2>{isBlank ? `Blank ${kindLabel}` : template.title}</h2>
        </div>
      </div>

      {errorMessage && (
        <p role="alert" className="status-banner status-banner--error">
          {errorMessage}
        </p>
      )}
      <Toast message={statusMessage} onDismiss={() => setStatusMessage('')} />
      <Button className="template-preview-jump" onClick={() => {
        previewHeading.current?.focus({ preventScroll: true });
        previewHeading.current?.scrollIntoView({ block: 'start' });
      }}>Preview</Button>

      <div className="template-filler-grid">
        <div className="panel template-filler-form-panel" ref={formPanel}>
          <div className="field">
            <label htmlFor={titleInputId}>Document title</label>
            <input
              id={titleInputId}
              type="text"
              value={docTitle}
              placeholder={`e.g. ${kindLabel} for client team`}
              onChange={(e) => setDocTitle(e.target.value)}
              maxLength={160}
              disabled={busy}
            />
          </div>
          {isBlank ? (
            <div className="template-filler-inputs">
              <div className="field">
                <label htmlFor={reqInputId}>Describe what you need</label>
                <textarea
                  id={reqInputId}
                  rows={3}
                  value={requirements}
                  disabled={busy}
                  maxLength={2000}
                  onChange={(e) => setRequirements(e.target.value)}
                  placeholder="Describe what you need in a few sentences (audience, goals, steps)..."
                />
              </div>
            </div>
          ) : (
            <div className="template-filler-inputs">
              {primaryFields.map((field) => renderFieldInput(field))}
            </div>
          )}

          {isReport && (
            <div className="template-filler-metrics-box" aria-label="Client report metrics">
              <div className="template-filler-metrics-head">
                <div>
                  <h3>Metrics table</h3>
                  <p className="muted text-xs m-0">
                    Upload CSV, XLSX, or PDF, or enter rows below. Changes are calculated in code.
                  </p>
                </div>
                <Button
                  tone="quiet"
                  disabled={busy}
                  onClick={downloadSampleReportCsv}
                >
                  Sample CSV
                </Button>
              </div>

              <div className="template-filler-import-row">
                <div className="field">
                  <label htmlFor={importMappingId}>Import format</label>
                  <select
                    id={importMappingId}
                    value={importMapping}
                    disabled={busy}
                    onChange={(e) => setImportMapping(e.target.value)}
                  >
                    <option value="">Standard metric file</option>
                    <option value="ga4">Google Analytics CSV</option>
                    <option value="gsc">Search Console CSV</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor={importTargetId}>Import into</label>
                  <select
                    id={importTargetId}
                    value={importTarget}
                    disabled={busy}
                    onChange={(e) => setImportTarget(e.target.value === 'previous' ? 'previous' : 'current')}
                  >
                    <option value="current">Current period</option>
                    <option value="previous">Previous period</option>
                  </select>
                </div>
                <div className="flex items-end">
                  <input
                    ref={csvFileInputRef}
                    type="file"
                    aria-label="Import report metrics file"
                    className="sr-only"
                    accept={importMapping ? '.csv' : '.csv,.xlsx,.pdf'}
                    disabled={busy}
                    onChange={(e) => void handleImportMetricsFile(e.target.files?.[0] ?? null)}
                  />
                  <Button
                    tone="neutral"
                    disabled={busy}
                    onClick={() => csvFileInputRef.current?.click()}
                  >
                    <Upload size={15} aria-hidden="true" />
                    <span>{importingFile ? 'Importing…' : 'Upload CSV / XLSX / PDF'}</span>
                  </Button>
                </div>
              </div>

              <div className="template-filler-preset-row" aria-label="Quick-add metrics">
                {QUICK_METRIC_PRESETS.map((preset) => (
                  <button
                    key={preset.metric}
                    type="button"
                    className="quick-tap-chip"
                    disabled={busy || reportMetrics.length >= MAX_REPORT_METRICS}
                    onClick={() => addMetricRow(preset)}
                  >
                    + {preset.metric}
                  </button>
                ))}
              </div>

              <div className="template-filler-metrics-rows">
                {reportMetrics.map((row, idx) => {
                  const cmp = computedComparisons[idx];
                  const deltaText = cmp && cmp.difference !== null ? formatComputedDelta(cmp) : null;
                  return (
                    <div key={idx} className="template-filler-metric-row">
                      <input
                        type="text"
                        aria-label={`Metric name ${idx + 1}`}
                        placeholder="Metric (e.g. Leads)"
                        maxLength={60}
                        value={row.metric}
                        disabled={busy}
                        onChange={(e) => updateMetricRow(idx, { metric: e.target.value })}
                      />
                      <input
                        type="text"
                        aria-label={`Unit ${idx + 1}`}
                        placeholder="Unit ($, %, leads)"
                        maxLength={24}
                        value={row.unit}
                        disabled={busy}
                        onChange={(e) => updateMetricRow(idx, { unit: e.target.value })}
                      />
                      <input
                        type="text"
                        inputMode="decimal"
                        aria-label={`Current value ${idx + 1}`}
                        placeholder="Current"
                        maxLength={20}
                        value={row.current}
                        disabled={busy}
                        onChange={(e) => updateMetricRow(idx, { current: e.target.value })}
                      />
                      <input
                        type="text"
                        inputMode="decimal"
                        aria-label={`Previous value ${idx + 1}`}
                        placeholder="Previous"
                        maxLength={20}
                        value={row.previous}
                        disabled={busy}
                        onChange={(e) => updateMetricRow(idx, { previous: e.target.value })}
                      />
                      <div className="template-filler-metric-meta">
                        <span className="tabular-nums text-xs muted">
                          {deltaText ? `Change: ${deltaText}` : 'Enter numbers'}
                        </span>
                        <Button
                          tone="quiet"
                          aria-label={`Remove metric ${idx + 1}`}
                          disabled={busy}
                          onClick={() => removeMetricRow(idx)}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button
                  tone="quiet"
                  disabled={busy || reportMetrics.length >= MAX_REPORT_METRICS}
                  onClick={() => addMetricRow()}
                >
                  <Plus size={15} aria-hidden="true" />
                  <span>Add metric row</span>
                </Button>
              </div>
            </div>
          )}

          <div className="template-filler-more-wrap">
            <button
              type="button"
              className="template-filler-more-toggle"
              aria-expanded={moreOpen}
              aria-controls={moreDetailsId}
              disabled={busy}
              onClick={() => setMoreOpen((prev) => !prev)}
            >
              <span className="flex items-center gap-2">
                <span>More details (optional)</span>
                {!moreOpen && aiCountInExtra > 0 && (
                  <span className="template-filler-ai-tag">
                    <Sparkles size={12} aria-hidden="true" />
                    <span>{aiCountInExtra} AI filled</span>
                  </span>
                )}
              </span>
              {moreOpen ? (
                <ChevronUp size={16} aria-hidden="true" />
              ) : (
                <ChevronDown size={16} aria-hidden="true" />
              )}
            </button>

            {moreOpen && (
              <div id={moreDetailsId} className="template-filler-more-body">
                {extraFields.length > 0 && (
                  <div className="template-filler-inputs">
                    {extraFields.map((field) => renderFieldInput(field))}
                  </div>
                )}

                {clientProfiles.length > 0 && (
                  <Select
                    label="Saved client"
                    value={selectedClientId}
                    disabled={busy}
                    onChange={(e) => handleClientSelect(e.target.value)}
                  >
                    <option value="">Choose a client profile (optional)</option>
                    {clientProfiles.map((client) => (
                      <option key={client.id} value={client.id}>
                        {client.label}
                      </option>
                    ))}
                  </Select>
                )}

                {!isBlank && (
                  <>
                    <div className="field">
                      <label htmlFor={reqInputId}>Notes for AI (optional)</label>
                      <textarea
                        id={reqInputId}
                        rows={2}
                        value={requirements}
                        disabled={busy}
                        maxLength={2000}
                        onChange={(e) => setRequirements(e.target.value)}
                        placeholder="e.g. Dental clinic in Austin, Google Search and Meta Ads focus."
                      />
                    </div>
                  </>
                )}

                {isReport && (
                  <div className="grid gap-2">
                    <div className="field">
                      <label htmlFor={reportSourceId}>Metrics source</label>
                      <input
                        id={reportSourceId}
                        type="text"
                        value={reportSource}
                        maxLength={120}
                        disabled={busy}
                        onChange={(e) => setReportSource(e.target.value)}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="field">
                        <label htmlFor={reportStartId}>Period start</label>
                        <input
                          id={reportStartId}
                          type="date"
                          value={reportPeriodStart}
                          disabled={busy}
                          onChange={(e) => setReportPeriodStart(e.target.value)}
                        />
                      </div>
                      <div className="field">
                        <label htmlFor={reportEndId}>Period end</label>
                        <input
                          id={reportEndId}
                          type="date"
                          value={reportPeriodEnd}
                          disabled={busy}
                          onChange={(e) => setReportPeriodEnd(e.target.value)}
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <Button
            tone="neutral"
            className="template-filler-ai-cta"
            disabled={busy}
            onClick={() => void handleFillWithAi()}
          >
            <Wand2 size={17} aria-hidden="true" />
            <span>{fillingAi ? 'Filling blanks…' : 'Fill the rest with AI'}</span>
          </Button>

          <label><input type="checkbox" checked={useMemory} disabled={busy}
            onChange={(event) => setUseMemory(event.target.checked)} /> Include Business Memory when using AI</label>
        </div>

        <div className="template-filler-preview-panel">
          <h3 ref={previewHeading} tabIndex={-1}>Document preview</h3>
          <DocumentPreviewRenderer
            content={liveMarkdown}
            variant="paper"
            kindLabel={kindLabel}
          />
        </div>
      </div>
      <div className="template-filler-action-bar">
        {unfilledWarning && (
          <div className="template-filler-quick-check template-filler-quick-check--warning" role="alert" aria-label="Unfilled placeholders warning">
            <p role="status">
              Document contains {unfilledWarning.placeholders.length} unfilled {unfilledWarning.placeholders.length === 1 ? 'placeholder' : 'placeholders'}: {unfilledWarning.placeholders.join(', ')}
            </p>
            <Button onClick={() => handleReviewPlaceholders(unfilledWarning.placeholders)}>Review fields</Button>
            <Button
              tone="primary"
              onClick={() => {
                const m = unfilledWarning.mode;
                setUnfilledWarning(null);
                if (uncheckedAiKeys.length && m === 'pdf') setQuickCheck(m);
                else void submitSave(m);
              }}
            >
              Export anyway
            </Button>
            <Button onClick={() => setUnfilledWarning(null)}>Cancel</Button>
          </div>
        )}
        {quickCheck && (
          <div className="template-filler-quick-check" role="group" aria-label="Review AI suggestions">
            <p role="status">AI filled {uncheckedCount} {uncheckedCount === 1 ? 'field' : 'fields'}. Quick check?</p>
            <Button onClick={handleReviewAiFields}>Check fields</Button>
            <Button onClick={() => void submitSave(quickCheck)}>Confirm and {quickCheck === 'pdf' ? 'export' : 'save'}</Button>
          </div>
        )}
        <div className="template-filler-actions">
          <Button tone="primary" disabled={busy || !canApprove} onClick={() => requestSave('pdf')}>
            <Download size={16} aria-hidden="true" />
            {savingAction === 'pdf' ? 'Exporting PDF…' : 'Export PDF'}
          </Button>
          <Button disabled={busy} onClick={() => requestSave('draft')}>
            {savingAction === 'draft' ? 'Saving…' : 'Save draft'}
          </Button>
        </div>
        {!canApprove && <p className="muted text-xs m-0">Only workspace owners can export PDFs. Save a draft for review.</p>}
      </div>
    </section>
  );
}
