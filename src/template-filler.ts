import { buildMetricsMarkdownTable } from './report-metrics.ts';
import type { ReportMetricRow } from './report-metrics.ts';

export type TemplateFieldType = 'text' | 'textarea' | 'date' | 'number';

export type TemplateFieldDef = {
  key: string;
  label: string;
  placeholder: string;
  defaultValue: string;
  hint?: string;
  type?: TemplateFieldType;
  allowAi?: boolean;
  token?: string;
  metaLabel?: string;
};

export type FillableTemplateInput = {
  id: string;
  title: string;
  kind: string;
  content?: string;
};

export type FieldSource = 'user' | 'ai' | 'default';

export function isBlankTemplate(template: Pick<FillableTemplateInput, 'id'>): boolean {
  return template.id.startsWith('blank-');
}

export function createBlankTemplate(kind: string, kindLabel: string): FillableTemplateInput {
  const friendlyKind = kindLabel || kind.replaceAll('-', ' ');
  const isReport = kind === 'report';
  return {
    id: `blank-${kind}`,
    title: `Untitled ${friendlyKind}`,
    kind,
    content: [
      `# Untitled ${friendlyKind}`,
      '',
      `**Document Type:** ${friendlyKind}`,
      ...(isReport
        ? ['**Client:** [Client name]', '**Reporting period:** [Reporting period]', '**Prepared by:** [Document owner]']
        : ['**Owner:** [Document owner]', '**Context / Client:** [Client name]']),
      '',
      '---',
      '',
      '## Purpose & Scope',
      'Outline the objective, audience, and boundaries for this document.',
      '',
      ...(isReport
        ? [
            '## Core Metrics & Period-over-Period Performance',
            '',
            '| Metric | Current Period | Previous Period | Change | Target Status |',
            '| --- | --- | --- | --- | --- |',
            '| Key Metric | — | — | — | Awaiting data |',
            '',
          ]
        : []),
      '## Key Steps & Checklist',
      '- [ ] Add key execution steps or priorities here.',
      '',
      '## Verification & Sign-off',
      '- [ ] Confirm final review checks before approval and PDF export.',
    ].join('\n'),
  };
}

export function isAiFillableField(field: TemplateFieldDef): boolean {
  if (field.allowAi === false) return false;
  return field.type !== 'date' && field.type !== 'number';
}

const BUILTIN_FIELD_SCHEMAS: Record<string, TemplateFieldDef[]> = {
  'builtin-client-onboarding': [
    {
      key: 'clientName',
      label: 'Client name',
      placeholder: 'e.g. Client organization name',
      defaultValue: '',
      token: '[Client name]',
      hint: 'Replaces [Client name] across the kickoff plan.',
    },
    {
      key: 'accountManager',
      label: 'Account manager',
      placeholder: 'e.g. Account manager name',
      defaultValue: '',
      metaLabel: 'Account Manager',
    },
    {
      key: 'primaryChannel',
      label: 'Communication channel & cadence',
      placeholder: 'e.g. Slack Connect + bi-weekly Zoom syncs',
      defaultValue: '',
    },
    {
      key: 'technicalLead',
      label: 'Technical lead',
      placeholder: 'e.g. Technical lead name',
      defaultValue: '',
      metaLabel: 'Technical Lead',
    },
    {
      key: 'northStarKpi',
      label: 'Primary goal & focus',
      placeholder: 'e.g. Grow qualified leads with weekly funnel checks',
      defaultValue: '',
      type: 'textarea',
    },
    {
      key: 'effectiveDate',
      label: 'Kickoff start date',
      placeholder: 'YYYY-MM-DD',
      defaultValue: '',
      type: 'date',
      allowAi: false,
      metaLabel: 'Effective date',
    },
  ],
  'builtin-monthly-sprint-sop': [
    {
      key: 'clientName',
      label: 'Target client',
      placeholder: 'e.g. Client organization name',
      defaultValue: '',
      token: '[Client name]',
      metaLabel: 'Target client',
    },
    {
      key: 'sprintLead',
      label: 'Sprint lead',
      placeholder: 'e.g. Sprint lead name and role',
      defaultValue: '',
      metaLabel: 'Sprint Lead',
    },
    {
      key: 'primaryChannels',
      label: 'Primary channels covered',
      placeholder: 'e.g. Google Search, Meta Paid Social, and GA4',
      defaultValue: '',
      token: '[Primary channels]',
    },
    {
      key: 'reviewCycle',
      label: 'Review cadence',
      placeholder: 'e.g. Monthly Sprint + Bi-Weekly Check-In',
      defaultValue: '',
      allowAi: false,
      metaLabel: 'Review cycle',
    },
    {
      key: 'effectiveDate',
      label: 'Effective date',
      placeholder: 'YYYY-MM-DD',
      defaultValue: '',
      type: 'date',
      allowAi: false,
      metaLabel: 'Effective date',
    },
  ],
  'builtin-client-performance': [
    {
      key: 'clientName',
      label: 'Client name',
      placeholder: 'e.g. Client organization name',
      defaultValue: '',
      token: '[Client name]',
      metaLabel: 'Client',
    },
    {
      key: 'reportingPeriod',
      label: 'Reporting period',
      placeholder: 'e.g. YYYY-MM-DD to YYYY-MM-DD',
      defaultValue: '',
      allowAi: false,
      token: '[Reporting period]',
      metaLabel: 'Reporting period',
    },
    {
      key: 'preparedBy',
      label: 'Prepared by',
      placeholder: 'e.g. Preparer name and role',
      defaultValue: '',
      metaLabel: 'Prepared by',
    },
    {
      key: 'nextPriority',
      label: 'Executive takeaway & next focus',
      placeholder: 'e.g. Expand top-performing search & landing page tests',
      defaultValue: '',
      type: 'textarea',
    },
  ],
  'builtin-weekly-status-report': [
    {
      key: 'clientName',
      label: 'Client name',
      placeholder: 'e.g. Client organization name',
      defaultValue: '',
      token: '[Client name]',
      metaLabel: 'Client',
    },
    {
      key: 'reportingPeriod',
      label: 'Week window',
      placeholder: 'e.g. YYYY-MM-DD to YYYY-MM-DD',
      defaultValue: '',
      allowAi: false,
      token: '[Reporting period]',
      metaLabel: 'Reporting period',
    },
    {
      key: 'preparedBy',
      label: 'Prepared by',
      placeholder: 'e.g. Account lead name',
      defaultValue: '',
      metaLabel: 'Prepared by',
    },
    {
      key: 'primaryFocus',
      label: 'Weekly deliverable focus & blockers',
      placeholder: 'e.g. Launch scheduled creative and confirm CRM webhook',
      defaultValue: '',
      type: 'textarea',
      metaLabel: 'Primary Focus',
    },
  ],
  'builtin-channel-attribution-report': [
    {
      key: 'clientName',
      label: 'Client name',
      placeholder: 'e.g. Client organization name',
      defaultValue: '',
      token: '[Client name]',
      metaLabel: 'Client',
    },
    {
      key: 'reportingPeriod',
      label: 'Review period',
      placeholder: 'e.g. YYYY-MM-DD to YYYY-MM-DD',
      defaultValue: '',
      allowAi: false,
      token: '[Reporting period]',
      metaLabel: 'Reporting period',
    },
    {
      key: 'preparedBy',
      label: 'Prepared by',
      placeholder: 'e.g. Paid media lead name',
      defaultValue: '',
      metaLabel: 'Prepared by',
    },
    {
      key: 'allocationFocus',
      label: 'Budget shift & channel priority note',
      placeholder: 'e.g. Reallocate search budget to high-intent campaigns',
      defaultValue: '',
      type: 'textarea',
      metaLabel: 'Allocation Focus',
    },
  ],
  'builtin-campaign-qa': [
    {
      key: 'clientName',
      label: 'Target client',
      placeholder: 'e.g. Client organization name',
      defaultValue: '',
      token: '[Client name]',
      metaLabel: 'Target client',
    },
    {
      key: 'campaignName',
      label: 'Campaign name (UTM)',
      placeholder: 'e.g. search_brand_campaign',
      defaultValue: '',
      token: '[campaign_name]',
    },
    {
      key: 'utmChannel',
      label: 'Primary channel (UTM source)',
      placeholder: 'e.g. google / meta',
      defaultValue: '',
      token: '[channel]',
    },
    {
      key: 'utmFormat',
      label: 'Ad format (UTM medium)',
      placeholder: 'e.g. cpc / paid_social',
      defaultValue: '',
      token: '[format]',
    },
    {
      key: 'creativeId',
      label: 'Creative ID',
      placeholder: 'e.g. hero_video_primary',
      defaultValue: '',
      token: '[creative_id]',
    },
    {
      key: 'peerReviewer',
      label: 'Peer QA reviewer',
      placeholder: 'e.g. Peer reviewer name and role',
      defaultValue: '',
    },
    {
      key: 'spendCap',
      label: 'Approved spend cap',
      placeholder: 'e.g. Daily or monthly budget cap',
      defaultValue: '',
      type: 'number',
      allowAi: false,
    },
  ],
  'builtin-landing-page-qa': [
    {
      key: 'clientName',
      label: 'Target client',
      placeholder: 'e.g. Client organization name',
      defaultValue: '',
      token: '[Client name]',
      metaLabel: 'Target client',
    },
    {
      key: 'pageSlug',
      label: 'Landing page / funnel slug',
      placeholder: 'e.g. /consultations/offer-page',
      defaultValue: '',
      token: '[Landing page URL]',
      metaLabel: 'Page / Funnel Slug',
    },
    {
      key: 'conversionEvent',
      label: 'Primary conversion event',
      placeholder: 'e.g. generate_lead_form',
      defaultValue: '',
      token: '[Primary event name]',
    },
    {
      key: 'reviewerName',
      label: 'QA reviewer',
      placeholder: 'e.g. QA reviewer name and role',
      defaultValue: '',
      metaLabel: 'Reviewer',
    },
  ],
  'builtin-employee-onboarding': [
    {
      key: 'employeeName',
      label: 'New hire name',
      placeholder: 'e.g. New hire full name',
      defaultValue: '',
      metaLabel: 'New Hire',
    },
    {
      key: 'roleTitle',
      label: 'Role title',
      placeholder: 'e.g. Account Manager (Paid Media)',
      defaultValue: '',
      metaLabel: 'Role',
    },
    {
      key: 'mentorName',
      label: 'Assigned mentor / buddy',
      placeholder: 'e.g. Mentor name and role',
      defaultValue: '',
      metaLabel: 'Mentor / Buddy',
    },
    {
      key: 'clientAccounts',
      label: 'Assigned client accounts',
      placeholder: 'e.g. Assigned client portfolio',
      defaultValue: '',
      token: '[Client name]',
    },
    {
      key: 'firstDeliverable',
      label: 'Solo milestone expectation',
      placeholder: 'e.g. Lead bi-weekly client sync and publish monthly report',
      defaultValue: '',
      type: 'textarea',
    },
    {
      key: 'startDate',
      label: 'Start date',
      placeholder: 'YYYY-MM-DD',
      defaultValue: '',
      type: 'date',
      allowAi: false,
      metaLabel: 'Start Date',
    },
  ],
  'builtin-reporting-audit-drill': [
    {
      key: 'clientName',
      label: 'Practice client account',
      placeholder: 'e.g. Practice client account name',
      defaultValue: '',
      token: '[Client name]',
      metaLabel: 'Practice Client',
    },
    {
      key: 'mentorName',
      label: 'Mentor / evaluator',
      placeholder: 'e.g. Mentor name and role',
      defaultValue: '',
      metaLabel: 'Mentor / Evaluator',
    },
    {
      key: 'trainingFocus',
      label: 'Primary audit focus',
      placeholder: 'e.g. Conversion deduplication and search-term waste audit',
      defaultValue: '',
      metaLabel: 'Training Focus',
    },
    {
      key: 'auditPriority',
      label: 'Trainee goal & deliverable',
      placeholder: 'e.g. Present prioritized account fixes to mentor cleanly',
      defaultValue: '',
      type: 'textarea',
    },
  ],
  'builtin-client-comms-playbook': [
    {
      key: 'clientName',
      label: 'Reference client account',
      placeholder: 'e.g. Client organization name',
      defaultValue: '',
      token: '[Client name]',
      metaLabel: 'Reference Account',
    },
    {
      key: 'mentorCoach',
      label: 'Mentor / coach',
      placeholder: 'e.g. Coach name and role',
      defaultValue: '',
      metaLabel: 'Mentor / Coach',
    },
    {
      key: 'primaryChannel',
      label: 'Recap communication channel',
      placeholder: 'e.g. Shared Slack Connect + Recap Email',
      defaultValue: '',
      token: '[Communication channel]',
      metaLabel: 'Primary Channel',
    },
    {
      key: 'callCadenceFocus',
      label: 'Call framing focus',
      placeholder: 'e.g. Lead with verified outcomes before task statuses',
      defaultValue: '',
      type: 'textarea',
    },
  ],
  'builtin-project-handover': [
    {
      key: 'clientName',
      label: 'Client name',
      placeholder: 'e.g. Client organization name',
      defaultValue: '',
      token: '[Client name]',
      metaLabel: 'Target client',
    },
    {
      key: 'accountDirector',
      label: 'Account director',
      placeholder: 'e.g. Account director name',
      defaultValue: '',
    },
    {
      key: 'technicalLead',
      label: 'Technical / access lead',
      placeholder: 'e.g. Technical lead name',
      defaultValue: '',
    },
    {
      key: 'retentionDays',
      label: 'Archive & purge notice',
      placeholder: 'e.g. Contractual data retention window prior to archive purge',
      defaultValue: '',
    },
    {
      key: 'handoverDate',
      label: 'Final handover date',
      placeholder: 'YYYY-MM-DD',
      defaultValue: '',
      type: 'date',
      allowAi: false,
      metaLabel: 'Handover Date',
    },
  ],
  'builtin-quality-review': [
    {
      key: 'clientName',
      label: 'Target client',
      placeholder: 'e.g. Client organization name',
      defaultValue: '',
      token: '[Client name]',
      metaLabel: 'Target client',
    },
    {
      key: 'deliverableType',
      label: 'Deliverable type',
      placeholder: 'e.g. Meta Carousel & Landing Page Copy',
      defaultValue: '',
      metaLabel: 'Deliverable type',
    },
    {
      key: 'reviewerName',
      label: 'Reviewing art director / lead',
      placeholder: 'e.g. Reviewer name and role',
      defaultValue: '',
      metaLabel: 'Reviewer',
    },
    {
      key: 'brandSpec',
      label: 'Approved brand typography & palette notes',
      placeholder: 'e.g. Primary palette and display typography guidelines',
      defaultValue: '',
    },
    {
      key: 'legalNotes',
      label: 'Required legal / promo disclaimers',
      placeholder: 'e.g. Standard offer terms and trademark notice',
      defaultValue: '',
    },
  ],
  'builtin-incident-triage': [
    {
      key: 'clientName',
      label: 'Affected client',
      placeholder: 'e.g. Client organization name',
      defaultValue: '',
      token: '[Client name]',
      metaLabel: 'Target client',
    },
    {
      key: 'incidentCommander',
      label: 'Incident commander',
      placeholder: 'e.g. On-call incident lead name',
      defaultValue: '',
      metaLabel: 'Incident Commander',
    },
    {
      key: 'incidentSlug',
      label: 'Client channel slug',
      placeholder: 'e.g. client-slug',
      defaultValue: '',
      token: '[client]',
    },
    {
      key: 'spendPauseRule',
      label: 'Ad spend pause trigger',
      placeholder: 'e.g. Broken checkout form or conversion pixel offline during active spend',
      defaultValue: '',
    },
    {
      key: 'slaTarget',
      label: 'Client notification SLA',
      placeholder: 'e.g. Response minutes for P1 outage',
      defaultValue: '',
      type: 'number',
      allowAi: false,
      metaLabel: 'SLA Target',
    },
  ],
  'builtin-tracking-verification': [
    {
      key: 'clientName',
      label: 'Target client',
      placeholder: 'e.g. Client organization name',
      defaultValue: '',
      token: '[Client name]',
      metaLabel: 'Target client',
    },
    {
      key: 'technicalOwner',
      label: 'Tracking specialist',
      placeholder: 'e.g. Analytics owner name and role',
      defaultValue: '',
      metaLabel: 'Technical Owner',
    },
    {
      key: 'conversionGoal',
      label: 'Primary conversion goal',
      placeholder: 'e.g. Appointment Booked Event',
      defaultValue: '',
      token: '[Primary conversion]',
      metaLabel: 'Target Conversion Goal',
    },
    {
      key: 'verificationNotes',
      label: 'Container / platform notes',
      placeholder: 'e.g. GTM web + server container with CAPI deduplication',
      defaultValue: '',
      type: 'textarea',
    },
  ],
  'builtin-ad-account-setup': [
    {
      key: 'clientName',
      label: 'Target client',
      placeholder: 'e.g. Client organization name',
      defaultValue: '',
      token: '[Client name]',
      metaLabel: 'Target client',
    },
    {
      key: 'platformsCovered',
      label: 'Platforms covered',
      placeholder: 'e.g. Google Ads MCC & Meta Business Manager',
      defaultValue: '',
      token: '[Ad platforms]',
      metaLabel: 'Platforms Covered',
    },
    {
      key: 'setupOwner',
      label: 'Setup owner',
      placeholder: 'e.g. Media operations owner name',
      defaultValue: '',
      metaLabel: 'Setup Owner',
    },
    {
      key: 'alertContact',
      label: 'Billing & spend alert contact',
      placeholder: 'e.g. billing-alerts@example.com',
      defaultValue: '',
      token: '[Alert contact]',
    },
  ],
  'builtin-client-nda-policy': [
    {
      key: 'clientScope',
      label: 'Client / account scope',
      placeholder: 'e.g. All retained agency accounts',
      defaultValue: '',
      token: '[Client name]',
    },
    {
      key: 'complianceOfficer',
      label: 'Compliance officer',
      placeholder: 'e.g. Compliance lead name and role',
      defaultValue: '',
      metaLabel: 'Compliance Officer',
    },
    {
      key: 'securityEmail',
      label: 'Security incident email',
      placeholder: 'e.g. security@example.com',
      defaultValue: '',
      token: '[Security contact email]',
    },
    {
      key: 'effectiveDate',
      label: 'Effective date',
      placeholder: 'YYYY-MM-DD',
      defaultValue: '',
      type: 'date',
      allowAi: false,
      metaLabel: 'Effective Date',
    },
  ],
  'builtin-ad-spend-policy': [
    {
      key: 'clientScope',
      label: 'Covered accounts',
      placeholder: 'e.g. All managed paid media accounts',
      defaultValue: '',
      token: '[Client name]',
    },
    {
      key: 'policyOwner',
      label: 'Policy owner / approver',
      placeholder: 'e.g. Finance & Paid Media Ops Lead',
      defaultValue: '',
      metaLabel: 'Policy Owner',
    },
    {
      key: 'escalationContact',
      label: 'Spend anomaly escalation contact',
      placeholder: 'e.g. media-ops@example.com',
      defaultValue: '',
      token: '[Escalation contact]',
    },
    {
      key: 'effectiveDate',
      label: 'Effective date',
      placeholder: 'YYYY-MM-DD',
      defaultValue: '',
      type: 'date',
      allowAi: false,
      metaLabel: 'Effective Date',
    },
  ],
  'builtin-client-sla-policy': [
    {
      key: 'clientScope',
      label: 'Covered accounts',
      placeholder: 'e.g. All retained agency partners',
      defaultValue: '',
      token: '[Client name]',
    },
    {
      key: 'serviceOwner',
      label: 'Service owner',
      placeholder: 'e.g. Client operations lead name',
      defaultValue: '',
      metaLabel: 'Service Owner',
    },
    {
      key: 'escalationEmail',
      label: 'Escalation email',
      placeholder: 'e.g. escalations@example.com',
      defaultValue: '',
      token: '[Escalation email]',
    },
    {
      key: 'effectiveDate',
      label: 'Effective date',
      placeholder: 'YYYY-MM-DD',
      defaultValue: '',
      type: 'date',
      allowAi: false,
      metaLabel: 'Effective Date',
    },
  ],
};

const BLANK_FIELDS: TemplateFieldDef[] = [
  {
    key: 'purposeAndScope',
    label: 'Purpose & scope',
    placeholder: 'e.g. Who this document serves and what outcome it enforces',
    hint: 'Concise prose without invented numbers or dates.',
    defaultValue: '',
    type: 'textarea',
  },
  {
    key: 'keySteps',
    label: 'Key steps / checklist items',
    placeholder: '- Verify requirements\n- Execute core steps\n- Confirm sign-off',
    hint: 'Use bullet points (- ) rather than numbered steps, with no invented numbers or dates.',
    defaultValue: '',
    type: 'textarea',
  },
  {
    key: 'reviewChecks',
    label: 'Verification & sign-off criteria',
    placeholder: 'e.g. Second-pair quality gate completed before client delivery',
    hint: 'Use checklist bullets (- [ ] ) without invented numbers or dates.',
    defaultValue: '',
    type: 'textarea',
  },
  {
    key: 'clientName',
    label: 'Client or context',
    placeholder: 'e.g. Acme Services or Internal Operations',
    defaultValue: '',
    token: '[Client name]',
    metaLabel: 'Context / Client',
  },
  {
    key: 'ownerRole',
    label: 'Document owner / prepared by',
    placeholder: 'e.g. Operations Lead',
    defaultValue: '',
    token: '[Document owner]',
    metaLabel: 'Owner',
  },
  {
    key: 'effectiveDate',
    label: 'Effective date',
    placeholder: 'YYYY-MM-DD',
    defaultValue: '',
    type: 'date',
    allowAi: false,
    metaLabel: 'Effective date',
  },
];

function toCamelKey(label: string): string {
  const cleaned = label.replace(/[^a-zA-Z0-9\s]/g, ' ').trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (!words.length) return 'customField';
  return words
    .map((word, index) =>
      index === 0 ? word.toLowerCase() : word.charAt(0).toUpperCase() + word.slice(1).toLowerCase(),
    )
    .join('');
}

function inferCustomFieldType(label: string): { type: TemplateFieldType; allowAi: boolean } {
  const lower = label.toLowerCase();
  if (/\b(date|deadline|due|timeline|period|start|end)\b/.test(lower)) {
    return { type: 'date', allowAi: false };
  }
  if (/\b(budget|spend|cost|price|amount|count|rate|roas|cpa|metric|number|sla|cap|revenue|leads|clicks)\b/.test(lower)) {
    return { type: 'number', allowAi: false };
  }
  return { type: 'text', allowAi: true };
}

export function extractTemplateFields(template: FillableTemplateInput): TemplateFieldDef[] {
  if (isBlankTemplate(template)) {
    return BLANK_FIELDS.map((item) => ({ ...item }));
  }

  const preset = BUILTIN_FIELD_SCHEMAS[template.id];
  const fields: TemplateFieldDef[] = preset ? preset.map((item) => ({ ...item })) : [];
  const seenTokens = new Set(fields.map((f) => f.token?.toLowerCase()).filter(Boolean));
  const seenKeys = new Set(fields.map((f) => f.key));

  const body = template.content ?? '';
  const placeholderRegex = /\[([A-Za-z][A-Za-z0-9 _/-]{1,40})\]/g;
  let match: RegExpExecArray | null;
  while ((match = placeholderRegex.exec(body)) !== null) {
    const rawToken = match[0];
    const inner = match[1].trim();
    if (!inner || /^x$/i.test(inner)) continue;
    if (seenTokens.has(rawToken.toLowerCase())) continue;
    seenTokens.add(rawToken.toLowerCase());
    let key = toCamelKey(inner);
    while (seenKeys.has(key)) key += '_2';
    seenKeys.add(key);
    const label = inner.charAt(0).toUpperCase() + inner.slice(1).replaceAll('_', ' ');
    const inferred = inferCustomFieldType(label);
    fields.push({
      key,
      label,
      placeholder: inferred.type === 'date' ? 'YYYY-MM-DD' : `Enter ${label.toLowerCase()}`,
      defaultValue: '',
      type: inferred.type,
      allowAi: inferred.allowAi,
      token: rawToken,
    });
  }

  if (fields.length === 0) {
    fields.push(
      {
        key: 'clientName',
        label: 'Client or context name',
        placeholder: 'e.g. Client organization name',
        defaultValue: '',
        metaLabel: 'Context',
      },
      {
        key: 'ownerName',
        label: 'Document owner',
        placeholder: 'e.g. Operations Lead',
        defaultValue: '',
        metaLabel: 'Owner',
      },
      {
        key: 'summaryFocus',
        label: 'Scope or summary note',
        placeholder: 'e.g. Core checklist and handoff steps for client team',
        defaultValue: '',
        type: 'textarea',
      },
      {
        key: 'effectiveDate',
        label: 'Effective date',
        placeholder: 'YYYY-MM-DD',
        defaultValue: '',
        type: 'date',
        allowAi: false,
        metaLabel: 'Effective date',
      },
    );
  }

  return fields;
}

function replaceMetadataLine(markdown: string, metaLabel: string, value: string): string {
  const escaped = metaLabel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`^(\\*\\*${escaped}:\\*\\*\\s*)(.+)$`, 'im');
  if (pattern.test(markdown)) {
    return markdown.replace(pattern, `$1${value}`);
  }
  return markdown;
}

function replaceMarkdownTableBlock(markdown: string, tableMarkdown: string): string {
  const tableRegex = /^\|[^\n]+\|\n\|\s*:?---[^\n]*\|(?:\n\|[^\n]+\|)*/m;
  if (tableRegex.test(markdown)) {
    return markdown.replace(tableRegex, tableMarkdown);
  }
  return `${markdown.trim()}\n\n## Core Metrics & Period-over-Period Performance\n\n${tableMarkdown}`;
}

export function renderFilledTemplate(
  template: FillableTemplateInput,
  values: Record<string, string>,
  fields: TemplateFieldDef[],
  options: {
    highlightBlanks?: boolean;
    docTitle?: string;
    requirements?: string;
    reportMetrics?: ReportMetricRow[];
    reportPeriodStart?: string;
    reportPeriodEnd?: string;
  } = {},
): string {
  let output = (template.content ?? '').trim();
  const resolvedTitle = options.docTitle?.trim() || template.title;
  if (!output) {
    output = `# ${resolvedTitle}\n\n`;
  } else if (options.docTitle?.trim()) {
    output = output.replace(/^#\s+[^\n]+/, `# ${resolvedTitle}`);
  }

  for (const field of fields) {
    const raw = (values[field.key] ?? '').trim();
    const displayValue = raw || (options.highlightBlanks && field.token ? field.token : '');

    if (field.token && displayValue) {
      output = output.replaceAll(field.token, () => displayValue);
    }

    if (field.metaLabel && raw) {
      output = replaceMetadataLine(output, field.metaLabel, raw);
    }
  }

  if (
    template.kind === 'report' &&
    !(values.reportingPeriod ?? '').trim() &&
    options.reportPeriodStart?.trim() &&
    options.reportPeriodEnd?.trim()
  ) {
    const periodText = `${options.reportPeriodStart.trim()} to ${options.reportPeriodEnd.trim()}`;
    output = output.replaceAll('[Reporting period]', () => periodText);
    output = replaceMetadataLine(output, 'Reporting period', periodText);
  }

  if (isBlankTemplate(template)) {
    const purpose =
      values.purposeAndScope?.trim() ||
      'Outline the objective, audience, and boundaries for this document.';
    output = output.replace(
      /## Purpose & Scope\n[\s\S]*?(?=\n## )/,
      `## Purpose & Scope\n${purpose}\n`,
    );

    if (values.keySteps?.trim()) {
      output = output.replace(
        /## Key Steps & Checklist\n[\s\S]*?(?=\n## )/,
        `## Key Steps & Checklist\n${values.keySteps.trim()}\n`,
      );
    }

    if (values.reviewChecks?.trim()) {
      output = output.replace(
        /## Verification & Sign-off\n[\s\S]*$/,
        `## Verification & Sign-off\n${values.reviewChecks.trim()}`,
      );
    }

    if (values.effectiveDate?.trim()) {
      output = output.replace(
        /^(\*\*Document Type:\*\*[^\n]*)$/im,
        `$1\n**Effective date:** ${values.effectiveDate.trim()}`,
      );
    }
  }

  if (template.id === 'builtin-client-onboarding') {
    if (values.accountManager?.trim() || values.technicalLead?.trim()) {
      const owners = [values.accountManager?.trim(), values.technicalLead?.trim()].filter(Boolean).join(', ');
      if (owners && !/Account Manager:/i.test(output)) {
        output = output.replace(
          /(\*\*Effective date:\*\*[^\n]*)/i,
          `$1\n**Assigned leads:** ${owners}`,
        );
      }
      if (values.accountManager?.trim()) {
        output = output.replaceAll('| Account Manager |', `| ${values.accountManager.trim()} |`);
      }
      if (values.technicalLead?.trim()) {
        output = output.replaceAll('| Technical Lead |', `| ${values.technicalLead.trim()} |`);
      }
    }
    if (values.primaryChannel?.trim()) {
      output = output.replace(
        /Establish primary channels \([^)]+\) and bi-weekly sync schedules\./i,
        `Establish primary cadence via ${values.primaryChannel.trim()}.`,
      );
    }
    if (values.northStarKpi?.trim()) {
      output = output.replace(
        /Reiterate quarterly conversion, revenue, and efficiency targets\./i,
        `Align on primary target: ${values.northStarKpi.trim()}.`,
      );
    }
  }

  if (template.id === 'builtin-client-performance' && values.nextPriority?.trim()) {
    output = output.replace(
      /(## Strategic Recommendations for Next Period[\s\S]*)$/,
      `## Strategic Recommendations for Next Period\n- **Primary Priority:** ${values.nextPriority.trim()}\n1. **Scale Winning Creatives:** Allocate additional focus to top-converting ad variations.\n2. **Funnel A/B Testing:** Launch targeted test on landing page conversion steps.\n3. **Attribution Sync:** Keep offline CRM revenue connected to bidding models.`,
    );
  }

  if (template.kind === 'report' && options.reportMetrics?.length) {
    const calculatedTable = buildMetricsMarkdownTable(options.reportMetrics);
    if (calculatedTable) {
      output = replaceMarkdownTableBlock(output, calculatedTable);
    }
  }

  if (template.id === 'builtin-campaign-qa') {
    if (values.spendCap?.trim()) {
      output = output.replace(
        /\| Daily \/ Lifetime Spend Cap \| Verified against signed SOW limits \|/,
        `| Daily / Lifetime Spend Cap | ${values.spendCap.trim()} |`,
      );
    }
    if (values.peerReviewer?.trim()) {
      output = output.replace(
        /(\*\*Sign-off required:\*\*[^\n]*)/i,
        `**Sign-off required:** ${values.peerReviewer.trim()}`,
      );
    }
  }

  if (template.id === 'builtin-employee-onboarding') {
    if (values.employeeName?.trim()) {
      output = output.replace(
        /(\*\*Role:\*\*[^\n]*)/i,
        `**Employee:** ${values.employeeName.trim()}\n$1`,
      );
    }
    if (values.startDate?.trim()) {
      output = output.replace(
        /(\*\*Milestone period:\*\*[^\n]*)/i,
        `**Start date:** ${values.startDate.trim()}\n$1`,
      );
    }
    if (values.firstDeliverable?.trim()) {
      output = output.replace(
        /Deliver independent monthly performance review/i,
        values.firstDeliverable.trim(),
      );
    }
  }

  if (template.id === 'builtin-reporting-audit-drill' && values.auditPriority?.trim()) {
    output = output.replace(
      /(## 3\. Mentor Evaluation Rubric)/,
      `- **Assigned Focus:** ${values.auditPriority.trim()}\n\n$1`,
    );
  }

  if (template.id === 'builtin-client-comms-playbook' && values.callCadenceFocus?.trim()) {
    output = output.replace(
      /(## 3\. Practice Sign-Off)/,
      `- **Call Priority:** ${values.callCadenceFocus.trim()}\n\n$1`,
    );
  }

  if (template.id === 'builtin-tracking-verification' && values.verificationNotes?.trim()) {
    output = output.replace(
      /(## 3\. Documentation & Handoff)/,
      `- **Scope Notes:** ${values.verificationNotes.trim()}\n\n$1`,
    );
  }

  if (template.id === 'builtin-project-handover') {
    if (values.handoverDate?.trim()) {
      output = output.replace(
        /(\*\*Target client:\*\*[^\n]*)/i,
        `$1\n**Handover date:** ${values.handoverDate.trim()}`,
      );
    }
    if (values.accountDirector?.trim()) {
      output = output.replaceAll('| Account Manager |', `| ${values.accountDirector.trim()} |`);
    }
    if (values.technicalLead?.trim()) {
      output = output.replaceAll('| Technical Lead |', `| ${values.technicalLead.trim()} |`);
    }
    if (values.retentionDays?.trim()) {
      output = output.replace(
        /30-day data retention timeline prior to secure archive purge\./i,
        `${values.retentionDays.trim()}.`,
      );
    }
  }

  if (template.id === 'builtin-quality-review') {
    if (values.brandSpec?.trim()) {
      output = output.replace(
        /Color values strictly match official client hex codes in brand guidelines\./i,
        `Brand specification check: ${values.brandSpec.trim()}.`,
      );
    }
    if (values.legalNotes?.trim()) {
      output = output.replace(
        /Mandatory legal disclaimers, terms, and trademarks are correctly formatted\./i,
        `Mandatory disclosures verified: ${values.legalNotes.trim()}`,
      );
    }
  }

  if (template.id === 'builtin-incident-triage') {
    if (values.incidentCommander?.trim()) {
      output = output.replace(
        /(\*\*SLA Target:\*\*[^\n]*)/i,
        `**Incident Commander:** ${values.incidentCommander.trim()}\n$1`,
      );
    }
    if (values.spendPauseRule?.trim()) {
      output = output.replace(
        /Client website down, tracking pixel broken with active ad spend >\$500\/hr, or security compromise\./i,
        `${values.spendPauseRule.trim()} — or confirmed security compromise.`,
      );
    }
  }

  if (template.id === 'builtin-client-nda-policy') {
    if (values.securityEmail?.trim()) {
      output = output.replaceAll('security@scribeops.local', values.securityEmail.trim());
    }
  }

  if (!BUILTIN_FIELD_SCHEMAS[template.id] && !isBlankTemplate(template)) {
    const extraMeta = fields
      .filter((f) => f.metaLabel && (values[f.key] ?? '').trim() && !new RegExp(`\\*\\*${f.metaLabel}:\\*\\*`, 'i').test(output))
      .map((f) => `**${f.metaLabel}:** ${values[f.key].trim()}`);
    if (extraMeta.length > 0) {
      output = output.replace(/^(# [^\n]+\n)/, `$1\n${extraMeta.join('\n')}\n`);
    }
  }

  return output;
}

export function countTemplateCompletion(
  fields: TemplateFieldDef[],
  values: Record<string, string>,
): { total: number; filled: number; blank: number } {
  const total = fields.length;
  const filled = fields.filter((f) => Boolean((values[f.key] ?? '').trim())).length;
  return { total, filled, blank: Math.max(0, total - filled) };
}

export function extractUnfilledPlaceholders(content: string): string[] {
  if (!content || typeof content !== 'string') return [];
  const regex = /\[([A-Za-z0-9 _/&'.,+-]{2,60})\](?!\()/g;
  const matches: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = regex.exec(content)) !== null) {
    const raw = m[1].trim();
    if (raw && raw.toLowerCase() !== 'x' && /[A-Za-z]/.test(raw)) {
      matches.push(`[${raw}]`);
    }
  }
  return Array.from(new Set(matches));
}
