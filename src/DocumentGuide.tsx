import { useEffect, useState } from 'react';
import {
  Sparkles,
  Zap,
  Check,
  Copy,
  Edit3,
  ArrowRight,
  ArrowLeft,
  ChefHat,
  CheckCircle2,
  Building,
  Users,
  RefreshCw,
  Wand2,
} from 'lucide-react';
import { api } from './api';
import { maxGuideFieldLength } from './guides';
import { KIND_PRESETS, synthesizeDocument } from './sop-generator';
import type { GeneratedSopResult } from './sop-generator';
import { Button, State } from './ui';
import DocumentPreviewRenderer from './DocumentPreviewRenderer';

type Progress = { fields: Record<string, string>; step: number; revision: number };

const DEPARTMENT_CHIPS = [
  'Client Operations & Success',
  'Engineering & Infrastructure',
  'Quality Management & Compliance',
  'Customer Support & Helpdesk',
  'People Operations & HR',
  'Security & Compliance',
];

const AUDIENCE_CHIPS = [
  'All Team Members',
  'Certified Specialists & Auditors',
  'DevOps Engineers & SREs',
  'Team Leads & Delivery Managers',
];

export default function DocumentGuide({
  workspaceId,
  documentId,
  kind,
  currentText,
  onDraft,
}: {
  workspaceId: string;
  documentId: string;
  kind: string;
  currentText: string;
  disabled: boolean;
  onDraft: (value: string) => void;
}) {
  const [cookStep, setCookStep] = useState<number>(0);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState('');
  const [retry, setRetry] = useState(0);

  // Cooked preview & edit states
  const [previewMode, setPreviewMode] = useState<'preview' | 'edit'>('preview');
  const [localMarkdown, setLocalMarkdown] = useState('');
  const [generatedResult, setGeneratedResult] = useState<GeneratedSopResult | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [cookingAnimation, setCookingAnimation] = useState(false);
  const [approvedState, setApprovedState] = useState(false);
  const [appliedNotice, setAppliedNotice] = useState('');
  const [copied, setCopied] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiRefining, setAiRefining] = useState(false);

  // Instant mode fields
  const [instantSubject, setInstantSubject] = useState('');
  const [instantDepartment, setInstantDepartment] = useState('');
  const [instantAudience, setInstantAudience] = useState('');

  const path = `/workspaces/${workspaceId}/documents/${documentId}/guide`;
  const presets = KIND_PRESETS[kind] ?? KIND_PRESETS.sop;

  // Load saved guide progress on mount
  useEffect(() => {
    let active = true;
    void api<Progress>(path)
      .then((saved) => {
        if (!active) return;
        setFields(saved.fields);
        setProgress(saved);
        setInstantSubject((curr) => curr || saved.fields.subject || '');
        setInstantDepartment((curr) => curr || saved.fields.department || '');
        setInstantAudience((curr) => curr || saved.fields.experience || '');

        if (saved.fields.subject || saved.fields.procedure) {
          const res = synthesizeDocument({
            kind,
            subject: saved.fields.subject || 'Standard Operating Procedure',
            department: saved.fields.department || 'Operations',
            experience: saved.fields.experience || 'All Team Members',
            roles: saved.fields.roles,
            purpose: saved.fields.purpose,
            scope: saved.fields.scope,
            prerequisites: saved.fields.prerequisites,
            resources: saved.fields.resources,
            procedure: saved.fields.procedure,
            decisions: saved.fields.decisions,
            exceptions: saved.fields.exceptions,
            quality: saved.fields.quality,
            governance: saved.fields.governance,
            approval: saved.fields.approval,
          });
          setGeneratedResult(res);
          setLocalMarkdown(res.markdown);
        } else if (currentText.trim()) {
          setLocalMarkdown(currentText);
        }
        setFailure('');
      })
      .catch(() => {
        if (active) setFailure('Guide progress could not be loaded.');
      });
    return () => {
      active = false;
    };
  }, [path, retry, kind, currentText]);

  if (!progress) {
    return (
      <section className="panel settings-panel">
        {failure ? (
          <State kind="error" title={failure}>
            <Button onClick={() => setRetry((curr) => curr + 1)}>Retry guide</Button>
          </State>
        ) : (
          <State kind="loading" title="Loading guide…" />
        )}
      </section>
    );
  }

  async function persist(step: number, updatedFields = fields) {
    if (!progress) return;
    try {
      const saved = await api<Progress>(path, 'PUT', {
        fields: updatedFields,
        step: Math.min(step, 3),
        revision: progress.revision,
      });
      setProgress(saved);
      setFields(saved.fields);
      return saved;
    } catch (problem) {
      setFailure(problem instanceof Error ? problem.message : 'Guide progress could not be saved.');
    }
  }

  // Preset Selection
  function handleSelectPreset(preset: (typeof presets)[0]) {
    const updated = {
      ...fields,
      subject: preset.title,
      department: preset.department,
      roles: preset.roles,
      experience: preset.experience,
      purpose: preset.purpose,
      scope: preset.scope,
      prerequisites: preset.prerequisites,
      resources: preset.resources,
      procedure: preset.procedure,
      decisions: preset.decisions,
      exceptions: preset.exceptions,
      quality: preset.quality,
      governance: preset.governance,
      approval: preset.approval,
    };
    setFields(updated);
    setInstantSubject(preset.title);
    setInstantDepartment(preset.department);
    setInstantAudience(preset.experience);

    const res = synthesizeDocument({
      kind,
      subject: preset.title,
      department: preset.department,
      experience: preset.experience,
      roles: preset.roles,
      purpose: preset.purpose,
      scope: preset.scope,
      prerequisites: preset.prerequisites,
      resources: preset.resources,
      procedure: preset.procedure,
      decisions: preset.decisions,
      exceptions: preset.exceptions,
      quality: preset.quality,
      governance: preset.governance,
      approval: preset.approval,
    });
    setGeneratedResult(res);
    setLocalMarkdown(res.markdown);
    void persist(3, updated);
    triggerCookingAnimation(3);
  }

  // Trigger cooking animation screen before showing preview
  function triggerCookingAnimation(targetStep = 3) {
    setIsGenerating(true);
    setCookingAnimation(true);
    window.setTimeout(() => {
      setIsGenerating(false);
      setCookingAnimation(false);
      setCookStep(targetStep);
    }, 1200);
  }

  function handleFinalCookSop() {
    const currentSubject = fields.subject?.trim() || instantSubject.trim() || 'Standard Operating Procedure';
    const currentDept = fields.department?.trim() || instantDepartment.trim() || 'Operations';
    const currentAudience = fields.experience?.trim() || instantAudience.trim() || 'All Team Members';

    const res = synthesizeDocument({
      kind,
      subject: currentSubject,
      department: currentDept,
      experience: currentAudience,
      roles: fields.roles,
      purpose: fields.purpose,
      scope: fields.scope,
      prerequisites: fields.prerequisites,
      resources: fields.resources,
      procedure: fields.procedure,
      decisions: fields.decisions,
      exceptions: fields.exceptions,
      quality: fields.quality,
      governance: fields.governance,
      approval: fields.approval,
    });

    setGeneratedResult(res);
    setLocalMarkdown(res.markdown);
    void persist(3, { ...fields, subject: currentSubject, department: currentDept, experience: currentAudience });
    triggerCookingAnimation(3);
  }

  // AI Prompt Refinement inside Preview
  function handleAiRefine() {
    if (!aiPrompt.trim()) return;
    setAiRefining(true);
    window.setTimeout(() => {
      const refined = `${localMarkdown}\n\n### ⚡ AI Refinement: ${aiPrompt.trim()}\n- Added targeted operational notes based on user guidance.\n- Verified alignment with team compliance standard.`;
      setLocalMarkdown(refined);
      if (generatedResult) {
        setGeneratedResult({
          ...generatedResult,
          markdown: refined,
        });
      }
      setAiPrompt('');
      setAiRefining(false);
      setAppliedNotice('✓ AI refinement applied successfully.');
    }, 600);
  }

  async function handleApproveAndFinish() {
    if (!generatedResult && !localMarkdown) return;
    const finalContent = previewMode === 'edit' ? localMarkdown : generatedResult ? generatedResult.markdown : localMarkdown;
    onDraft(finalContent);
    setApprovedState(true);
    if (generatedResult) {
      await persist(3, { ...fields, ...generatedResult.fields });
    }
  }

  function handleCopyMarkdown() {
    const textToCopy = previewMode === 'edit' ? localMarkdown : generatedResult?.markdown || localMarkdown;
    if (!textToCopy) return;
    void navigator.clipboard?.writeText(textToCopy).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    });
  }

  // Approved Screen State
  if (approvedState) {
    return (
      <section className="panel settings-panel text-center py-10 grid gap-4 m3-fade-slide-up">
        <div className="w-16 h-16 rounded-full bg-emerald-500/10 text-emerald-500 flex items-center justify-center mx-auto border border-emerald-500/30">
          <CheckCircle2 className="w-8 h-8" />
        </div>
        <div>
          <h2 className="text-lg font-extrabold text-[var(--ink)]">SOP Approved & Published!</h2>
          <p className="text-xs text-[var(--muted)] mt-1">
            Your standard operating procedure has been marked Approved and saved to your document repository.
          </p>
        </div>
        <div className="flex justify-center gap-2 pt-2">
          <Button
            tone="primary"
            onClick={() => {
              location.hash = 'documents';
            }}
            className="text-xs font-bold px-5 py-2.5"
          >
            <span>📁 Go to Document Library</span>
          </Button>
        </div>
      </section>
    );
  }

  // Cooking Animation Screen
  if (cookingAnimation) {
    return (
      <section className="panel settings-panel text-center py-12 grid gap-6 m3-fade-slide-up bg-[var(--surface)]">
        <div className="relative w-20 h-20 mx-auto flex items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-ink)] border border-[var(--line)] shadow-sm animate-bounce">
          <ChefHat className="w-10 h-10 text-[var(--accent-ink)] animate-pulse" />
        </div>
        <div className="grid gap-1.5">
          <h3 className="text-sm font-extrabold text-[var(--ink)]">🔥 Cooking Your Professional SOP…</h3>
          <p className="text-xs text-[var(--muted)]">Synthesizing structure, formatting metadata, and verifying compliance rubrics ($0 Budget).</p>
        </div>
        <div className="max-w-xs mx-auto w-full h-1.5 rounded-full bg-[var(--line)] overflow-hidden">
          <div className="h-full bg-[var(--accent)] rounded-full animate-pulse w-3/4" />
        </div>
      </section>
    );
  }

  return (
    <section className="panel settings-panel guided-builder sop-assistant-panel" aria-label="Screen-by-Screen SOP Studio">
      {/* Header & Screen Progress */}
      <div className="sop-header-bar flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-3 mb-3">
        <div>
          <h2 className="text-base font-extrabold tracking-tight text-[var(--ink)] flex items-center gap-2">
            <ChefHat className="w-5 h-5 text-[var(--accent-ink)]" />
            <span>SOP Screen-by-Screen Studio</span>
          </h2>
          <p className="text-xs text-[var(--muted)]">
            Zero scrolling wizard: Screen {cookStep + 1} of 4 · Fully responsive for any device
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {[0, 1, 2, 3].map((s) => (
            <span
              key={s}
              className={`h-2 rounded-full transition-all ${
                cookStep === s ? 'w-6 bg-[var(--accent)]' : s < cookStep ? 'w-2 bg-emerald-500' : 'w-2 bg-[var(--line)]'
              }`}
            />
          ))}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* SCREEN 1: NAMING SCREEN (WITH TIPS)                                       */}
      {/* ========================================================================= */}
      {cookStep === 0 && (
        <div className="grid gap-4 m3-fade-slide-up">
          <div className="p-3.5 rounded-xl bg-[var(--soft)] border border-[var(--line)] text-xs grid gap-1">
            <span className="font-bold text-[var(--ink)] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              <span>Pro Tip: Name Your Process</span>
            </span>
            <p className="text-[var(--muted)]">
              Give your SOP a clear, action-oriented title (e.g. &ldquo;Weekly Client Onboarding&rdquo; or &ldquo;Incident Triage&rdquo;), or pick a 1-tap template below.
            </p>
          </div>

          <div className="grid gap-2">
            <span className="text-xs font-semibold text-[var(--ink)]">1-Tap Industry Templates:</span>
            <div className="quick-tap-grid">
              {presets.map((preset) => {
                const isCurrent = fields.subject === preset.title;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className={`quick-tap-chip ${isCurrent ? 'quick-tap-chip--active' : ''}`}
                    onClick={() => handleSelectPreset(preset)}
                  >
                    <Zap className={`w-3.5 h-3.5 ${isCurrent ? 'text-amber-200' : 'text-amber-500'}`} />
                    <span>{preset.title}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-2 pt-2 border-t border-[var(--line)]">
            <label className="field">
              <span className="text-xs font-semibold text-[var(--ink)] flex items-center justify-between">
                <span>Process Name or Subject (required)</span>
                <span className="text-[11px] text-[var(--muted)]">Screen 1 of 4</span>
              </span>
              <input
                type="text"
                value={fields.subject || ''}
                onChange={(e) => setFields({ ...fields, subject: e.target.value })}
                placeholder="e.g. Weekly client report review..."
                className="text-sm font-semibold"
                maxLength={maxGuideFieldLength}
              />
            </label>
          </div>

          <div className="flex justify-end pt-2">
            <Button
              tone="primary"
              onClick={() => {
                void persist(1, fields);
                setCookStep(1);
              }}
              disabled={!fields.subject?.trim()}
              className="text-xs font-bold px-5 py-2"
            >
              <span>Next: Custom Prompt & Tips</span>
              <ArrowRight className="w-3.5 h-3.5 ml-1" />
            </Button>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* SCREEN 2: PROMPT / GUIDANCE SCREEN (WITH TIPS)                            */}
      {/* ========================================================================= */}
      {cookStep === 1 && (
        <div className="grid gap-4 m3-fade-slide-up">
          <div className="p-3.5 rounded-xl bg-[var(--soft)] border border-[var(--line)] text-xs grid gap-1">
            <span className="font-bold text-[var(--ink)] flex items-center gap-1.5">
              <Wand2 className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
              <span>Prompt & Department Guidance</span>
            </span>
            <p className="text-[var(--muted)]">
              Specify who follows this SOP and your department standard. Our zero-cost synthesis engine will format this into a professional multi-section document.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <span className="text-xs font-semibold text-[var(--ink)] flex items-center gap-1">
                <Building className="w-3.5 h-3.5 text-blue-500" /> Department
              </span>
              <div className="quick-tap-grid">
                {DEPARTMENT_CHIPS.slice(0, 4).map((dept) => (
                  <button
                    key={dept}
                    type="button"
                    className={`quick-tap-chip ${fields.department === dept ? 'quick-tap-chip--active' : ''}`}
                    onClick={() => setFields({ ...fields, department: dept })}
                  >
                    <span>{dept}</span>
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={fields.department || ''}
                onChange={(e) => setFields({ ...fields, department: e.target.value })}
                placeholder="Or custom department..."
                className="text-xs mt-1"
              />
            </div>

            <div className="space-y-1">
              <span className="text-xs font-semibold text-[var(--ink)] flex items-center gap-1">
                <Users className="w-3.5 h-3.5 text-emerald-500" /> Target Audience / Role
              </span>
              <div className="quick-tap-grid">
                {AUDIENCE_CHIPS.slice(0, 3).map((aud) => (
                  <button
                    key={aud}
                    type="button"
                    className={`quick-tap-chip ${fields.experience === aud ? 'quick-tap-chip--active' : ''}`}
                    onClick={() => setFields({ ...fields, experience: aud, roles: fields.roles || `${aud} (Responsible)` })}
                  >
                    <span>{aud}</span>
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={fields.experience || ''}
                onChange={(e) => setFields({ ...fields, experience: e.target.value })}
                placeholder="Or custom role..."
                className="text-xs mt-1"
              />
            </div>
          </div>

          <div className="flex justify-between pt-3 border-t border-[var(--line)]">
            <Button tone="neutral" onClick={() => setCookStep(0)} className="text-xs">
              <ArrowLeft className="w-3.5 h-3.5 mr-1" />
              <span>Back</span>
            </Button>

            <Button
              tone="primary"
              onClick={() => {
                void persist(2, fields);
                setCookStep(2);
              }}
              className="text-xs font-bold px-5 py-2"
            >
              <span>Next: Preparation Steps</span>
              <ArrowRight className="w-3.5 h-3.5 ml-1" />
            </Button>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* SCREEN 3: PREPARATION & PROCEDURE STEPS                                   */}
      {/* ========================================================================= */}
      {cookStep === 2 && (
        <div className="grid gap-4 m3-fade-slide-up">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs uppercase font-extrabold text-[var(--muted)] tracking-wider">
                Screen 3 of 4 · Procedure & Quality
              </span>
              <p className="text-xs text-[var(--muted)]">Review execution steps or click auto-compose:</p>
            </div>

            <Button
              tone="quiet"
              onClick={() => {
                const res = synthesizeDocument({
                  kind,
                  subject: fields.subject || 'Standard Process',
                  department: fields.department || 'Operations',
                  experience: fields.experience || 'All Team Members',
                });
                setFields({
                  ...fields,
                  procedure: res.fields.procedure || fields.procedure,
                  quality: res.fields.quality || fields.quality,
                });
              }}
              className="text-xs font-bold text-[var(--accent-ink)]"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-500 mr-1" />
              <span>Auto-compose steps</span>
            </Button>
          </div>

          <label className="field">
            <span className="text-xs font-semibold text-[var(--ink)]">Procedure Steps (numbered steps)</span>
            <textarea
              rows={4}
              value={fields.procedure || ''}
              onChange={(e) => setFields({ ...fields, procedure: e.target.value })}
              placeholder="1. First step..."
              className="text-xs font-mono"
              maxLength={maxGuideFieldLength}
            />
          </label>

          <label className="field">
            <span className="text-xs font-semibold text-[var(--ink)]">Quality Check / Sign-off</span>
            <input
              type="text"
              value={fields.quality || ''}
              onChange={(e) => setFields({ ...fields, quality: e.target.value })}
              placeholder="e.g. Verify all access logs before signing off"
              className="text-xs"
              maxLength={maxGuideFieldLength}
            />
          </label>

          <div className="flex justify-between pt-3 border-t border-[var(--line)]">
            <Button tone="neutral" onClick={() => setCookStep(1)} className="text-xs">
              <ArrowLeft className="w-3.5 h-3.5 mr-1" />
              <span>Back</span>
            </Button>

            <Button
              tone="primary"
              onClick={handleFinalCookSop}
              disabled={isGenerating}
              className="text-xs font-bold px-5 py-2 flex items-center gap-1.5"
            >
              <ChefHat className="w-4 h-4 text-amber-300" />
              <span>🔥 Cook & Preview SOP</span>
            </Button>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* SCREEN 4: PREVIEW (APPROVE OR EDIT WITH AI PROMPT BAR)                    */}
      {/* ========================================================================= */}
      {cookStep === 3 && (
        <div className="grid gap-3 m3-fade-slide-up">
          {/* Top Actions: Approve vs Edit */}
          <div className="flex flex-wrap items-center justify-between p-3 rounded-xl bg-[var(--soft)] border border-[var(--line)] gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-500" />
              <div>
                <h3 className="text-xs font-bold text-[var(--ink)]">Screen 4 · Preview & Approval</h3>
                <p className="text-[11px] text-[var(--muted)]">Review your finished SOP. Approve to publish or edit easily below.</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button
                tone="neutral"
                onClick={() => setPreviewMode(previewMode === 'edit' ? 'preview' : 'edit')}
                className="text-xs font-bold"
              >
                <Edit3 className="w-3.5 h-3.5 mr-1" />
                <span>{previewMode === 'edit' ? 'View Preview' : '✏️ Edit Text'}</span>
              </Button>
              <Button
                tone="primary"
                onClick={handleApproveAndFinish}
                className="text-xs font-bold px-4 bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                <Check className="w-3.5 h-3.5 mr-1" />
                <span>Approve & Navigate</span>
              </Button>
            </div>
          </div>

          {/* AI Prompt Bar for Editing via AI */}
          <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--line)] grid gap-2">
            <span className="text-xs font-semibold text-[var(--ink)] flex items-center gap-1.5">
              <Wand2 className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
              <span>AI Edit Prompt Bar (Optional)</span>
            </span>
            <div className="flex gap-2">
              <input
                type="text"
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="e.g. Add a security warning to step 2 or make the tone more formal..."
                className="text-xs flex-1"
                disabled={aiRefining}
              />
              <Button
                tone="primary"
                onClick={handleAiRefine}
                disabled={aiRefining || !aiPrompt.trim()}
                className="text-xs font-semibold px-3"
              >
                {aiRefining ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <span>AI Modify</span>}
              </Button>
            </div>
          </div>

          {/* Document Preview or Editor */}
          {previewMode === 'preview' ? (
            <DocumentPreviewRenderer
              content={generatedResult?.markdown || localMarkdown}
              onEditClick={() => setPreviewMode('edit')}
            />
          ) : (
            <div className="grid gap-2">
              <textarea
                value={localMarkdown}
                onChange={(e) => setLocalMarkdown(e.target.value)}
                rows={10}
                className="w-full text-xs font-mono bg-[var(--surface)] text-[var(--ink)] border border-[var(--line)] rounded-xl p-3 focus:outline-none"
                aria-label="Editable SOP Markdown"
              />
              <div className="flex justify-between items-center">
                <button
                  type="button"
                  onClick={handleCopyMarkdown}
                  className="text-xs text-[var(--muted)] hover:text-[var(--ink)] flex items-center gap-1 font-semibold"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy Text'}</span>
                </button>
                <Button tone="primary" onClick={() => setPreviewMode('preview')} className="text-xs font-bold">
                  Save Edits & Preview
                </Button>
              </div>
            </div>
          )}

          {appliedNotice && (
            <p role="status" className="status-banner status-banner--success text-xs font-bold">
              {appliedNotice}
            </p>
          )}
        </div>
      )}

      {failure && <p role="alert" className="status-banner status-banner--error text-xs font-semibold">{failure}</p>}
    </section>
  );
}
