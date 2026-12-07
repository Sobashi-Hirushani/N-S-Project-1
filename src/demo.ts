import { brand } from './brand';

export type Document = Readonly<{
  id: string;
  title: string;
  type: string;
  context: string;
  updated: string;
  status: 'Draft' | 'Needs review' | 'Verified';
  summary: string;
}>;

export const documents: readonly Document[] = [
  {
    id: 'paid-media',
    title: 'Q4 Paid Media Optimization',
    type: 'Report',
    context: 'Apex Retail',
    updated: 'Oct 28, 2026',
    status: 'Draft',
    summary: 'A sample outline for a quarterly paid media report, covering campaign performance and follow-up actions.',
  },
  {
    id: 'creative-qa',
    title: 'Creative QA & Brand Guidelines',
    type: 'SOP',
    context: brand.workspace,
    updated: 'Oct 26, 2026',
    status: 'Needs review',
    summary: 'Review creative assets for brand consistency, accessibility and approval before handing them to the publishing team.',
  },
  {
    id: 'onboarding',
    title: 'Client Onboarding Checklist',
    type: 'QA Checklist',
    context: 'Apex Retail',
    updated: 'Oct 24, 2026',
    status: 'Draft',
    summary: 'A sample checklist for collecting client contacts, confirming access and scheduling the kickoff meeting.',
  },
  {
    id: 'handbook',
    title: `${brand.agencyHandbookName} Agency Handbook`,
    type: 'SOP',
    context: 'Internal Governance',
    updated: 'Oct 22, 2026',
    status: 'Verified',
    summary: 'An example internal handbook with ownership, review cadence and operating practices for the agency.',
  },
  {
    id: 'audit',
    title: 'Apex Performance Audit',
    type: 'Report',
    context: 'Apex Retail',
    updated: 'Oct 20, 2026',
    status: 'Verified',
    summary: 'An example report outline for documenting an analytics audit and prioritizing its findings.',
  },
  {
    id: 'analytics',
    title: 'Analytics Tracking Review',
    type: 'SOP',
    context: 'Internal Operations',
    updated: 'Oct 16, 2026',
    status: 'Verified',
    summary: 'A sample procedure for verifying event names, required parameters and ownership of analytics tracking.',
  },
  {
    id: 'publishing',
    title: 'Content Publishing Checklist',
    type: 'QA Checklist',
    context: 'Content Operations',
    updated: 'Oct 12, 2026',
    status: 'Verified',
    summary: 'An example pre-publication checklist for links, metadata, accessibility and final approval.',
  },
];

export const profiles = [
  { initials: brand.workspaceInitials, name: brand.workspace, type: 'Agency profile' },
  { initials: 'AR', name: 'Apex Retail', type: 'Client profile' },
  { initials: 'MC', name: 'Meridian Creative', type: 'Client profile' },
] as const;
