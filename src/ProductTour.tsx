import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { Button } from './ui';

const steps = [
  { id: 'tour-welcome', title: 'Start with a sample', text: 'Open the sample workspace to browse documents and see how a draft becomes an approved report.' },
  { id: 'business-memory', title: 'Save how your team works', text: 'Business Memory keeps your brand voice and reporting standards together. You choose which guidance to include in a draft.' },
  { id: 'how-it-works', title: 'Turn input into a finished document', text: 'Choose a guided SOP or import report metrics, then review the draft before exporting a branded PDF.' },
  { id: 'home-plans', title: 'Compare the plans', text: 'Check seats, Business Memory profiles, and draft allowances for Starter, Professional, and Business.' },
  { id: 'site-questions', title: 'Find an answer', text: 'Open a question to learn about supported files, AI, and what you can try in this private preview.' },
];

export default function ProductTour({ onClose }: { onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const step = steps[index];
  useEffect(() => {
    const target = document.getElementById(step.id);
    target?.classList.add('tour-highlight');
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    target?.scrollIntoView({ block: 'start', behavior: reduce ? 'instant' : 'smooth' });
    heading.current?.focus({ preventScroll: true });
    return () => target?.classList.remove('tour-highlight');
  }, [step.id]);
  useEffect(() => {
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) onClose();
    }
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [onClose]);

  return <aside className="product-tour" aria-labelledby="tour-title">
    <div className="tour-top"><span>Product tour · {index + 1} of {steps.length}</span>
      <Button tone="quiet" aria-label="Close product tour" onClick={onClose}><X size={18} aria-hidden="true" /></Button></div>
    <div key={step.id} className="tour-copy">
      <h2 id="tour-title" ref={heading} tabIndex={-1}>{step.title}</h2><p>{step.text}</p>
    </div>
    <div className="tour-actions">
      {index > 0 && <Button onClick={() => setIndex(index - 1)}>Back</Button>}
      {index < steps.length - 1
        ? <Button tone="primary" onClick={() => setIndex(index + 1)}>Next</Button>
        : <Button tone="primary" onClick={onClose}>Finish</Button>}
    </div>
  </aside>;
}
