import { useState } from 'react';
import { Button, Input, Select, Stepper } from './ui';

const steps = ['Company name', 'What do you want to create?', 'How many people are on your team?'];
const stepLabels = ['Company', 'Main work', 'Team size'];

export default function WorkspaceWelcome({ workspace, busy, onSave, onClose }: {
  workspace: string;
  busy: boolean;
  onSave: (memory: string) => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState(0);
  const [company, setCompany] = useState(workspace);
  const [goal, setGoal] = useState('');
  const [size, setSize] = useState('');
  function advance(skip: boolean) {
    if (step < steps.length - 1) {
      if (skip && step === 0) setCompany('');
      if (skip && step === 1) setGoal('');
      setStep(step + 1);
      return;
    }
    const memory = [company.trim() && 'Company: ' + company.trim(), goal && 'Main work: ' + goal,
      !skip && size && 'Team size: ' + size].filter(Boolean).join('\n');
    if (memory) onSave(memory);
    else onClose();
  }

  return <section className="panel settings-panel" aria-labelledby="welcome-heading">
    <h2 id="welcome-heading">Set up your workspace</h2>
    <p>Step {step + 1} of {steps.length}. Your answers are saved privately in your Business Memory so you never have to repeat them.</p>
    <Stepper steps={stepLabels} current={step} />
    {step === 0 && <Input label={steps[0]} value={company} onChange={event => setCompany(event.target.value)} maxLength={120} />}
    {step === 1 && <Select label={steps[1]} value={goal} onChange={event => setGoal(event.target.value)}>
      <option value="">Choose an option</option><option>Procedures</option><option>Client reports</option><option>Both</option>
    </Select>}
    {step === 2 && <Select label={steps[2]} value={size} onChange={event => setSize(event.target.value)}>
      <option value="">Choose an option</option><option>Just me</option><option>2–5</option><option>6–15</option><option>16 or more</option>
    </Select>}
    <div className="flex flex-wrap gap-2">
      {step > 0 && <Button disabled={busy} onClick={() => setStep(step - 1)}>Back</Button>}
      <Button disabled={busy} onClick={() => advance(true)}>Skip question</Button>
      <Button disabled={busy} tone="primary" onClick={() => advance(false)}>{step === steps.length - 1 ? 'Save answers' : 'Continue setup'}</Button>
      <Button disabled={busy} tone="quiet" onClick={onClose}>Skip setup</Button>
    </div>
  </section>;
}
