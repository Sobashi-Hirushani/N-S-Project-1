import { currentPath, sitePath } from './site-path';
import publicPages from '../config/pages.json' with { type: 'json' };
import { refundPolicy } from './commercial-copy';
import commercial from '../config/commercial.json';
import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, FileCheck2, FileText, Layers3 } from 'lucide-react';
import { brand } from './brand';
import { useTheme } from './theme';
import PublicHeader, { pageHref, productLink, siteLinks } from './PublicHeader';
import ProductTour from './ProductTour';
import ProductFilm from './ProductFilm';
import Help from './Help';
import SupportForm from './SupportForm';
import { Button, Dialog } from './ui';

const audiences = ['Freelancers and solo consultants', 'Small agencies and growing teams', 'Established agencies and operations teams'];
const plans = commercial.plans.map((plan, index) => ({
  ...plan,
  audience: audiences[index],
  featured: plan.id === 'professional',
  features: [
    plan.seats + (plan.seats === 1 ? ' team member' : ' team members'),
    plan.profiles === null ? 'Unlimited Business Memory profiles' : plan.profiles + (plan.profiles === 1 ? ' Business Memory profile' : ' Business Memory profiles'),
    plan.operations === undefined ? 'Shared monthly limit for documents and reports' : plan.operations + ' operations drafts and ' + plan.reports + ' reports per month',
  ],
}));
const features = [
  { id: 'business-memory', scene: 'memory', title: 'Set your standards once', text: 'Save company guidance, brand voice, and reporting preferences in Business Memory. Choose which guidance to include when drafting.' },
  { id: 'sop-builder', scene: 'sop', title: 'Make good work repeatable', text: 'Use guided steps to create SOPs, work instructions, training guides, QA checklists, and department policies.' },
  { id: 'client-reporting', scene: 'report', title: 'Make client results clear', text: 'Import supported metrics, review calculated changes, and export an approved report with your branding.' },
];
const workflow = [
  { Icon: Layers3, title: 'Load your Business Memory', text: 'Start with your team’s tone, branding, and standards.' },
  { Icon: FileText, title: 'Pick a workflow', text: 'Choose an SOP or start a client report with your metrics.' },
  { Icon: FileCheck2, title: 'Review, brand, and export', text: 'Check the draft, approve it, and export a branded PDF.' },
];
type Question = { title: string; text: string; link?: { href: string; label: string } };

const questions: Question[] = [
  { title: 'How is ScribeOps different from a general AI chat?', text: 'ScribeOps gives you guided forms for SOPs and client reports, lets you reuse company guidance from Business Memory, and includes a review step and PDF export.' },
  { title: 'Can I put my logo on exported PDFs?', text: 'The full workspace supports branded PDF exports using your workspace branding, including your logo and accent color.' },
  { title: 'Who can access my workspace data?', text: 'Access to documents depends on workspace roles. When you use an AI draft, the brief and company details you chose are sent to the AI service.', link: { href: '/?site=policies#privacy', label: 'Read the privacy policy' } },
  { title: 'Which files can I use in reports?', text: 'The full workspace accepts CSV, values-only XLSX files, and selectable-text PDFs with supported metric columns.' },
  { title: 'Can I use ScribeOps without AI?', text: 'Yes. Use a basic template to create a draft without AI.' },
  { title: 'What can I try in the preview?', text: 'Browse sample documents, search and filter the library, open a document preview, or change appearance.' },
];

function Questions({ items }: { items: Question[] }) {
  return <div className="material-questions">{items.map(({ title, text, link }) =>
    <details key={title}><summary>{title}<ChevronDown size={19} aria-hidden="true" /></summary><p>{text}{link && <> <a className="text-link" href={sitePath(link.href)}>{link.label}</a></>}</p></details>,
  )}</div>;
}

function useMotionReveal() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.intersectionRatio < .3) return;
      element.dataset.inView = '';
      observer.disconnect();
    }, { threshold: .3 });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return ref;
}

function FeatureScene({ scene }: { scene: string }) {
  const ref = useMotionReveal();
  return <div ref={ref} className={'feature-scene feature-scene--' + scene} aria-hidden="true">
    {scene === 'memory' && <><FileText className="scene-page" size={58} strokeWidth={1.5} /><span className="scene-memory"><Layers3 size={22} /></span></>}
    {scene === 'sop' && <div className="scene-checklist">{[0, 1, 2].map(row => <span key={row}><Check size={17} /><i /></span>)}</div>}
    {scene === 'report' && <div className="scene-chart"><i /><i /></div>}
  </div>;
}

function WorkflowCue({ Icon }: { Icon: typeof FileText }) {
  const ref = useMotionReveal();
  return <div ref={ref} className="workflow-cue" aria-hidden="true"><span><Icon size={26} /></span></div>;
}

function PlanComparison() {
  const rows = [
    ['Monthly price', ...plans.map(plan => 'US$' + plan.usd)],
    ['Best for', ...plans.map(plan => plan.audience)],
    ['Team members', ...plans.map(plan => plan.seats)],
    ['Saved Business Memory profiles', ...plans.map(plan => plan.profiles ?? 'Unlimited')],
    ['SOPs & other operations drafts per month', ...plans.map(plan => plan.operations ?? 'Shared limit')],
    ['Client reports per month', ...plans.map(plan => plan.reports ?? 'Shared limit')],
    ['Upload limit today', ...plans.map(() => commercial.uploadMegabytes + ' MB per file')],
    ['Planned upload limit', ...plans.map(plan => commercial.plannedUploadMegabytes[plan.id as keyof typeof commercial.plannedUploadMegabytes] + ' MB per file')],
    ['Branding on exported PDFs', 'Basic header', 'Your logo and brand color', 'Your logo and brand color'],
  ].map(([label, ...values]) => ({ label, values, shared: new Set(values).size === 1 }));
  return <section id="compare-plans" className="material-section plan-comparison" aria-labelledby="compare-heading" aria-describedby="planned-upload-note">
    <h2 id="compare-heading">Compare plans</h2>
    <p>See how many people, drafts, and reports each plan includes.</p>
    <p id="planned-upload-note">Uploads are limited to {commercial.uploadMegabytes} MB per file today. Larger limits are planned and depend on Hostinger staging tests.</p>
    <div className="plan-table">
      <table>
        <thead><tr><th scope="col">What’s included</th>{plans.map(plan =>
          <th scope="col" data-plan={plan.id} key={plan.id}>{plan.name}</th>)}</tr></thead>
        <tbody>{rows.map(({ label, values, shared }) => <tr key={label} className={shared ? 'plan-comparison-shared' : undefined}>
          <th scope="row">{label}{shared && <small>Same on all plans</small>}</th>
          {values.map((value, index) => <td key={plans[index].id} data-plan={plans[index].id}>{value}</td>)}
        </tr>)}</tbody>
      </table>
    </div>
    <div className="plan-comparison-mobile">
      {plans.map((plan, index) => <details className="material-card" data-plan={plan.id} key={plan.id}>
        <summary><strong>{plan.name}</strong><span>US${plan.usd} / month</span></summary>
        <dl>{rows.slice(1).map(({ label, values, shared }) => <div key={label} className={shared ? 'plan-comparison-shared' : undefined}>
          <dt>{label}{shared && <small>Same on all plans</small>}</dt><dd>{values[index]}</dd>
        </div>)}</dl>
      </details>)}
    </div>
    <a className="text-link" href={sitePath('/policies#billing')}>Read the billing and refund policy</a>
  </section>;
}

function Plans({ heading = 3 }: { heading?: 2 | 3 }) {
  const Title = heading === 2 ? 'h2' : 'h3';
  const grid = useRef<HTMLDivElement>(null);
  const [revealed, setRevealed] = useState(false);
  useEffect(() => {
    if (!grid.current || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setRevealed(true);
      observer.disconnect();
    });
    observer.observe(grid.current);
    return () => observer.disconnect();
  }, []);

  return <div className="material-grid material-pricing-grid" ref={grid} data-revealed={revealed || undefined}>{plans.map(({ name, usd, audience, features, featured }) =>
    <article className={'material-card material-plan' + (featured ? ' plan-featured' : '')} key={name}>
      {featured && <p className="plan-badge">Most popular</p>}
      <Title>{name}</Title><p>{audience}</p><p className="material-price"><strong>US${usd}</strong> / month</p>
      <ul>{features.map((feature) => <li key={feature}><Check size={18} aria-hidden="true" />{feature}</li>)}</ul>
      {heading === 2 && <a className="button button--neutral" href={sitePath('/?workspace=1&account=signup')}>Start free trial</a>}
    </article>)}</div>;
}

export default function Site() {
  const requested = new URLSearchParams(location.search).get('site') ?? (currentPath === '/contact' ? 'help' : currentPath.slice(1));
  const missing = !['/', '/index.html', '/pricing', '/policies', '/help', '/contact'].includes(currentPath);
  const page = siteLinks.find(({ id }) => id === requested)?.id ?? 'product';
  const { theme, changeTheme } = useTheme();
  const [tourOpen, setTourOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);

  const tourButton = useRef<HTMLButtonElement>(null);
  function closeTour() {
    setTourOpen(false);
    tourButton.current?.focus();
  }
  useEffect(() => {
    const metadata = publicPages[currentPath === '/contact' ? 'contact' : page];
    document.title = (missing ? 'Page not found' : metadata.title) + ' | ' + brand.name;
    let description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (!description) {
      description = document.createElement('meta');
      description.name = 'description';
      document.head.append(description);
    }
    description.content = metadata.description;
    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical && !missing) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.append(canonical);
    }
    if (canonical) canonical.href = new URL(currentPath === '/contact' ? sitePath('/contact') : pageHref(page), location.origin).href;
    if (location.hash) {
      const target = document.getElementById(location.hash.slice(1));
      target?.scrollIntoView();
    }
  }, [missing, page]);

  return <div className="public-site material-site">
    <a className="skip-link" href="#site-content">Skip to content</a>
    <PublicHeader page={missing ? undefined : page} theme={theme} changeTheme={changeTheme} />
    {customOpen && <Dialog title="Request custom order" onClose={() => setCustomOpen(false)}><SupportForm custom /></Dialog>}
    <main id="site-content" className="material-main" tabIndex={-1}>
      {missing && <section className="material-page-heading"><h1>Page not found</h1><p>This page may have moved.</p><div className="material-actions"><a className="button button--primary" href={sitePath('/')}>Go to home</a><a className="button button--neutral" href={sitePath('/help')}>Get help</a></div></section>}
      {!missing && page === 'product' && <>
        <section className="material-hero" id="tour-welcome">
          <div className="material-hero-copy">
            <p className="material-overline">Business operations and client reporting</p>
            <h1>Stop writing SOPs and client reports from scratch.</h1>
            <p>Turn raw analytics into client reports and build standard operating procedures (SOPs). Business Memory saves the company details you choose to reuse so each document sounds like you.</p>
            <div className="material-actions">
              <a className="button button--primary" href={sitePath('/?workspace=1&account=signup')}>Build your first document free</a>
              <a className="button button--neutral" href="#how-it-works">See how it works</a>
            </div>
            <a href={sitePath('/?demo=1')} className="text-link">Open the sample workspace</a><ul className="launch-ticks"><li>✓ Guided forms</li><li>✓ PDF exports</li><li>✓ Built for small teams</li></ul>
          </div>
          <div className="material-hero-art">
            <div className="material-impact" aria-hidden="true"><i /><i /><i /></div>
            <ProductFilm clip="library" label="A sample client onboarding SOP is opened for review and changes from draft to approved." />
          </div>
        </section>
        <section className="material-section">
          <h2>ScribeOps knows your business</h2>
          <p>Save your team’s reporting style, roles, and company standards once. Reuse the details you select each time you draft a procedure or a client report.</p>
        </section>
        <section className="material-section" aria-labelledby="features-title">
          <h2 id="features-title">One workspace for how you work</h2>
          <div className="material-grid feature-grid">{features.map(({ id, scene, title, text }) => <article id={id} className="material-card feature-card" key={id}>
            <h3>{title}</h3>
            <FeatureScene scene={scene} />
            <p>{text}</p>
          </article>)}</div>
        </section>
        <section id="how-it-works" className="material-section material-workflow" aria-labelledby="workflow-title">
          <h2 id="workflow-title">From raw input to ready to send</h2>
          <button type="button" className="button button--quiet" ref={tourButton} onClick={() => setTourOpen(true)}>Take the product tour</button>
          <ol className="material-grid workflow-grid">{workflow.map(({ Icon, title, text }, index) => <li key={title}>
            <WorkflowCue Icon={Icon} />
            <div className="workflow-step-title"><span className="material-step" aria-hidden="true">{index + 1}</span><h3>{title}</h3></div>
            <p>{text}</p>
          </li>)}</ol>
        </section>
        <section className="material-section"><h2>Built for teams that run on processes and results</h2>
          <div className="material-grid">
            {[['Marketing and SEO agencies', 'Standardize campaign work and create monthly client reports.'], ['Freelancers and consultants', 'Show clients what changed and what you plan to do next.'], ['Growing small businesses', 'Turn recurring work into clear checklists your team can follow.']].map(([title, text]) => <article className="material-card" key={title}><h3>{title}</h3><p>{text}</p></article>)}
          </div>
        </section>
        <section id="home-plans" className="material-section" aria-labelledby="plan-callout-title">
          <h2 id="plan-callout-title">Plans for freelancers, agencies, and growing teams</h2>
          <p>Compare plans by team size and included drafts.</p>
          <Plans />
          <div className="plan-details-link"><a className="button button--neutral" href={sitePath('/pricing')}>Compare all plans</a> <a className="button button--quiet" href={sitePath('/pricing#custom-plan')}>Request a custom plan</a></div>
        </section>
        <section id="site-questions" className="material-section" aria-labelledby="questions-title">
          <h2 id="questions-title">Frequently asked questions</h2><Questions items={questions} />
        </section>
        <section className="material-section material-workflow"><h2>Create your first document</h2><a className="button button--primary" href={sitePath('/?workspace=1&account=signup')}>Start free trial</a></section>
      </>}
      {!missing && page === 'pricing'  && <>
        <div className="material-page-heading"><h1>Invest in Confidence, Not Busywork.</h1><p>Choose a plan that fits your team. Planned monthly prices are shown in US dollars.</p></div>
        <Plans heading={2} />
        <p className="material-note">Paid plans are opening soon. You can start a free trial today.</p>
        <PlanComparison />
        <section className="material-section material-workflow custom-plan-callout" aria-labelledby="custom-plan">
          <h2 id="custom-plan">Need a custom plan?</h2>
          <p>Tell us how many people will use ScribeOps and what they need to create.</p>
          <Button tone="primary" onClick={() => setCustomOpen(true)}>Request custom order</Button>
        </section>
        <section className="material-section" aria-labelledby="billing-questions"><h2 id="billing-questions">Trial and billing</h2>
          <Questions items={[
            { title: 'How does the trial work?', text: `${commercial.trial.days} days free. No card needed. Try up to ${commercial.trial.operations} operations drafts and ${commercial.trial.reports} reports. Nothing is charged when it ends.` },
            { title: 'When do my monthly limits reset?', text: 'Paid allowances reset at the start of each UTC calendar month. Business has separate AI allowances for operations drafts and reports per account.' },
            { title: 'Do you offer refunds?', text: refundPolicy },
          ]}/>
        </section>
      </>}
      {!missing && page === 'help' && <Help />}
      {!missing && page === 'policies' && <>
        <div className="material-page-heading"><h1>Workspace policies</h1><p>Last updated: December 2, 2026</p></div>
        <nav className="policy-links" aria-label="On this page"><a href="#privacy">Privacy and data security</a><a href="#terms">Terms of use</a><a href="#billing">Billing and refunds</a><a href="#contact">Contact</a></nav>
        <div className="material-policy">
          <section id="privacy"><h2>Your workspace data</h2><p>Documents are accessible to members with the appropriate workspace role. Owners can download eligible workspace data. Account deletion is available in Settings.</p></section>
          <section id="terms"><h2>Terms of use and human review</h2><p>Use the workspace for business processes and client reports. Review generated work before distributing it.</p><p>You can draft with a basic template. When you use an AI draft, your brief and selected company details are sent to our AI service to write the draft.</p></section>
          <section id="billing"><h2>Subscriptions and refunds</h2><p>Paid plans are opening soon. The free trial does not require a card and ends without a charge.</p><p>{refundPolicy}</p></section>
          {brand.supportEmail && <section id="contact"><h2>Contact</h2><a className="text-link" href={'mailto:' + brand.supportEmail}>{brand.supportEmail}</a></section>}
        </div>
      </>}
      <footer className="material-footer site-footer-grid">
        <div><strong>{brand.name}</strong><p>AI operations and reporting for agencies and teams.</p><small>© {new Date().getFullYear()} {brand.name}</small></div>
        <nav aria-label="Footer product links"><h2>Product</h2><a href={sitePath('/?site=product')}>Product overview</a><a href={productLink('how-it-works')}>How it works</a><a href={sitePath('/pricing')}>Pricing</a><a href={sitePath('/?demo=1')}>Sample workspace</a><a href={sitePath('/help')}>Help</a></nav>
        <nav aria-label="Footer policy links"><h2>Policies</h2><a href={sitePath('/policies#privacy')}>Privacy and data security</a><a href={sitePath('/policies#terms')}>Terms of use</a><a href={sitePath('/policies#billing')}>Billing and refunds</a><a href={sitePath('/contact')}>Contact support</a></nav>
      </footer>
    </main>
    {tourOpen && <ProductTour onClose={closeTour} />}
  </div>;
}
