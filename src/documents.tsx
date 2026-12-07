import { useState } from 'react';
import type { Ref } from 'react';
import { FileText } from 'lucide-react';
import { documents } from './demo';
import type { Document } from './demo';
import { Button, Input, Select, State } from './ui';

export function DocumentList({ items, onOpen }: { items: readonly Document[]; onOpen: (item: Document) => void }) {
  if (!items.length) return <State kind="empty" title="No matching documents"><p>Try a different title, document type or client name.</p></State>;

  return <ul className="document-list">
    {items.map((item) => <li key={item.id} className="document-row">
      <div className="row-title">
        <span className="tile tile--small"><FileText size={17} aria-hidden="true" /></span>
        <div><h3>{item.title}</h3><p>{item.type} · {item.context}</p></div>
      </div>
      <div className="row-meta">
        <span className={`tag ${item.status === 'Verified' ? 'tag--success' : item.status === 'Needs review' ? 'tag--warning' : ''}`}>{item.status}</span>
        <span className="muted text-xs">{item.updated}</span>
      </div>
      <Button aria-label={`Preview ${item.title}`} onClick={() => onOpen(item)}>Preview</Button>
    </li>)}
  </ul>;
}

export function DocumentBrowser({ onOpen, searchRef }: {
  onOpen: (item: Document) => void;
  searchRef: Ref<HTMLInputElement>;
}) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('All statuses');
  const search = query.trim().toLowerCase();
  const results = documents.filter((item) =>
    (status === 'All statuses' || item.status === status) &&
    [item.title, item.type, item.context].some((field) => field.toLowerCase().includes(search)),
  );

  return <>
    <div className="filters">
      <Input ref={searchRef} label="Search sample documents" type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
      <Select label="Status" value={status} onChange={(event) => setStatus(event.target.value)}>
        {['All statuses', 'Draft', 'Needs review', 'Verified'].map((value) => <option key={value}>{value}</option>)}
      </Select>
    </div>
    <p className="result-count" role="status">{results.length} {results.length === 1 ? 'document' : 'documents'}</p>
    <DocumentList items={results} onOpen={onOpen} />
  </>;
}

