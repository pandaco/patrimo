import { Route } from '@angular/router';
import { authGuard } from './guards/auth.guard';
import { loggedOutGuard } from './guards/logged-out.guard';

/** Adresses d'avant le regroupement des pages : un ancien favori mène à la page qui a repris le sujet. */
const FORMER_PATHS: Record<string, string> = {
  welcome: 'dashboard',
  wealth: 'dashboard',
  liabilities: 'dashboard',
  tools: 'dashboard',
  'tools/overview': 'dashboard',
  allocation: 'invest',
  'tools/dca': 'invest',
  'settings/allocation': 'invest',
  performance: 'analysis',
  'tools/analyses': 'analysis',
  'tools/analyses/indicators': 'analysis',
  'tools/analyses/cashflow': 'analysis',
  'tools/indicators': 'analysis',
  'tools/cashflow': 'analysis',
  'tools/compare': 'analysis',
  'tools/calendar': 'analysis',
  'tools/analyses/projection': 'goals',
  'tools/projection': 'goals',
  'settings/goals': 'goals',
  'tools/alerts': 'alerts',
  'tools/report': 'report',
  'tools/glossary': 'help',
  'tools/tips': 'help',
  'settings/audit': 'settings/activity',
  'settings/preferences': 'settings/general',
};

export const appRoutes: Route[] = [
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  {
    path: 'login',
    canActivate: [loggedOutGuard],
    loadComponent: () => import('@patrimo/features').then(m => m.LoginComponent),
  },
  {
    path: 'auth/callback',
    loadComponent: () => import('@patrimo/features').then(m => m.AuthCallbackComponent),
  },
  ...Object.entries(FORMER_PATHS).map(([path, target]): Route => ({ path, pathMatch: 'full', redirectTo: `/${target}` })),
  {
    path: 'portfolio',
    pathMatch: 'full',
    redirectTo: ({ queryParams }) => queryParams['isin'] ? `/dashboard?fund=${encodeURIComponent(queryParams['isin'])}` : '/dashboard',
  },
  { path: 'wealth/:id', redirectTo: ({ params }) => `/dashboard?account=${encodeURIComponent(params['id'])}` },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./shell/shell.component').then(m => m.ShellComponent),
    children: [
      { path: 'dashboard', loadComponent: () => import('@patrimo/features').then(m => m.HomeComponent) },
      { path: 'transactions', loadComponent: () => import('@patrimo/features').then(m => m.TransactionsComponent) },
      { path: 'invest', loadComponent: () => import('@patrimo/features').then(m => m.InvestComponent) },
      { path: 'withdrawal', loadComponent: () => import('@patrimo/features').then(m => m.WithdrawalComponent) },
      { path: 'analysis', loadComponent: () => import('@patrimo/features').then(m => m.AnalysisComponent) },
      { path: 'goals', loadComponent: () => import('@patrimo/features').then(m => m.GoalsComponent) },
      { path: 'alerts', loadComponent: () => import('@patrimo/features').then(m => m.AlertsComponent) },
      { path: 'report', loadComponent: () => import('@patrimo/features').then(m => m.ReportComponent) },
      { path: 'help', loadComponent: () => import('@patrimo/features').then(m => m.HelpComponent) },
      {
        path: 'settings',
        loadComponent: () => import('@patrimo/features').then(m => m.SettingsLayoutComponent),
        children: [
          { path: '', pathMatch: 'full', redirectTo: 'general' },
          { path: 'general', loadComponent: () => import('@patrimo/features').then(m => m.GeneralSettingsComponent) },
          { path: 'funds', loadComponent: () => import('@patrimo/features').then(m => m.FundsSettingsComponent) },
          { path: 'activity', loadComponent: () => import('@patrimo/features').then(m => m.ActivitySettingsComponent) },
        ],
      },
    ],
  },
  { path: '**', redirectTo: '/dashboard' },
];
