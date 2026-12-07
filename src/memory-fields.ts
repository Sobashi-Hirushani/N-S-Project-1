export const memoryProfileTypes = {
  general: { label: 'General', fields: {} },
  company: {
    label: 'Company',
    fields: { overview: 'Company details', departments: 'Departments', brandVoice: 'Brand voice', preferredTerms: 'Preferred terms', standards: 'Checks before approval', reporting: 'Reporting preferences' },
  },
  department: {
    label: 'Department',
    fields: { responsibilities: 'Roles and responsibilities', approvals: 'Decision and approval responsibilities', standards: 'Operational standards' },
  },
  client: {
    label: 'Client',
    fields: { overview: 'Client and engagement overview', industry: 'Industry', goals: 'Goals', brandVoice: 'Client brand voice', reporting: 'Reporting preferences' },
  },
} as const;
export type MemoryProfileType = keyof typeof memoryProfileTypes;
export type MemoryProfile = {
  id: string;
  label: string;
  notes: string;
  type: MemoryProfileType;
  context: Record<string, string> | null;
  revision: number;
  hasLogo?: boolean;
};
export const limitProfileField = 1000;
export const maxSelectedProfiles = 3;

export const profileScope = {
  general: 'Any draft',
  company: 'SOPs and client reports',
  department: 'Suggested for SOPs and operations',
  client: 'Suggested for client-specific drafts',
} as const;
