import { Component, useLayoutEffect, useId, useRef } from 'react';
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, Ref, SelectHTMLAttributes } from 'react';
import { X } from 'lucide-react';

export function Button({ className = '', tone = 'neutral', ...props }:
  ButtonHTMLAttributes<HTMLButtonElement> & { tone?: 'primary' | 'neutral' | 'quiet' }) {
  return <button type="button" {...props} className={`button button--${tone} ${className}`} />;
}

export function Input({ label, hint, error, ref, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; error?: string; ref?: Ref<HTMLInputElement> }) {
  const fieldId = useId();
  const hintId = useId();
  const errorId = useId();
  const id = props.id ?? fieldId;
  const describedBy = [props['aria-describedby'], error ? errorId : undefined, hint ? hintId : undefined].filter(Boolean).join(' ') || undefined;
  return <div className="field">
    <label htmlFor={id}>{label}</label>
    <input
      {...props}
      id={id}
      ref={ref}
      aria-invalid={error ? 'true' : props['aria-invalid']}
      aria-describedby={describedBy}
    />
    {error && <p id={errorId} className="field-error">{error}</p>}
    {hint && <span id={hintId} className="field-hint">{hint}</span>}
  </div>;
}

export function Select({ label, hint, error, children, ...props }:
  SelectHTMLAttributes<HTMLSelectElement> & { label: string; hint?: string; error?: string }) {
  const fieldId = useId();
  const hintId = useId();
  const errorId = useId();
  const id = props.id ?? fieldId;
  const describedBy = [props['aria-describedby'], error ? errorId : undefined, hint ? hintId : undefined].filter(Boolean).join(' ') || undefined;
  return <div className="field">
    <label htmlFor={id}>{label}</label>
    <select
      {...props}
      id={id}
      aria-invalid={error ? 'true' : props['aria-invalid']}
      aria-describedby={describedBy}
    >{children}</select>
    {error && <p id={errorId} className="field-error">{error}</p>}
    {hint && <span id={hintId} className="field-hint">{hint}</span>}
  </div>;
}

export function Stepper({ steps, current, onSelect, disabled = false }: {
  steps: readonly string[];
  current: number;
  onSelect?: (index: number) => void;
  disabled?: boolean;
}) {
  return <ol className="stepper-list" aria-label="Progress steps">
    {steps.map((label, index) => {
      const done = index < current;
      const active = index === current;
      const stateClass = active ? 'stepper-item--current' : done ? 'stepper-item--done' : '';
      const content = <>
        <span className="stepper-index" aria-hidden="true">{done ? '✓' : index + 1}</span>
        <span>{label}</span>
      </>;
      return <li key={label}>
        {onSelect && !active ? <button type="button" className={`stepper-item ${stateClass}`} disabled={disabled}
          aria-current={active ? 'step' : undefined} onClick={() => onSelect(index)}>
          {content}
        </button> : <div className={`stepper-item ${stateClass}`} aria-current={active ? 'step' : undefined}>
          {content}
        </div>}
      </li>;
    })}
  </ol>;
}

export function Dialog({ title, onClose, children, id, sheet = false, className = '', fallbackFocus }: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  id?: string;
  sheet?: boolean;
  className?: string;
  fallbackFocus?: { current: HTMLElement | null };
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const previous = document.activeElement;
    const fallback = fallbackFocus?.current;
    dialog.showModal();
    return () => {
      dialog.close();
      if (previous instanceof HTMLElement && previous.getClientRects().length) previous.focus();
      else fallback?.focus();
    };
  }, [fallbackFocus]);

  return (
    <dialog
      ref={ref}
      id={id}
      className={[sheet ? 'dialog dialog--sheet' : 'dialog', className].filter(Boolean).join(' ')}
      aria-labelledby={heading}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onKeyDown={(event) => {
        if (event.key !== 'Tab' || event.defaultPrevented) return;
        const stops = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
          'a[href], button, input, select, textarea, summary, [tabindex]',
        )).filter(element => element.tabIndex >= 0 && !element.matches(':disabled') && element.getClientRects().length);
        const first = stops[0];
        const last = stops.at(-1);
        if (!first || !last) return;
        if (event.shiftKey ? document.activeElement === first : document.activeElement === last) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        }
      }}
    >
      <div className="dialog-heading">
        <h2 id={heading}>{title}</h2>
        <Button tone="quiet" aria-label="Close dialog" onClick={onClose}><X aria-hidden="true" size={19} /></Button>
      </div>
      <div className="dialog-content">{children}</div>
    </dialog>
  );
}

export function State({ kind, title, children }: {
  kind: 'empty' | 'loading' | 'error';
  title: string;
  children?: ReactNode;
}) {
  const role = kind === 'error' ? 'alert' : kind === 'loading' ? 'status' : undefined;
  return <div className="state" role={role}>
    <h2>{title}</h2>{children}
  </div>;
}

export function Toast({ message, tone = 'success', onDismiss }: {
  message: string;
  tone?: 'success' | 'info' | 'warning';
  onDismiss: () => void;
}) {
  if (!message) return null;
  return (
    <div className={`workspace-toast workspace-toast--${tone}`} role="status" aria-live="polite">
      <span>{message}</span>
      <button type="button" className="workspace-toast-close" aria-label="Dismiss notification" onClick={onDismiss}>
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(error: unknown) {
    if (typeof window !== 'undefined') {
      const msg = String((error as { message?: string })?.message || '');
      if (
        msg.includes('dynamically imported module') ||
        msg.includes('Loading chunk') ||
        msg.includes('preloadError') ||
        msg.includes('default in') ||
        msg.includes('Expected the result of a dynamic import') ||
        msg.includes('default export') ||
        msg.includes('Failed to fetch')
      ) {
        const key = 'scribeops_chunk_err_reload';
        if (!sessionStorage.getItem(key)) {
          sessionStorage.setItem(key, '1');
          window.location.reload();
          return { failed: false };
        }
      }
    }
    return { failed: true };
  }

  render() {
    if (this.state.failed) return (
      <main className="fatal">
        <State kind="error" title="The workspace couldn't load.">
          <p>Reload the page to try again.</p>
          <Button
            tone="primary"
            onClick={() => {
              sessionStorage.removeItem('scribeops_chunk_err_reload');
              window.location.reload();
            }}
          >
            Reload workspace
          </Button>
        </State>
      </main>
    );
    return this.props.children;
  }
}
