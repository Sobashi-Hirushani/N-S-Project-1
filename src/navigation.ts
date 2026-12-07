import {
  BarChart3, CircleHelp, CreditCard, Database, FilePlus2, Files,
  LayoutDashboard, PanelsTopLeft, Settings, Sparkles, Users, ContactRound,
} from 'lucide-react';

export const navigation = [
  { label: 'Workspace', pages: [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'create', label: 'Create Document', icon: FilePlus2, future: true },
    { id: 'documents', label: 'All Documents', icon: Files },
  ] },
  { label: 'Generators', pages: [
    { id: 'sop', label: 'SOP Generator', icon: Sparkles, future: true },
    { id: 'reports', label: 'Client Reports', icon: BarChart3, future: true },
    { id: 'templates', label: 'Templates', icon: PanelsTopLeft, future: true },
  ] },
  { label: 'Business', pages: [
    { id: 'memory', label: 'Business Memory', icon: Database, future: true },
    { id: 'profiles', label: 'Client Profiles', icon: ContactRound, future: true },
    { id: 'team', label: 'Team Members', icon: Users, future: true },
  ] },
  { label: 'Preferences', pages: [
    { id: 'settings', label: 'Appearance', icon: Settings },
    { id: 'billing', label: 'Billing & Usage', icon: CreditCard, future: true },
    { id: 'help', label: 'Help & Support', icon: CircleHelp, future: true },
  ] },
];

export const pages = navigation.flatMap((group) => group.pages);
