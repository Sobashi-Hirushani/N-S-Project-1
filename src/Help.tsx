import { currentPath } from './site-path';
import { useEffect, useRef, useState } from 'react';
import { BookOpen, CreditCard, FileText, Keyboard, Search, Sparkles, X } from 'lucide-react';
import { brand } from './brand';
import SupportForm from './SupportForm';

export const helpGroups = [
  {
    id: 'getting-started',
    title: 'Getting started and Business Memory',
    description: 'Set up your workspace voice, team roles, and sample documents.',
    articles: [
      {
        title: 'Explore the sample workspace',
        steps: [
          'Open the sample workspace from the Product page or press g then w.',
          'Open All Documents to browse ready-made SOPs and client reports.',
          'Choose Preview on any row to see how an approved document looks.',
        ],
      },
      {
        title: 'Save company guidance in Business Memory',
        steps: [
          'Open Business Memory from your workspace sidebar.',
          'Add your tone of voice, brand standards, and recurring client details.',
          'Check only the guidance cards you want included before starting a draft.',
        ],
      },
      {
        title: 'Use keyboard shortcuts to move faster',
        steps: [
          'Press ? anytime (outside a text box) to open the full keyboard shortcuts sheet.',
          'Press / or ⌘/Ctrl + K to jump straight into search.',
          'Press g followed by o, d, c, m, or h inside your workspace to switch pages without touching the mouse.',
        ],
      },
    ],
  },
  {
    id: 'procedures',
    title: 'Procedures and approvals',
    description: 'Draft, refine, review, and approve Standard Operating Procedures.',
    articles: [
      {
        title: 'Create a standard operating procedure (SOP)',
        steps: [
          'Choose Create Document (or Browse templates) and select Standard operating procedure (or another document type).',
          'Pick a ready-made starter template or start a Blank document with just a title and short description.',
          'Fill in your key details or click Fill the rest with AI, then save a draft or export PDF.',
        ],
      },
      {
        title: 'Review and approve a draft',
        steps: [
          'Open the draft from All Documents.',
          'Check every instruction step, owner role, and quality gate against your team workflow.',
          'When ready, click Approve to lock the verified version for sharing.',
        ],
      },
      {
        title: 'Build a document without external AI',
        steps: [
          'Choose any starter template or Blank document when creating a new document.',
          'Fill in the form fields manually with real-time Markdown preview.',
          'Save a draft or export PDF directly inside your workspace without sending notes externally.',
        ],
      },
    ],
  },
  {
    id: 'reports',
    title: 'Client reports and uploads',
    description: 'Import spreadsheet or PDF figures and verify period changes.',
    articles: [
      {
        title: 'Upload report metrics',
        steps: [
          'Start a new Client report from Create Document or Overview and pick any report template or Blank Client report.',
          'Upload a CSV, values-only XLSX spreadsheet, or selectable-text PDF file—or add metric rows manually.',
          'Review the code-calculated period changes in the live preview before saving or exporting PDF.',
        ],
      },
      {
        title: 'Verify calculated changes in a report',
        steps: [
          'Review current and previous period numbers side by side.',
          'Verify each positive or negative change percentage before exporting.',
          'Correct any source numbers and re-save before client delivery.',
        ],
      },
    ],
  },
  {
    id: 'billing-branding',
    title: 'Billing, account control, and PDF branding',
    description: 'Customize PDFs, export your workspace data, and manage billing.',
    articles: [
      {
        title: 'Add your logo and brand color to PDFs',
        steps: [
          'Open Settings and go to the Company branding section.',
          'Upload your company logo and choose an accessible brand accent color.',
          'Open any approved document and export it as a branded PDF.',
        ],
      },
      {
        title: 'Download or delete your workspace data',
        steps: [
          'Sign in as a Workspace Owner and open Settings.',
          'Use the data export option to download a copy of eligible workspace records anytime.',
          'To leave ScribeOps permanently, confirm workspace deletion directly in Settings.',
        ],
      },
      {
        title: 'Manage your subscription and trial',
        steps: [
          'Your 7-day free trial stops automatically with no charge — no card required.',
          'Paid workspace owners can open Billing & Usage to review plan limits and invoices.',
          'Open the billing portal from Billing & Usage whenever you need to update plan details.',
        ],
      },
    ],
  },
];

const topicFilters = [
  { id: 'all', label: 'All guides', Icon: BookOpen },
  { id: 'getting-started', label: 'Getting started', Icon: Sparkles },
  { id: 'procedures', label: 'SOPs & approvals', Icon: FileText },
  { id: 'reports', label: 'Client reports', Icon: Keyboard },
  { id: 'billing-branding', label: 'Billing & account', Icon: CreditCard },
] as const;

const quickTopics = ['SOP', 'PDF branding', 'CSV upload', 'Shortcuts', 'Billing'] as const;

export default function Help() {
  const [query, setQuery] = useState(() => new URLSearchParams(location.search).get('q') ?? '');
  const [activeTopic, setActiveTopic] = useState<(typeof topicFilters)[number]['id']>('all');
  const searchInput = useRef<HTMLInputElement>(null);
  const contactOnly = currentPath === '/contact';
  const needle = query.trim().toLocaleLowerCase();

  useEffect(() => {
    if (contactOnly) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || document.querySelector('dialog[open]')) return;
      const target = event.target as HTMLElement | null;
      const typing = Boolean(target?.closest('input, textarea, select, [contenteditable="true"]'));
      if ((event.key === '/' && !typing && !event.ctrlKey && !event.metaKey && !event.altKey) ||
        ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k')) {
        event.preventDefault();
        searchInput.current?.focus();
      } else if (event.key === 'Escape' && document.activeElement === searchInput.current) {
        if (query) setQuery('');
        else searchInput.current?.blur();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [contactOnly, query]);

  const results = helpGroups
    .filter((group) => activeTopic === 'all' || group.id === activeTopic)
    .map((group) => ({
      ...group,
      articles: group.articles.filter((article) =>
        !needle || [group.title, group.description, article.title, ...article.steps].join(' ').toLocaleLowerCase().includes(needle),
      ),
    }))
    .filter((group) => group.articles.length > 0);

  const matchCount = results.reduce((total, group) => total + group.articles.length, 0);

  return (
    <>
      <div className="material-page-heading">
        <h1>{contactOnly ? 'Contact support' : 'ScribeOps help'}</h1>
        {!contactOnly && (
          <p>Find clear step-by-step instructions for creating SOPs, reviewing client reports, branding PDFs, and managing your workspace.</p>
        )}
      </div>

      {!contactOnly && (
        <section id="faq" className="material-section help-section">
          <div className="help-search-panel">
            <label htmlFor="help-search" className="help-search-label">
              Search help guides
            </label>
            <div className="help-search-field">
              <Search size={22} className="help-search-icon" aria-hidden="true" />
              <input
                ref={searchInput}
                id="help-search"
                type="search"
                value={query}
                maxLength={160}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Try: SOP draft, PDF branding, CSV upload, shortcuts, or billing"
              />
              {!query ? (
                <kbd className="search-shortcut-hint" aria-hidden="true">/</kbd>
              ) : (
                <button
                  type="button"
                  className="help-clear-btn"
                  aria-label="Clear search"
                  onClick={() => {
                    setQuery('');
                    searchInput.current?.focus();
                  }}
                >
                  <X size={18} aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="help-quick-row" aria-label="Popular search terms">
              <span className="help-quick-label">Try searching:</span>
              {quickTopics.map((term) => (
                <button
                  key={term}
                  type="button"
                  className={`help-quick-btn ${query.trim().toLowerCase() === term.toLowerCase() ? 'help-quick-btn--active' : ''}`}
                  onClick={() => {
                    setQuery(term);
                    setActiveTopic('all');
                  }}
                >
                  {term}
                </button>
              ))}
            </div>
          </div>

          <div className="help-topics-bar" role="tablist" aria-label="Filter help topics">
            {topicFilters.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={activeTopic === id}
                className={`help-topic-tab ${activeTopic === id ? 'help-topic-tab--active' : ''}`}
                onClick={() => setActiveTopic(id)}
              >
                <Icon size={17} aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="help-results-header">
            <h2>{needle ? 'Matching guides' : 'Popular guides'}</h2>
            {(needle || activeTopic !== 'all') && (
              <p role="status" className="muted">
                Showing {matchCount} {matchCount === 1 ? 'guide' : 'guides'}
              </p>
            )}
          </div>

          {results.length === 0 ? (
            <div className="help-empty-card" role="status">
              <h3>No matching guides found</h3>
              <p>Nothing matched “{query.trim()}”. Try shorter words or clear your filter to browse all step-by-step guides.</p>
              <div className="material-actions">
                <button
                  type="button"
                  className="button button--primary"
                  onClick={() => {
                    setQuery('');
                    setActiveTopic('all');
                    searchInput.current?.focus();
                  }}
                >
                  Show all guides
                </button>
                <a className="button button--neutral" href="#contact">Ask support</a>
              </div>
            </div>
          ) : (
            <div className="material-grid help-grid">
              {results.map((group) => (
                <article key={group.title} className="material-card help-group-card">
                  <div className="help-group-head">
                    <h3>{group.title}</h3>
                    <p className="help-group-desc">{group.description}</p>
                  </div>
                  <div className="help-accordion-list">
                    {group.articles.map((article) => (
                      <details key={article.title} open={Boolean(needle)}>
                        <summary>{article.title}</summary>
                        <ol>
                          {article.steps.map((step) => (
                            <li key={step}>{step}</li>
                          ))}
                        </ol>
                      </details>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      <section id="contact" className="material-section material-workflow">
        {!contactOnly && <h2>Contact support</h2>}
        <p>Tell us what you were trying to do and where you got stuck.</p>
        <a className="text-link" href={'mailto:' + brand.supportEmail}>{brand.supportEmail}</a>
        <SupportForm />
      </section>
    </>
  );
}
