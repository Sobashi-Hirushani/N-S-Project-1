import { useEffect, useRef, useState } from 'react';
import { Sparkles, Zap, Check, FileText, ArrowLeft, Clock, BookOpen, Layers, Eye, Code, Copy, Edit3, Save } from 'lucide-react';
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

function SopCleanWorkspace({
  result,
  onUpdateMarkdown,
  onApply,
  onCopy,
  copied,
}: {
  result: GeneratedSopResult;
  onUpdateMarkdown: (markdown: string) => void;
  onApply: () => void;
  onCopy: () => void;
  copied: boolean;
}) {
  const [viewMode, setViewMode] = useState<'preview' | 'markdown' | 'edit'>('preview');
  const [localMarkdown, setLocalMarkdown] = useState(result.markdown);
  const { fields } = result;

  function handleSaveEdit() {
    onUpdateMarkdown(localMarkdown);
    setViewMode('preview');
  }

  return (
    <div className="sop-preview-wrapper border border-[var(--line)] rounded-lg overflow-hidden bg-[var(--surface)] shadow-xs">
      {/* Clean Modern Toolbar */}
      <div className="sop-preview-toolbar flex flex-wrap items-center justify-between px-3 py-2 border-b border-[var(--line)] bg-[var(--soft)] gap-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${viewMode === 'preview' ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs' : 'text-[var(--muted)] hover:text-[var(--ink)]'}`}
            onClick={() => setViewMode('preview')}
          >
            <Eye className="w-3.5 h-3.5 inline mr-1 text-[var(--accent-ink)]" />
            <span>Preview</span>
          </button>
          <button
            type="button"
            className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${viewMode === 'markdown' ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs' : 'text-[var(--muted)] hover:text-[var(--ink)]'}`}
            onClick={() => setViewMode('markdown')}
          >
            <Code className="w-3.5 h-3.5 inline mr-1" />
            <span>Markdown</span>
          </button>
          <button
            type="button"
            className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${viewMode === 'edit' ? 'bg-[var(--accent)] text-[var(--on-accent)] shadow-xs' : 'text-[var(--muted)] hover:text-[var(--ink)]'}`}
            onClick={() => { setLocalMarkdown(result.markdown); setViewMode('edit'); }}
          >
            <Edit3 className="w-3.5 h-3.5 inline mr-1" />
            <span>✏️ Edit Document</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCopy}
            className="text-xs text-[var(--muted)] hover:text-[var(--ink)] flex items-center gap-1 font-medium px-2 py-1"
            title="Copy markdown text to clipboard"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>

      {/* Mode 1: Rendered Document Preview */}
      {viewMode === 'preview' && (
        <div key="preview" className="sop-rendered-document p-4 max-h-[22rem] overflow-y-auto text-xs space-y-4 bg-[var(--surface)] select-text m3-tab-transition">
          {/* Document Header */}
          <div className="border-b border-[var(--line)] pb-3">
            <h3 className="text-sm font-extrabold text-[var(--ink)]">{fields.subject}</h3>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-[11px] text-[var(--muted)]">
              <span><strong>Department:</strong> {fields.department}</span>
              <span>·</span>
              <span><strong>Audience:</strong> {fields.experience}</span>
              <span>·</span>
              <span><strong>Status:</strong> Draft Ready</span>
            </div>
          </div>

          {/* Section 1 */}
          <div className="space-y-1">
            <h4 className="font-bold text-[var(--ink)] flex items-center gap-1.5">
              <span className="w-4 h-4 rounded-full bg-[var(--accent-soft)] text-[var(--accent-ink)] text-[10px] inline-flex items-center justify-center font-bold">1</span>
              <span>Purpose & Objectives</span>
            </h4>
            <p className="text-[var(--muted)] leading-relaxed pl-5 whitespace-pre-wrap">{fields.purpose}</p>
          </div>

          {/* Section 2 */}
          <div className="space-y-1">
            <h4 className="font-bold text-[var(--ink)] flex items-center gap-1.5">
              <span className="w-4 h-4 rounded-full bg-[var(--accent-soft)] text-[var(--accent-ink)] text-[10px] inline-flex items-center justify-center font-bold">2</span>
              <span>Scope & Applicability</span>
            </h4>
            <p className="text-[var(--muted)] leading-relaxed pl-5 whitespace-pre-wrap">{fields.scope}</p>
          </div>

          {/* Section 3 */}
          <div className="space-y-1">
            <h4 className="font-bold text-[var(--ink)] flex items-center gap-1.5">
              <span className="w-4 h-4 rounded-full bg-[var(--accent-soft)] text-[var(--accent-ink)] text-[10px] inline-flex items-center justify-center font-bold">3</span>
              <span>Roles & Responsibilities</span>
            </h4>
            <div className="pl-5 text-[var(--muted)] leading-relaxed">
              <p className="whitespace-pre-wrap">{fields.roles}</p>
            </div>
          </div>

          {/* Section 4 */}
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

          {/* Section 5 */}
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

          {/* Section 6 */}
          <div className="space-y-1">
            <h4 className="font-bold text-[var(--ink)] flex items-center gap-1.5">
              <span className="w-4 h-4 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200 text-[10px] inline-flex items-center justify-center font-bold">6</span>
              <span>Exceptions & Escalation</span>
            </h4>
            <p className="text-[var(--muted)] leading-relaxed pl-5 whitespace-pre-wrap">{fields.exceptions}</p>
          </div>

          {/* Section 7 */}
          <div className="space-y-1">
            <h4 className="font-bold text-[var(--ink)] flex items-center gap-1.5">
              <span className="w-4 h-4 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200 text-[10px] inline-flex items-center justify-center font-bold">7</span>
              <span>Quality Standards & Verification</span>
            </h4>
            <p className="text-[var(--muted)] leading-relaxed pl-5 whitespace-pre-wrap">{fields.quality}</p>
          </div>

          {/* Section 8 */}
          <div className="space-y-1 pt-2 border-t border-[var(--line)] text-[11px] text-[var(--muted)]">
            <p><strong>Governance Mandate:</strong> {fields.governance}</p>
            <p><strong>Reviewer & Final Sign-Off:</strong> {fields.approval}</p>
          </div>
        </div>
      )}

      {/* Mode 2: Raw Markdown Read-Only */}
      {viewMode === 'markdown' && (
        <textarea
          key="markdown"
          readOnly
          value={result.markdown}
          className="w-full text-xs font-mono bg-[var(--surface)] text-[var(--ink)] border-0 resize-y p-3.5 focus:outline-none max-h-[22rem] select-text m3-tab-transition"
          rows={12}
          aria-label="Raw SOP markdown content"
        />
      )}

      {/* Mode 3: Inline Editable Markdown */}
      {viewMode === 'edit' && (
        <div key="edit" className="p-3 bg-[var(--surface)] grid gap-2 m3-tab-transition">
          <p className="text-xs text-[var(--muted)] font-medium">Edit document markdown below. Click save when finished:</p>
          <textarea
            value={localMarkdown}
            onChange={(e) => setLocalMarkdown(e.target.value)}
            className="w-full text-xs font-mono bg-[var(--bg)] text-[var(--ink)] border border-[var(--control-border)] rounded-md p-3 focus:outline-none focus:ring-2 focus:ring-[var(--focus)] max-h-[22rem]"
            rows={12}
            aria-label="Editable SOP markdown"
          />
          <div className="flex justify-end gap-2 pt-1">
            <Button tone="neutral" onClick={() => { setLocalMarkdown(result.markdown); setViewMode('preview'); }}>
              Cancel
            </Button>
            <Button tone="primary" onClick={handleSaveEdit}>
              <Save className="w-3.5 h-3.5 mr-1" />
              <span>Save & Update Preview</span>
            </Button>
          </div>
        </div>
      )}

      {/* Bottom Apply Action Bar */}
      <div className="p-3 border-t border-[var(--line)] bg-[var(--soft)] flex items-center justify-between gap-3">
        <span className="text-xs text-[var(--muted)] font-medium hidden sm:inline">
          Ready to publish into your workspace editor?
        </span>
        <Button
          tone="primary"
          onClick={onApply}
          className="w-full sm:w-auto min-h-[40px] px-5 justify-center text-xs font-bold shadow-xs"
        >
          <FileText className="w-4 h-4 mr-1" />
          <span>⚡ Apply to Document Editor</span>
        </Button>
      </div>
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
    setAppliedNotice('✓ Applied complete SOP to document editor!');
    await persist(progress ? progress.step : 0, { ...fields, ...generatedResult.fields });
  }

  function handleUpdateMarkdown(newMarkdown: string) {
    if (!generatedResult) return;
    setGeneratedResult({
      ...generatedResult,
      markdown: newMarkdown,
      stats: {
        ...generatedResult.stats,
        words: newMarkdown.split(/\s+/).filter(Boolean).length,
      },
    });
    setAppliedNotice('✓ Document edits saved.');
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

        {/* Generated Clean Document Workspace & Edit View */}
        {generatedResult && (
          <div className="generated-result-card animate-fade-in m3-tab-transition">
            <div className="result-header">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <span className="tag tag--success flex items-center gap-1 text-xs">
                    <Check className="w-3.5 h-3.5" />
                    Generated successfully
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

            {/* Clean Document Workspace with Preview & Edit Toggle */}
            <SopCleanWorkspace
              result={generatedResult}
              onUpdateMarkdown={handleUpdateMarkdown}
              onApply={handleInsertIntoEditor}
              onCopy={handleCopyMarkdown}
              copied={copied}
            />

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
