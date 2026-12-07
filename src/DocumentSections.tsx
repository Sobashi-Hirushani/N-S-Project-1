import { useState } from 'react';
import { documentGuides } from './guides';
import { Button } from './ui';

const headings = documentGuides.sop.headings;

export default function DocumentSections({ content, onChange }: { content: string; onChange: (content: string) => void }) {
  const [editing, setEditing] = useState<number | null>(null);
  const [replacement, setReplacement] = useState('');
  const lines = content.split('\n');
  const indexes = lines.flatMap((line, index) => (headings.includes(line.trim()) || line.trim() === 'Workspace guidance') ? [index] : []);
  if (!indexes.length) return null;

  return <details className="panel settings-panel">
    <summary>Rewrite individual sections</summary>
    {indexes.map((start, index) => {
      if (!headings.includes(lines[start].trim())) return null;
      const end = indexes[index + 1] ?? lines.length;
      const text = lines.slice(start + 1, end).join('\n').trim();
      return <section key={start} className="grid gap-2">
        <h3>{lines[start]}</h3>
        {editing === start ? <>
          <label className="field">Replacement text
            <textarea value={replacement} onChange={event => setReplacement(event.target.value)} maxLength={16000} />
          </label>
          <Button onClick={() => {
            const next = [...lines.slice(0, start + 1), replacement.trim(), ...(end < lines.length ? [''] : []), ...lines.slice(end)].join('\n');
            if (next.length > 16000) return;
            onChange(next);
            setEditing(null);
          }}>Apply rewrite</Button>
          <Button tone="quiet" onClick={() => setEditing(null)}>Cancel rewrite</Button>
          {content.length - text.length + replacement.length > 16000 && <p role="alert">Shorten this section to fit the document limit.</p>}
        </> : <Button tone="quiet" onClick={() => { setEditing(start); setReplacement(text); }}>Rewrite {lines[start].toLowerCase()}</Button>}
      </section>;
    })}
  </details>;
}
