import { AppIconName } from '@patrimo/ui';

export interface NavigationEntry {
  id: 'wealth' | 'transactions' | 'invest' | 'withdrawal' | 'analysis' | 'goals';
  label: string;
  route: string;
  icon: AppIconName;
  shortcut: string;
}

/** Les pages du menu. Le reste (alertes, bilan, réglages, aide) s'ouvre depuis la cloche ou le menu utilisateur. */
export const NAVIGATION: readonly NavigationEntry[] = [
  { id: 'wealth',       label: 'Patrimoine', route: '/dashboard',    icon: 'dashboard',   shortcut: 'D' },
  { id: 'transactions', label: 'Opérations', route: '/transactions', icon: 'transaction', shortcut: 'T' },
  { id: 'invest',       label: 'Investir',   route: '/invest',       icon: 'alloc',       shortcut: 'I' },
  { id: 'withdrawal',   label: 'Retirer',    route: '/withdrawal',   icon: 'cash',        shortcut: 'R' },
  { id: 'analysis',     label: 'Analyse',    route: '/analysis',     icon: 'perf',        shortcut: 'A' },
  { id: 'goals',        label: 'Objectifs',  route: '/goals',        icon: 'goal',        shortcut: 'O' },
];

function pathOf(url: string): string {
  return url.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
}

/** Entrée du menu à allumer pour une adresse donnée. */
export function sectionOf(url: string): NavigationEntry | null {
  const path = pathOf(url);
  // Le bilan s'ouvre depuis Analyse.
  if (path === '/report') return NAVIGATION.find(item => item.id === 'analysis') ?? null;
  return NAVIGATION.find(item => path === item.route) ?? null;
}

/** Page à laquelle revenir ; `null` sur les pages du menu. */
export function parentOf(url: string): NavigationEntry | null {
  const section = sectionOf(url);
  if (section && pathOf(url) === section.route) return null;
  return section ?? NAVIGATION[0];
}
