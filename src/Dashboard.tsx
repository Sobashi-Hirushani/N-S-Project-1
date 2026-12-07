import { ArrowRight, BarChart3, BookOpen, Check, ClipboardCheck, Database, FileText, Inbox, Sparkles } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { brand } from './brand';
import { documents, profiles } from './demo';
import type { Document } from './demo';
import { Button } from './ui';
import { DocumentList } from './documents';

function Metric({ icon: Icon, label, value, detail }: {
  icon: LucideIcon; label: string; value: number; detail: string;
}) {
  return <div className="panel metric">
    <div className="metric-top"><h2>{label}</h2><span className="tile"><Icon size={19} aria-hidden="true" /></span></div>
    <p className="metric-value">{value}</p>
    <p className="muted text-sm">{detail}</p>
  </div>;
}

export default function Dashboard({ onOpen }: { onOpen: (item: Document) => void }) {
  const awaiting = documents.filter((item) => item.status !== 'Verified');
  const verified = documents.filter((item) => item.status === 'Verified');

  return <>
    <div className="page-heading dashboard-heading">
      <div>
        <p className="eyebrow">Operations workspace</p>
        <h1>Welcome back, {brand.firstName}</h1>
        <p className="muted">Review drafts, find verified documents and see what’s in your workspace.</p>
      </div>
      <a className="button button--primary" href="#documents"><FileText aria-hidden="true" size={17} /> Browse sample documents</a>
    </div>
    <div className="metric-grid">
      <Metric icon={BookOpen} label="Standard Operating Procedures" value={documents.filter((item) => item.type === 'SOP').length} detail="SOPs in the sample library" />
      <Metric icon={BarChart3} label="Client Reports" value={documents.filter((item) => item.type === 'Report').length} detail="Reports in the sample library" />
      <Metric icon={Database} label="Business Profiles" value={profiles.length} detail="Sample agency and client profiles" />
    </div>
    <div className="dashboard-grid">
      <div className="dashboard-column">
        <section className="panel" aria-labelledby="drafts-title">
          <div className="section-heading">
            <div className="flex items-center gap-2"><Inbox size={19} aria-hidden="true" /><h2 id="drafts-title">Drafts requiring attention</h2></div>
            <span className="tag">{awaiting.length} pending</span>
          </div>
          <DocumentList items={awaiting} onOpen={onOpen} />
        </section>
        <section className="panel" aria-labelledby="verified-title">
          <div className="section-heading">
            <div className="flex items-center gap-2"><ClipboardCheck size={19} aria-hidden="true" /><h2 id="verified-title">Recent verified documents</h2></div>
            <a className="text-link" href="#documents">View all <ArrowRight size={16} aria-hidden="true" /></a>
          </div>
          <ul className="verified-grid">
            {verified.map((item) => <li key={item.id}>
              <span className="tag tag--success"><Check size={13} aria-hidden="true" /> Verified</span>
              <h3>{item.title}</h3><p className="muted text-sm">{item.context} · {item.type}</p>
              <Button tone="quiet" aria-label={`Preview ${item.title}`} onClick={() => onOpen(item)}>
                Preview <ArrowRight size={15} aria-hidden="true" />
              </Button>
            </li>)}
          </ul>
        </section>
      </div>
      <div className="dashboard-column">
        <section className="panel side-panel" aria-labelledby="generators-title">
          <h2 id="generators-title">Document generators</h2>
          <div className="generator">
            <span className="tile"><Sparkles size={19} aria-hidden="true" /></span>
            <div><h3>SOP Generator</h3><p className="muted text-sm">Guided drafting for repeatable processes.</p></div>
            <a href="#sop" className="text-link">Availability <ArrowRight size={15} aria-hidden="true" /><span className="sr-only"> for SOP Generator</span></a>
          </div>
          <div className="generator">
            <span className="tile"><BarChart3 size={19} aria-hidden="true" /></span>
            <div><h3>Client Report Generator</h3><p className="muted text-sm">Reporting from client data and review notes.</p></div>
            <a href="#reports" className="text-link">Availability <ArrowRight size={15} aria-hidden="true" /><span className="sr-only"> for Client Report Generator</span></a>
          </div>
        </section>
        <section className="panel side-panel" aria-labelledby="profiles-title">
          <div className="flex items-center gap-2"><Database size={18} aria-hidden="true" /><h2 id="profiles-title">Sample profiles</h2></div>
          <ul className="profile-list">
            {profiles.map((profile) => <li key={profile.name}><span className="avatar" aria-hidden="true">{profile.initials}</span>
              <div><h3>{profile.name}</h3><p className="muted text-xs">{profile.type}</p></div>
            </li>)}
          </ul>
        </section>
      </div>
    </div>
  </>;
}
