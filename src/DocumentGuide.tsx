import { useEffect, useRef, useState } from 'react';
import { api } from './api';
import { documentGuides, maxGuideFieldLength } from './guides';
import { Button, State } from './ui';
import { DraftingTools } from './WorkspaceTools';

type Progress = { fields: Record<string, string>; step: number; revision: number };

export default function DocumentGuide({ workspaceId, documentId, kind, currentText, disabled, onDraft }: {
  workspaceId: string;
  documentId: string;
  kind: string;
  currentText: string;
  disabled: boolean;
  onDraft: (value: string) => void;
}) {
  const [progress, setProgress] = useState<Progress | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [retry, setRetry] = useState(0);
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const path = '/workspaces/' + workspaceId + '/documents/' + documentId + '/guide';
  const guide = documentGuides[kind];

  useEffect(() => {
    let active = true;
    void api<Progress>(path).then((saved) => {
      if (!active) return;
      setFields(saved.fields);
      setProgress(saved);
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

  async function persist(step: number) {
    if (!progress) return;
    setSaving(true);
    setFailure('');
    setMessage('');
    try {
      const saved = await api<Progress>(path, 'PUT', { fields, step, revision: progress.revision });
      setProgress(saved);
      setFields(saved.fields);
      setMessage('Guide progress saved.');
      if (step !== progress.step) requestAnimationFrame(() => stepHeading.current?.focus());
    } catch (problem) {
      setFailure(problem instanceof Error ? problem.message : 'Guide progress could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  return <section className="panel settings-panel guided-builder">
    <h2>{kind === 'sop' ? 'SOP guide' : 'Document guide'}</h2>
    <p>Step {progress.step + 1} of {guide.steps.length}</p>
    <progress aria-label="Document guide progress" max={guide.steps.length} value={progress.step + 1} />
    <h3 ref={stepHeading} tabIndex={-1}>{stage.title}</h3>
    {last ? <>
      <p>Review your saved inputs and create a draft. You can edit it before sending it for review.</p>
      <dl className="document-details">
        {guide.steps.flatMap(({ fields: definitions }) => definitions
          .filter(({ key }) => fields[key])
          .map(({ key, label }) => <div key={key}><dt>{label}</dt><dd>{fields[key]}</dd></div>))}
      </dl>
      <DraftingTools workspaceId={workspaceId} kind={kind} documentId={documentId} currentText={currentText}
        disabled={disabled || saving} onDraft={onDraft} />
      <Button disabled={disabled || saving} onClick={() => void persist(progress.step - 1)}>Back</Button>
    </> : <form className="grid gap-3" onSubmit={(event) => {
      event.preventDefault();
      void persist(progress.step + 1);
    }}>
      {stage.fields.map(({ key, label, required }) => <label className="field" key={key}>{label}
        <textarea value={fields[key] ?? ''} onChange={(event) => setFields({ ...fields, [key]: event.target.value })}
          required={required} maxLength={maxGuideFieldLength} readOnly={disabled || saving} />
      </label>)}
      <div className="flex flex-wrap gap-2">
        {progress.step > 0 && <Button disabled={disabled || saving} onClick={() => void persist(progress.step - 1)}>Back</Button>}
        <Button disabled={disabled || saving || !changed} onClick={() => void persist(progress.step)}>Save progress</Button>
        <Button type="submit" tone="primary" disabled={disabled || saving}>Continue</Button>
      </div>
    </form>}
    {failure && <p role="alert">{failure}</p>}
    <p role="status">{saving ? 'Saving guide progress…' : changed ? 'Unsaved guide changes' : message}</p>
  </section>;
}
