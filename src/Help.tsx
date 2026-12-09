import { currentPath } from './site-path';
import { useState } from 'react';
import { brand } from './brand';
import SupportForm from './SupportForm';

export const helpGroups = [
  { title: 'Getting started and Business Memory', articles: [
    { title: 'Explore the sample workspace', steps: ['Open the sample workspace from the Product page.', 'Choose All Documents to see examples.', 'Open Preview to read a sample document.'] },
    { title: 'Save company guidance', steps: ['Open Business Memory in your workspace.', 'Enter the guidance your team follows.', 'Select the guidance you want to use when you create a draft.'] },
  ] },
  { title: 'Procedures and approvals', articles: [
    { title: 'Create a standard operating procedure (SOP)', steps: ['Choose Create and select a document type.', 'Describe the process and who follows it.', 'Create a draft and read it before sharing.'] },
    { title: 'Review and approve a draft', steps: ['Open the draft from All Documents.', 'Check the text against your team’s process.', 'If you have approval access, approve the document.'] },
  ] },
  { title: 'Client reports and uploads', articles: [
    { title: 'Upload report metrics', steps: ['Start a client report.', 'Choose a CSV, values-only XLSX, or selectable-text PDF.', 'Check the imported metrics before creating the report.'] },
    { title: 'Check changes in a report', steps: ['Check the current and previous values.', 'Review the calculated changes.', 'Correct any inaccurate source numbers before sharing.'] },
  ] },
  { title: 'Billing, team, and PDF branding', articles: [
    { title: 'Add your brand to a PDF', steps: ['Open your company branding settings.', 'Save your logo and color if your plan supports branding.', 'Open a document and export the PDF.'] },
    { title: 'Manage your subscription', steps: ['Open Billing as a workspace owner.', 'Open the billing portal to review payment information.', 'Use the portal to manage your subscription.'] },
  ] },
];

export default function Help() {
  const [query, setQuery] = useState(() => new URLSearchParams(location.search).get('q') ?? '');
  const contactOnly = currentPath === '/contact';
  const needle = query.trim().toLocaleLowerCase();
  const results = helpGroups.map(group => ({
    ...group,
    articles: group.articles.filter(article =>
      [group.title, article.title, ...article.steps].join(' ').toLocaleLowerCase().includes(needle)),
  })).filter(group => group.articles.length);

  return <>
    <div className="material-page-heading"><h1>{contactOnly ? 'Contact support' : 'ScribeOps help'}</h1></div>
    {!contactOnly && <section id="faq" className="material-section">
      <div className="flex flex-wrap items-end gap-3">
        <div className="field">
          <label htmlFor="help-search">Search help</label>
          <input id="help-search" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Try: SOP, PDF, CSV, or billing" />
        </div>
        {query && <button type="button" className="button button--neutral" onClick={() => setQuery('')}>Clear search</button>}
      </div>
      <h2>Popular guides</h2>
      {query.trim() && results.length > 0 && <p role="status" className="muted">Showing {results.reduce((total, group) => total + group.articles.length, 0)} matching guides</p>}
      {results.length === 0 && <p role="status">Nothing found for “{query.trim()}”. Try fewer words or check the spelling.</p>}
      <div className="material-grid help-grid">{results.map(group => <article key={group.title} className="material-card">
        <h3>{group.title}</h3>
        {group.articles.map(article => <details key={article.title}><summary>{article.title}</summary>
          <ol>{article.steps.map(step => <li key={step}>{step}</li>)}</ol>
        </details>)}
      </article>)}</div>
    </section>}
    <section id="contact" className="material-section material-workflow">
      {!contactOnly && <h2>Contact support</h2>}
      <p>Tell us what you were trying to do and where you got stuck.</p>
      <a className="text-link" href={'mailto:' + brand.supportEmail}>{brand.supportEmail}</a>
      <SupportForm />
    </section>
  </>;
}
