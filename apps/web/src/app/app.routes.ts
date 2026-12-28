import { Route } from '@angular/router';
import { authGuard } from './guards/auth.guard';
import { loggedOutGuard } from './guards/logged-out.guard';

export const appRoutes: Route[] = [
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  {
    path: 'login',
    canActivate: [loggedOutGuard],
    loadComponent: () =>
      import('@patrimo/features').then((m) => m.LoginComponent),
  },
  {
    path: 'auth/callback',
    loadComponent: () =>
      import('@patrimo/features').then(
        (m) => m.AuthCallbackComponent,
      ),
  },
  {
    // Full-screen onboarding, outside the shell on purpose: no sidebar to
    // overwhelm a first-time user.
    path: 'welcome',
    canActivate: [authGuard],
    loadComponent: () =>
      import('@patrimo/features').then((m) => m.WelcomeComponent),
  },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./shell/shell.component').then((m) => m.ShellComponent),
    children: [
      {
        path: 'dashboard',
        loadComponent: () =>
          import('@patrimo/features').then((m) => m.HomeComponent),
      },
      {
        path: 'tools',
        pathMatch: 'full',
        loadComponent: () =>
          import('@patrimo/features').then((m) => m.ToolsComponent),
      },
      {
        // L'ancien tableau de bord, avec ses courbes et ses meilleures positions.
        path: 'tools/overview',
        loadComponent: () =>
          import('@patrimo/features').then((m) => m.DashboardComponent),
      },
      {
        path: 'invest',
        loadComponent: () =>
          import('@patrimo/features').then((m) => m.InvestComponent),
      },
      {
        path: 'analysis',
        loadComponent: () =>
          import('@patrimo/features').then((m) => m.AnalysisComponent),
      },
      {
        path: 'alerts',
        loadComponent: () =>
          import('@patrimo/features').then((m) => m.AlertsComponent),
      },
      {
        path: 'report',
        loadComponent: () =>
          import('@patrimo/features').then((m) => m.ReportComponent),
      },
      {
        path: 'help',
        loadComponent: () =>
          import('@patrimo/features').then((m) => m.HelpComponent),
      },
      {
        path: 'wealth',
        loadComponent: () =>
          import('@patrimo/features').then(
            (m) => m.WealthComponent,
          ),
      },
      {
        path: 'goals',
        loadComponent: () =>
          import('@patrimo/features').then(
            (m) => m.GoalsComponent,
          ),
      },
      {
        path: 'wealth/:id',
        loadComponent: () =>
          import('@patrimo/features').then(
            (m) => m.EnvelopeDetailComponent,
          ),
      },
      {
        path: 'portfolio',
        loadComponent: () =>
          import('@patrimo/features').then(
            (m) => m.PortfolioComponent,
          ),
      },
      // Crédits masqués de l'UI (données et API conservées) : les anciens
      // favoris retombent sur le tableau de bord.
      { path: 'liabilities', redirectTo: 'dashboard' },
      {
        path: 'transactions',
        loadComponent: () =>
          import('@patrimo/features').then(
            (m) => m.TransactionsComponent,
          ),
      },
      {
        path: 'allocation',
        loadComponent: () =>
          import('@patrimo/features').then(
            (m) => m.AllocationComponent,
          ),
      },
      {
        path: 'performance',
        loadComponent: () =>
          import('@patrimo/features').then(
            (m) => m.PerformanceComponent,
          ),
      },
      {
        path: 'tools/analyses',
        loadComponent: () =>
          import('@patrimo/features').then((m) => m.AnalysesComponent),
        children: [
          { path: '', pathMatch: 'full', redirectTo: 'indicators' },
          {
            path: 'indicators',
            loadComponent: () =>
              import('@patrimo/features').then((m) => m.IndicatorsComponent),
          },
          {
            path: 'cashflow',
            loadComponent: () =>
              import('@patrimo/features').then((m) => m.CashflowComponent),
          },
          {
            path: 'projection',
            loadComponent: () =>
              import('@patrimo/features').then((m) => m.ProjectionComponent),
          },
        ],
      },
      // Anciennes URLs (bookmarks, raccourcis) — redirigées vers les onglets Analyses.
      { path: 'tools/indicators', redirectTo: 'tools/analyses/indicators' },
      { path: 'tools/cashflow',   redirectTo: 'tools/analyses/cashflow' },
      { path: 'tools/projection', redirectTo: 'tools/analyses/projection' },
      {
        path: 'tools/report',
        loadComponent: () =>
          import('@patrimo/features').then((m) => m.ReportComponent),
      },
      {
        path: 'tools/dca',
        loadComponent: () =>
          import('@patrimo/features').then((m) => m.DcaComponent),
      },
      {
        path: 'tools/calendar',
        loadComponent: () =>
          import('@patrimo/features').then(
            (m) => m.CalendarComponent,
          ),
      },
      {
        path: 'tools/compare',
        loadComponent: () =>
          import('@patrimo/features').then(
            (m) => m.CompareComponent,
          ),
      },
      {
        path: 'tools/alerts',
        loadComponent: () =>
          import('@patrimo/features').then(
            (m) => m.AlertsComponent,
          ),
      },
      {
        path: 'tools/glossary',
        loadComponent: () =>
          import('@patrimo/features').then(
            (m) => m.GlossaryComponent,
          ),
      },
      {
        path: 'tools/tips',
        loadComponent: () =>
          import('@patrimo/features').then(
            (m) => m.TipsComponent,
          ),
      },
      {
        path: 'settings',
        loadComponent: () =>
          import('@patrimo/features').then((m) => m.SettingsLayoutComponent),
        children: [
          { path: '', pathMatch: 'full', redirectTo: 'general' },
          {
            path: 'general',
            loadComponent: () =>
              import('@patrimo/features').then((m) => m.GeneralSettingsComponent),
          },
          {
            path: 'goals',
            loadComponent: () =>
              import('@patrimo/features').then((m) => m.GoalsSettingsComponent),
          },
          {
            path: 'allocation',
            loadComponent: () =>
              import('@patrimo/features').then((m) => m.AllocationSettingsComponent),
          },
          {
            path: 'funds',
            loadComponent: () =>
              import('@patrimo/features').then((m) => m.FundsSettingsComponent),
          },
          {
            path: 'activity',
            loadComponent: () =>
              import('@patrimo/features').then((m) => m.ActivitySettingsComponent),
          },
          {
            path: 'audit',
            loadComponent: () =>
              import('@patrimo/features').then((m) => m.AuditSettingsComponent),
          },
        ]
      },
      // Keep old links working or remove them since they are covered by the new ones
      { path: 'settings/preferences', redirectTo: 'settings/general' },
    ],
  },
];
