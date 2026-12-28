import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '@patrimo/data-access';
import { AppIconComponent, AppIconName } from '@patrimo/ui';

interface Tool { label: string; hint: string; route: string; icon: AppIconName }

const SECTIONS: { title: string; tools: Tool[] }[] = [
  {
    title: 'Regarder de plus près',
    tools: [
      { label: 'Mes comptes',      hint: 'Tout le détail, compte par compte',   route: '/wealth',         icon: 'wealth' },
      { label: 'Mes positions',    hint: 'Chaque fonds, son prix, ses gains',   route: '/portfolio',      icon: 'portfolio' },
      { label: 'Performance',      hint: 'Comparée à un indice',                route: '/performance',    icon: 'perf' },
      { label: 'Vue détaillée',    hint: 'Courbes et meilleures positions',     route: '/tools/overview', icon: 'dashboard' },
      { label: 'Analyses',         hint: 'Indicateurs, flux, projection',       route: '/tools/analyses', icon: 'analyses' },
      { label: 'Dividendes',       hint: 'Calendrier des revenus',              route: '/tools/calendar', icon: 'calendar' },
      { label: 'Bilan PDF',        hint: 'À imprimer ou à garder',              route: '/tools/report',   icon: 'report' },
    ],
  },
  {
    title: 'Décider',
    tools: [
      { label: 'Répartition cible', hint: 'Écart avec ce que tu vises',   route: '/allocation',    icon: 'alloc' },
      { label: 'Achat régulier',    hint: 'Quoi acheter ce mois-ci',      route: '/tools/dca',     icon: 'dca' },
      { label: 'Comparateur',       hint: 'Deux fonds côte à côte',       route: '/tools/compare', icon: 'compare' },
      { label: 'Alertes',           hint: 'Ce que tu veux surveiller',    route: '/tools/alerts',  icon: 'bell' },
    ],
  },
  {
    title: 'Aide et réglages',
    tools: [
      { label: 'Conseils',   hint: 'Les bases, en court',        route: '/tools/tips',     icon: 'tips' },
      { label: 'Glossaire',  hint: 'Les mots de la finance',     route: '/tools/glossary', icon: 'glossary' },
      { label: 'Paramètres', hint: 'Profil, devise, historique', route: '/settings',       icon: 'settings' },
    ],
  },
];

@Component({
  selector: 'app-tools',
  standalone: true,
  imports: [RouterLink, AppIconComponent],
  templateUrl: './tools.component.html',
  styleUrl: './tools.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToolsComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly sections = SECTIONS;

  protected async logout(): Promise<void> {
    await this.auth.logout();
    this.router.navigateByUrl('/login');
  }
}
