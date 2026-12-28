import { AppIconName } from '@patrimo/ui';

export interface NavigationEntry {
  id: 'wealth' | 'transactions' | 'goals' | 'tools';
  label: string;
  route: string;
  icon: AppIconName;
  shortcut: string;
}

/** Les quatre entrées du menu. Toutes les autres pages s'ouvrent depuis « Outils ». */
export const NAVIGATION: readonly NavigationEntry[] = [
  { id: 'wealth',       label: 'Patrimoine', route: '/dashboard',    icon: 'dashboard',   shortcut: 'D' },
  { id: 'transactions', label: 'Opérations', route: '/transactions', icon: 'transaction', shortcut: 'T' },
  { id: 'goals',        label: 'Objectifs',  route: '/goals',        icon: 'goal',        shortcut: 'O' },
  { id: 'tools',        label: 'Outils',     route: '/tools',        icon: 'tools',       shortcut: 'U' },
];

/** Pages rangées sous « Outils » sans porter `/tools` dans leur adresse. */
const TOOL_PATHS = new Set(['/wealth', '/portfolio', '/allocation', '/performance']);

function pathOf(url: string): string {
  return url.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
}

/** Entrée du menu à allumer pour une adresse donnée. */
export function sectionOf(url: string): NavigationEntry | null {
  const path = pathOf(url);
  if (TOOL_PATHS.has(path) || path.startsWith('/tools') || path.startsWith('/settings')) return entry('tools');
  if (path.startsWith('/dashboard') || path.startsWith('/wealth/')) return entry('wealth');
  if (path.startsWith('/transactions')) return entry('transactions');
  if (path.startsWith('/goals')) return entry('goals');
  return null;
}

/** Page d'où l'on vient quand on est descendu d'un niveau ; `null` sur les quatre pages du menu. */
export function parentOf(url: string): NavigationEntry | null {
  const section = sectionOf(url);
  return section && pathOf(url) !== section.route ? section : null;
}

function entry(id: NavigationEntry['id']): NavigationEntry {
  return NAVIGATION.find(item => item.id === id) as NavigationEntry;
}
