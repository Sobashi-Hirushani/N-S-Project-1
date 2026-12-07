import { BookOpen } from 'lucide-react';
import commercial from '../config/commercial.json';

export const brand = {
  name: 'ScribeOps',
  mark: BookOpen,
  favicon: 'scribeops.svg',
  supportEmail: import.meta.env?.VITE_SUPPORT_EMAIL?.trim() || commercial.supportEmail,
  workspace: 'Northstar Digital',
  workspaceInitials: 'ND',
  agencyHandbookName: 'Northstar',
  person: 'Elena Rostova',
  initials: 'ER',
  firstName: 'Elena',
  role: 'Operations Lead',
  palette: {
    light: {
      accent: '#5940d8',
      accentHover: '#4730b8',
      onAccent: '#fff',
      accentSoft: '#ebe8ff',
      accentInk: '#412b9d',
      focus: '#4730b8',
    },
    dark: {
      accent: '#5940d8',
      accentHover: '#624ade',
      onAccent: '#fff',
      accentSoft: '#35265f',
      accentInk: '#e6deff',
      focus: '#c0b2ff',
    },
  },
} as const;
