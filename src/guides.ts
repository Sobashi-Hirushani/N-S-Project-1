type GuideField = { key: string; label: string; required?: boolean };
type GuideStep = { title: string; fields: readonly GuideField[] };
type Guide = { steps: readonly GuideStep[]; headings: readonly string[] };

export const maxGuideFieldLength = 700;

export const documentKindLabels = {
  sop: 'Standard operating procedure',
  report: 'Client report',
  'work-instruction': 'Work instruction',
  'training-guide': 'Training guide',
  'qa-checklist': 'QA checklist',
  policy: 'Department policy',
} as const;

const wizardContextFields = [
  { key: 'prompt', label: 'Describe what you need' },
  { key: 'department', label: 'Department' },
  { key: 'experience', label: 'Experience level' },
];
const contextFields = [
  { key: 'purpose', label: 'Purpose', required: true },
  { key: 'scope', label: 'Scope' },
];
const preparationFields = [
  { key: 'roles', label: 'Roles and responsibilities' },
  { key: 'prerequisites', label: 'Prerequisites' },
  { key: 'resources', label: 'Required resources' },
];
const executionFields = [
  { key: 'procedure', label: 'Procedure steps', required: true },
  { key: 'decisions', label: 'Decision points' },
  { key: 'exceptions', label: 'Exceptions and escalation' },
];
const governanceFields = [
  { key: 'quality', label: 'Quality checks' },
  { key: 'governance', label: 'Required checks' },
  { key: 'approval', label: 'Reviewer and approval expectations' },
];

function guide(subject: string, execution: string, headings: readonly string[]): Guide {
  return {
    steps: [
      { title: 'Purpose and scope', fields: [{ key: 'subject', label: subject, required: true }, ...wizardContextFields, ...contextFields] },
      { title: 'People and preparation', fields: preparationFields },
      { title: 'Execution and exceptions', fields: [{ ...executionFields[0], label: execution }, ...executionFields.slice(1)] },
      { title: 'Quality and governance', fields: governanceFields },
      { title: 'Review and compile', fields: [] },
    ],
    headings,
  };
}

export const documentGuides: Record<string, Guide> = {
  sop: {
    steps: [
      { title: 'Basics', fields: [
        { key: 'subject', label: 'Process name', required: true }, { key: 'prompt', label: 'Describe what you need' }, { key: 'department', label: 'Department' },
        { key: 'roles', label: 'Who follows this procedure?' }, { key: 'experience', label: 'Experience level' }, ...contextFields,
      ] },
      { title: 'Company standards', fields: [...preparationFields.slice(1), ...executionFields] },
      { title: 'Checks before approval', fields: governanceFields },
      { title: 'Create SOP', fields: [] },
    ],
    headings: ['Goal and scope', 'What you need before starting', 'Step-by-step', 'If something goes wrong', 'Checklist'],
  },
  'work-instruction': guide('Task name', 'Task instructions', [
    'Expected outcome', 'People and materials', 'Work instructions', 'Exceptions and escalation', 'Completion and approval',
  ]),
  'training-guide': guide('Training subject', 'Learning and practice activities', [
    'Learning objectives', 'Preparation and resources', 'Training and practice', 'Support and escalation', 'Assessment and feedback',
  ]),
  'qa-checklist': guide('Review subject', 'Verification items', [
    'Scope and evidence', 'Reviewer preparation', 'Verification checklist', 'Exceptions and escalation', 'Quality and sign-off',
  ]),
  policy: guide('Policy subject', 'Policy requirements', [
    'Purpose and applicability', 'Roles and obligations', 'Policy requirements', 'Exceptions and escalation', 'Governance and approval',
  ]),
};
