import { useEffect, useRef, useState } from 'react';
import { Sparkles, Zap, Check, FileText, ArrowRight, ArrowLeft, Clock, BookOpen, Layers, Eye, Code, Copy } from 'lucide-react';
import { api } from './api';
import { documentGuides, maxGuideFieldLength } from './guides';
import { KIND_PRESETS, synthesizeDocument } from './sop-generator';
import type { GeneratedSopResult } from './sop-generator';
import { Button, State, Stepper } from './ui';
import { DraftingTools } from './WorkspaceTools';

type Progress = { fields: Record<string, string>; step: number; revision: number };

const fieldHints: Record<string, string> = {
  subject: 'For example: Weekly client report check or New client onboarding.',
  department: 'For example: Operations, Marketing, or Account Management.',
  roles: 'Who does the work, and who checks or approves it?',
  experience: 'For example: New starter, or anyone familiar with our tools.',
  purpose: 'In one or two sentences, why does this document exist?',
  scope: 'When does this apply, and what does it leave out?',
  prerequisites: 'Files, logins, or templates needed before starting.',
  resources: 'Links, checklists, or tools someone will open.',
  procedure: 'List the main steps in order. Plain bullet points work best.',
  decisions: 'Any choices or rules someone has to decide along the way.',
  exceptions: 'Who to contact or what to do if something goes wrong.',
  quality: 'What should be double-checked before sharing with a client or team?',
  governance: 'Any company or legal rules that must be followed.',
  approval: 'Who gives the final sign-off before this is marked Approved?',
};

function SopRichPreview({
  result,
  onCopy,
  copied,
}: {
  result: GeneratedSopResult;
  onCopy: () => void;
  copied: boolean;
}) {
  const [viewMode, setViewMode] = useState<'preview' | 'raw'>('preview');
  const { fields, markdown } = result;

  return (
    <div className="sop-preview-wrapper border border-[var(--line)] rounded-lg overflow-hidden bg-[var(--surface)]">
      <div className="sop-preview-toolbar flex items-center justify-between px-3 py-2 border-b border-[var(--line)] bg-[var(--soft)]">
        <div className="flex items-center gap-1">
          <button
            type="button"
            className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${viewMode === 'preview' ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs' : 'text-[var(--muted)] hover:text-[var(--ink)]'}`}
            onClick={() => setViewMode('preview')}
          >
            <Eye className="w-3.5 h-3.5 inline mr-1 text-[var(--accent-ink)]" />
            <span>Document Preview</span>
          </button>
          <button
            type="button"
            className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${viewMode === 'raw' ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs' : 'text-[var(--muted)] hover:text-[var(--ink)]'}`}
            onClick={() => setViewMode('raw')}
          >
            <Code className="w-3.5 h-3.5 inline mr-1" />
            <span>Raw Markdown</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onCopy}
          className="text-xs text-[var(--accent-ink)] hover:underline flex items-center gap-1 font-semibold"
          title="Copy markdown text to clipboard"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied!' : 'Copy text'}</span>
        </button>
      </div>

      {viewMode === 'preview' ? (
        <div key="preview" className="sop-rendered-document p-3.5 max-h-80 overflow-y-auto text-xs space-y-3.5 bg-[var(--surface)] select-text m3-tab-transition">
          {/* Document Header */}
          <div className="border-b border-[var(--line)] pb-2.5">
            <h3 className="text-sm font-extrabold text-[var(--ink)]">{fields.subject}</h3>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-[11px] text-[var(--muted)]">
              <span><strong>Department:</strong> {fields.department}</span>
              <span>·</span>
              <span><strong>Audience:</strong> {fields.experience}</span>
              <span>·</span>
              <span><strong>Status:</strong> Ready for review</span>
            </div>
          </div>

          {/* Section 1: Purpose & Objectives */}
          <div className="space-y-1">
            <h4 className="font-bold text-[var(--ink)] flex items-center gap-1.5">
              <span className="w-4 h-4 rounded-full bg-[var(--accent-soft)] text-[var(--accent-ink)] text-[10px] inline-flex items-center justify-center font-bold">1</span>
              <span>Purpose & Objectives</span>
            </h4>
            <p className="text-[var(--muted)] leading-relaxed pl-5 whitespace-pre-wrap">{fields.purpose}</p>
          </div>

          {/* Section 2: Scope & Applicability */}
          <div className="space-y-1">
            <h4 className="font-bold text-[var(--ink)] flex items-center gap-1.5">
              <span className="w-4 h-4 rounded-full bg-[var(--accent-soft)] text-[var(--accent-ink)] text-[10px] inline-flex items-center justify-center font-bold">2</span>
              <span>Scope & Applicability</span>
            </h4>
            <p className="text-[var(--muted)] leading-relaxed pl-5 whitespace-pre-wrap">{fields.scope}</p>
          </div>

          {/* Section 3: Roles & Responsibilities */}
          <div className="space-y-1">
            <h4 className="font-bold text-[var(--ink)] flex items-center gap-1.5">
              <span className="w-4 h-4 rounded-full bg-[var(--accent-soft)] text-[var(--accent-ink)] text-[10px] inline-flex items-center justify-center font-bold">3</span>
              <span>Roles & Responsibilities</span>
            </h4>
            <div className="pl-5 text-[var(--muted)] leading-relaxed">
              <p className="whitespace-pre-wrap">{fields.roles}</p>
            </div>
          </div>

          {/* Section 4: Prerequisites & Required Tools */}
          <div className="space-y-1">
            <h4 className="font-bold text-[var(--ink)] flex items-center gap-1.5">
              <span className="w-4 h-4 rounded-full bg-[var(--accent-soft)] text-[var(--accent-ink)] text-[10px] inline-flex items-center justify-center font-bold">4</span>
              <span>Prerequisites & Required Tools</span>
            </h4>
            <div className="pl-5 text-[var(--muted)] leading-relaxed space-y-1">
              <p className="whitespace-pre-wrap">{fields.prerequisites}</p>
              {fields.resources && (
                <p className="text-[11px] text-[var(--ink)] mt-1">
                  <strong>Required Resources:</strong> {fields.resources}
                </p>
              )}
            </div>
          </div>

          {/* Section 5: Step-by-Step Procedure */}
          <div className="space-y-1">
            <h4 className="font-bold text-[var(--ink)] flex items-center gap-1.5">
              <span className="w-4 h-4 rounded-full bg-[var(--accent-soft)] text-[var(--accent-ink)] text-[10px] inline-flex items-center justify-center font-bold">5</span>
              <span>Step-by-Step Execution Procedure</span>
            </h4>
            <div className="pl-5 text-[var(--muted)] leading-relaxed space-y-1">
              <p className="whitespace-pre-wrap">{fields.procedure}</p>
              {fields.decisions && (
                <div className="p-2 mt-1.5 rounded bg-[var(--soft)] border border-[var(--line)]">
                  <strong className="text-[var(--ink)]">Decision Criteria:</strong> {fields.decisions}
                </div>
              )}
            </div>
          </div>

          {/* Section 6: Exceptions & Escalation */}
          <div className="space-y-1">
            <h4 className="font-bold text-[var(--ink)] flex items-center gap-1.5">
              <span className="w-4 h-4 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200 text-[10px] inline-flex items-center justify-center font-bold">6</span>
              <span>Exceptions & Escalation</span>
            </h4>
            <p className="text-[var(--muted)] leading-relaxed pl-5 whitespace-pre-wrap">{fields.exceptions}</p>
          </div>

          {/* Section 7: Quality Verification Checklist */}
          <div className="space-y-1">
            <h4 className="font-bold text-[var(--ink)] flex items-center gap-1.5">
              <span className="w-4 h-4 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200 text-[10px] inline-flex items-center justify-center font-bold">7</span>
              <span>Quality Standards & Verification</span>
            </h4>
            <p className="text-[var(--muted)] leading-relaxed pl-5 whitespace-pre-wrap">{fields.quality}</p>
          </div>

          {/* Section 8: Governance & Sign-Off */}
          <div className="space-y-1 pt-1.5 border-t border-[var(--line)] text-[11px] text-[var(--muted)]">
            <p><strong>Governance Mandate:</strong> {fields.governance}</p>
            <p><strong>Reviewer & Final Sign-Off:</strong> {fields.approval}</p>
          </div>
        </div>
      ) : (
        <textarea
          key="raw"
          readOnly
          value={markdown}
          className="w-full text-xs font-mono bg-[var(--surface)] border-0 resize-y p-3 focus:outline-none max-h-80 select-text m3-tab-transition"
          rows={11}
          aria-label="Raw SOP markdown content"
        />
      )}
    </div>
  );
}

export default function DocumentGuide({ workspaceId, documentId, kind, currentText, disabled, onDraft }: {
  workspaceId: string;
  documentId: string;
  kind: string;
  currentText: string;
  disabled: boolean;
  onDraft: (value: string) => void;
}) {
  const [activeTab, setActiveTab] = useState<'instant' | 'guided'>('instant');
  const [progress, setProgress] = useState<Progress | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [retry, setRetry] = useState(0);

  // Instant Generator State ($0 AI)
  const [promptSubject, setPromptSubject] = useState('');
  const [promptDepartment, setPromptDepartment] = useState('');
  const [promptAudience, setPromptAudience] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedResult, setGeneratedResult] = useState<GeneratedSopResult | null>(null);
  const [appliedNotice, setAppliedNotice] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [copied, setCopied] = useState(false);

  const stepHeading = useRef<HTMLHeadingElement>(null);
  const path = '/workspaces/' + workspaceId + '/documents/' + documentId + '/guide';
  const guide = documentGuides[kind] ?? documentGuides.sop;
  const presets = KIND_PRESETS[kind] ?? KIND_PRESETS.sop;

  useEffect(() => {
    let active = true;
    void api<Progress>(path).then((saved) => {
      if (!active) return;
      setFields(saved.fields);
      setProgress(saved);
      setPromptSubject((current) => current || saved.fields.subject || '');
      setPromptDepartment((current) => current || saved.fields.department || '');
      setFailure('');
    }).catch(() => { if (active) setFailure('Guide progress could not be loaded.'); });
    return () => { active = false; };
  }, [path, retry]);

  if (!progress) return <section className="panel settings-panel">
    {failure ? <State kind="error" title={failure}>
      <Button onClick={() => setRetry((current) => current + 1)}>Retry guide</Button>
    </State> : <State kind="loading" title="Loading guide…" />}
  </section>;

  const stage = guide.steps[progress.step];
  const last = progress.step === guide.steps.length - 1;
  const changed = Object.entries(fields).some(([name, value]) => value.trim() !== (progress.fields[name] ?? ''));

  async function persist(step: number, updatedFields = fields) {
    if (!progress) return;
    setSaving(true);
    setFailure('');
    setMessage('');
    try {
      const saved = await api<Progress>(path, 'PUT', { fields: updatedFields, step, revision: progress.revision });
      setProgress(saved);
      setFields(saved.fields);
      setMessage('Guide progress saved.');
      if (step !== progress.step) requestAnimationFrame(() => stepHeading.current?.focus());
      return saved;
    } catch (problem) {
      setFailure(problem instanceof Error ? problem.message : 'Guide progress could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  function handleSelectPreset(preset: typeof presets[0]) {
    setPromptSubject(preset.title);
    setPromptDepartment(preset.department);
    setPromptAudience(preset.experience);
    setAppliedNotice('');
    setIsGenerating(true);
    window.setTimeout(() => {
      const result = synthesizeDocument({
        kind,
        subject: preset.title,
        department: preset.department,
        experience: preset.experience,
        roles: preset.roles,
      });
      setGeneratedResult(result);
      setIsGenerating(false);
    }, 280);
  }

  function handleInstantGenerate() {
    if (!promptSubject.trim()) {
      setPromptSubject('Standard Operating Procedure');
    }
    setIsGenerating(true);
    setAppliedNotice('');
    window.setTimeout(() => {
      const result = synthesizeDocument({
        kind,
        subject: promptSubject.trim() || 'Standard Operating Procedure',
        department: promptDepartment.trim() || 'Operations',
        targetAudience: promptAudience.trim() || 'All Team Members',
      });
      setGeneratedResult(result);
      setIsGenerating(false);
    }, 320);
  }

  async function handleInsertIntoEditor() {
    if (!generatedResult) return;
    onDraft(generatedResult.markdown);
    setAppliedNotice('✓ Inserted complete SOP into editor!');
    await persist(progress ? progress.step : 0, { ...fields, ...generatedResult.fields });
  }

  async function handlePopulateGuide() {
    if (!generatedResult || !progress) return;
    const updated = { ...fields, ...generatedResult.fields };
    setSaving(true);
    try {
      await persist(progress.step, updated);
      setActiveTab('guided');
      setMessage('All guide steps populated with synthesized content.');
    } finally {
      setSaving(false);
    }
  }

  function handleCopyMarkdown() {
    if (!generatedResult) return;
    void navigator.clipboard?.writeText(generatedResult.markdown).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    });
  }

  function handleAutoFillCurrentStep() {
    if (!progress) return;
    const currentSubject = fields.subject || promptSubject || presets[0]?.title || 'Client Onboarding';
    const result = synthesizeDocument({
      kind,
      subject: currentSubject,
      department: fields.department || promptDepartment || 'Operations',
    });
    const updatedFields = { ...fields };
    stage.fields.forEach(({ key }) => {
      if (result.fields[key]) {
        updatedFields[key] = result.fields[key];
      }
    });
    setFields(updatedFields);
  }

  return <section className="panel settings-panel guided-builder sop-assistant-panel" aria-label="SOP Assistant & Generator">
    {/* Header & Mode Switcher */}
    <div className="sop-header-bar">
      <div>
        <h2 className="text-base font-bold tracking-tight">
          {kind === 'sop' ? 'SOP Studio & Guide' : 'Document Studio'}
        </h2>
        <p className="text-xs text-[var(--muted)]">
          Zero-budget AI generation inspired by Whale and Optimo
        </p>
      </div>

      <div className="segmented-tabs" role="tablist" aria-label="Document generation modes">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'instant'}
          className={`tab-button ${activeTab === 'instant' ? 'tab-button--active' : ''}`}
          onClick={() => setActiveTab('instant')}
        >
          <Sparkles className="w-3.5 h-3.5 inline mr-1 text-amber-500" />
          <span>Instant AI ($0)</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'guided'}
          className={`tab-button ${activeTab === 'guided' ? 'tab-button--active' : ''}`}
          onClick={() => setActiveTab('guided')}
        >
          <BookOpen className="w-3.5 h-3.5 inline mr-1" />
          <span>Step-by-Step</span>
        </button>
      </div>
    </div>

    {/* ========================================================================= */}
    {/* TAB 1: INSTANT AI GENERATOR ($0 BUDGET)                                    */}
    {/* ========================================================================= */}
    {activeTab === 'instant' && (
      <div key="instant" className="instant-generator-view grid gap-4 m3-tab-transition">
        {/* Presets Row */}
        <div className="preset-container">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-semibold text-[var(--ink)] flex items-center gap-1">
              <Zap className="w-3.5 h-3.5 text-amber-500" />
              1-Click Industry Templates:
            </span>
            <span className="text-[11px] text-[var(--muted)]">Click to auto-fill</span>
          </div>

          <div className="preset-chips-scroll">
            {presets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`preset-chip ${promptSubject === preset.title ? 'preset-chip--active' : ''}`}
                onClick={() => handleSelectPreset(preset)}
                disabled={disabled || isGenerating}
              >
                <span>{preset.title}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Input Form Card */}
        <div className="generator-input-card">
          <label className="field">
            <span className="flex items-center justify-between">
              <span className="font-semibold text-xs text-[var(--ink)]">Process Name or Subject</span>
              <span className="text-[11px] text-[var(--muted)]">Required</span>
            </span>
            <input
              type="text"
              value={promptSubject}
              onChange={(e) => setPromptSubject(e.target.value)}
              placeholder="e.g. Client Onboarding, Quality Assurance Audit, Outage Recovery"
              className="text-sm font-medium"
              disabled={disabled || isGenerating}
            />
          </label>

          {/* Collapsible Advanced Customization */}
          <button
            type="button"
            className="text-xs text-[var(--accent-ink)] font-semibold flex items-center gap-1 self-start hover:underline mt-1"
            onClick={() => setShowAdvanced(!showAdvanced)}
          >
            {showAdvanced ? '▾ Hide Department & Audience details' : '▸ Customize Department & Audience (optional)'}
          </button>

          {showAdvanced && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2 pt-2 border-t border-[var(--line)]">
              <label className="field">
                <span className="text-xs text-[var(--muted)]">Department</span>
                <input
                  type="text"
                  value={promptDepartment}
                  onChange={(e) => setPromptDepartment(e.target.value)}
                  placeholder="e.g. Operations, IT, Customer Success"
                  disabled={disabled || isGenerating}
                />
              </label>

              <label className="field">
                <span className="text-xs text-[var(--muted)]">Target Role / Audience</span>
                <input
                  type="text"
                  value={promptAudience}
                  onChange={(e) => setPromptAudience(e.target.value)}
                  placeholder="e.g. Team Leads, Junior Specialists"
                  disabled={disabled || isGenerating}
                />
              </label>
            </div>
          )}

          {/* Action Button */}
          <div className="mt-3">
            <Button
              tone="primary"
              className="w-full min-h-[44px] justify-center text-sm font-bold flex items-center gap-2 shadow-sm"
              onClick={handleInstantGenerate}
              disabled={disabled || isGenerating || !promptSubject.trim()}
            >
              {isGenerating ? (
                <>
                  <Sparkles className="w-4 h-4 animate-spin text-amber-300" />
                  <span>Synthesizing Enterprise SOP ($0 Budget)…</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 text-amber-300" />
                  <span>✨ Generate Complete SOP Instantly</span>
                </>
              )}
            </Button>
          </div>
        </div>

        {/* Generated Output Preview & 1-Click Insertion */}
        {generatedResult && (
          <div className="generated-result-card animate-fade-in">
            <div className="result-header">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="tag tag--success flex items-center gap-1 text-xs">
                    <Check className="w-3.5 h-3.5" />
                    Ready to apply
                  </span>
                  <span className="text-xs text-[var(--muted)] flex items-center gap-1.5">
                    <Clock className="w-3 h-3" />
                    ~{generatedResult.stats.readTimeMinutes} min read
                    <span>·</span>
                    <Layers className="w-3 h-3" />
                    {generatedResult.stats.sections} sections ({generatedResult.stats.words} words)
                  </span>
                </div>
              </div>
            </div>

            {/* Rich Document Preview Component */}
            <SopRichPreview
              result={generatedResult}
              onCopy={handleCopyMarkdown}
              copied={copied}
            />

            <div className="flex flex-wrap gap-2 mt-2">
              <Button
                tone="primary"
                onClick={handleInsertIntoEditor}
                disabled={disabled || saving}
                className="flex-1 min-h-[42px] justify-center"
              >
                <FileText className="w-4 h-4 mr-1" />
                <span>⚡ Insert into Document Editor</span>
              </Button>

              <Button
                tone="neutral"
                onClick={handlePopulateGuide}
                disabled={disabled || saving}
                className="min-h-[42px] justify-center"
                title="Open each section in the step-by-step editor. You can switch back anytime."
              >
                <ArrowRight className="w-4 h-4 mr-1" />
                <span>Open in Step-by-Step Guide</span>
              </Button>
            </div>

            <p className="text-[11px] text-[var(--muted)] text-center mt-1">
              Tip: You can switch freely between Instant Generator and Step-by-Step mode at any time without losing your work.
            </p>

            {appliedNotice && (
              <p role="status" className="status-banner status-banner--success mt-2 text-xs font-semibold">
                {appliedNotice}
              </p>
            )}
          </div>
        )}
      </div>
    )}

    {/* ========================================================================= */}
    {/* TAB 2: STEP-BY-STEP GUIDED BUILDER                                         */}
    {/* ========================================================================= */}
    {activeTab === 'guided' && (
      <div key="guided" className="guided-builder-view grid gap-3 m3-tab-transition">
        {/* Prominent Return Navigation Bar */}
        <div className="step-navigation-return-bar flex items-center justify-between pb-2 mb-0.5 border-b border-[var(--line)]">
          <button
            type="button"
            className="text-xs font-bold text-[var(--accent-ink)] flex items-center gap-1.5 py-1 px-2.5 rounded-md bg-[var(--soft)] border border-[var(--line)] hover:bg-[var(--accent-soft)] transition-colors"
            onClick={() => setActiveTab('instant')}
            title="Return to the 1-click Instant AI Generator"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>← Back to Instant AI Generator</span>
          </button>
          <span className="text-[11px] text-[var(--muted)] font-medium">
            {generatedResult ? '⚡ Instant draft preserved' : 'Guided mode'}
          </span>
        </div>

        <div className="flex items-center justify-between">
          <p className="text-xs font-medium text-[var(--muted)]">
            Step {progress.step + 1} of {guide.steps.length}: <strong className="text-[var(--ink)]">{stage.title}</strong>
          </p>
          {!last && (
            <button
              type="button"
              className="text-xs font-semibold text-[var(--accent-ink)] flex items-center gap-1 hover:underline"
              onClick={handleAutoFillCurrentStep}
              disabled={disabled || saving}
              title="Fill this step with realistic sample data"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              <span>Auto-fill this step</span>
            </button>
          )}
        </div>

        <progress
          aria-label="Document guide progress"
          max={guide.steps.length}
          value={progress.step + 1}
          className="w-full h-1.5 rounded-full"
        />

        <Stepper
          steps={guide.steps.map((item) => item.title)}
          current={progress.step}
          disabled={disabled || saving}
          onSelect={(index) => { if (index < progress.step) void persist(index); }}
        />

        <div key={progress.step} className="grid gap-3 step-transition">
          <h3 ref={stepHeading} tabIndex={-1} className="text-sm font-bold text-[var(--ink)]">
            {stage.title}
          </h3>

          {last ? (
            <>
              <p className="text-xs text-[var(--muted)]">
                Review your saved answers below, then compile a draft into the editor. You can freely edit the text before approving.
              </p>
              <dl className="document-details max-h-72 overflow-y-auto p-2 rounded-lg border border-[var(--line)] bg-[var(--soft)] text-xs">
                {guide.steps.flatMap(({ fields: definitions }) =>
                  definitions
                    .filter(({ key }) => fields[key])
                    .map(({ key, label }) => (
                      <div key={key} className="py-1 border-b border-[var(--line)] last:border-0">
                        <dt className="font-bold text-[var(--ink)]">{label}</dt>
                        <dd className="text-[var(--muted)] whitespace-pre-wrap mt-0.5">{fields[key]}</dd>
                      </div>
                    ))
                )}
              </dl>
              <DraftingTools
                workspaceId={workspaceId}
                kind={kind}
                documentId={documentId}
                currentText={currentText}
                disabled={disabled || saving}
                onDraft={onDraft}
              />
              <div className="flex flex-wrap gap-2 pt-2">
                <Button disabled={disabled || saving} onClick={() => void persist(progress.step - 1)}>
                  Back
                </Button>
                <Button
                  tone="neutral"
                  onClick={() => setActiveTab('instant')}
                  title="Return to Instant AI Generator"
                >
                  <ArrowLeft className="w-3.5 h-3.5 mr-1" />
                  <span>Instant Generator</span>
                </Button>
              </div>
            </>
          ) : (
            <form
              className="grid gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                void persist(progress.step + 1);
              }}
            >
              {stage.fields.map(({ key, label, required }) => {
                const value = fields[key] ?? '';
                const hint = fieldHints[key];
                const isSingleLine = key === 'subject' || key === 'department' || key === 'roles' || key === 'experience';

                return (
                  <label className="field" key={key}>
                    <span className="flex items-center justify-between text-xs font-semibold text-[var(--ink)]">
                      <span>{label}{required ? ' (required)' : ' (optional)'}</span>
                      <span className="text-[11px] text-[var(--muted)] font-normal tabular-nums">
                        {value.length} / {maxGuideFieldLength}
                      </span>
                    </span>

                    {hint && <span className="field-hint text-xs text-[var(--muted)]">{hint}</span>}

                    {isSingleLine ? (
                      <input
                        type="text"
                        value={value}
                        onChange={(event) => setFields({ ...fields, [key]: event.target.value })}
                        required={required}
                        maxLength={maxGuideFieldLength}
                        readOnly={disabled || saving}
                        className="text-sm font-medium"
                      />
                    ) : (
                      <textarea
                        value={value}
                        onChange={(event) => setFields({ ...fields, [key]: event.target.value })}
                        required={required}
                        maxLength={maxGuideFieldLength}
                        readOnly={disabled || saving}
                        rows={3}
                        className="text-xs"
                      />
                    )}
                  </label>
                );
              })}

              <div className="flex flex-wrap items-center gap-2 pt-2">
                <Button
                  tone="neutral"
                  onClick={() => setActiveTab('instant')}
                  title="Return to Instant AI Generator"
                  className="text-xs"
                >
                  <ArrowLeft className="w-3.5 h-3.5 mr-1" />
                  <span>Instant Generator</span>
                </Button>
                {progress.step > 0 && (
                  <Button disabled={disabled || saving} onClick={() => void persist(progress.step - 1)}>
                    Back
                  </Button>
                )}
                <Button disabled={disabled || saving || !changed} onClick={() => void persist(progress.step)}>
                  Save progress
                </Button>
                <Button type="submit" tone="primary" disabled={disabled || saving}>
                  Continue
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    )}

    {/* Status and Error banners */}
    {failure && <p role="alert" className="status-banner status-banner--error">{failure}</p>}
    <p role="status" className="muted text-xs">
      {saving ? 'Saving guide progress…' : changed ? 'Unsaved guide changes' : message}
    </p>
  </section>;
}
