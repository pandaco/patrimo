import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { AuditLogService } from '@patrimo/data-access';

/** Ce que chaque écriture a changé, en clair. Le reste (cours) n'est pas une saisie. */
const SENTENCES: Record<string, string> = {
  'Transaction.create': 'Opération ajoutée',
  'Transaction.update': 'Opération modifiée',
  'Transaction.remove': 'Opération supprimée',
  'Transaction.import': 'Opérations importées',
  'Transaction.transfer': 'Virement entre comptes ajouté',
  'Envelope.create': 'Compte ajouté',
  'Envelope.update': 'Compte modifié',
  'Envelope.remove': 'Compte supprimé',
  'Etf.create': 'Fonds ajouté',
  'Etf.update': 'Fonds modifié',
  'Etf.delete': 'Fonds supprimé',
  'Goal.create': 'Objectif ajouté',
  'Goal.update': 'Objectif modifié',
  'Goal.remove': 'Objectif supprimé',
  'Preferences.update': 'Réglages modifiés',
  'Alert.createRule': 'Réglage de « À faire » modifié',
  'Alert.updateRule': 'Réglage de « À faire » modifié',
};
const WHEN = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

@Component({
  selector: 'app-activity-settings',
  standalone: true,
  template: `
    <section class="card" data-testid="activity">
      <h2>Tes dernières modifications</h2>
      <ul>
        @for (entry of entries(); track entry.id) { <li><span>{{ entry.label }}</span><time>{{ entry.when }}</time></li> }
        @empty { <li>{{ loading() ? 'Chargement…' : 'Rien pour le moment.' }}</li> }
      </ul>
    </section>
  `,
  styles: `
    .card { max-width: 760px; }
    h2 { margin: 0 0 6px; font-size: 17px; font-weight: 600; letter-spacing: -0.02em; }
    ul { margin: 0; padding: 0; list-style: none; }
    li { display: flex; justify-content: space-between; gap: 14px; padding: 11px 0; border-top: 1px solid var(--rule-soft); }
    time { color: var(--ink-3); font-size: 14px; white-space: nowrap; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActivitySettingsComponent {
  private readonly auditLog = inject(AuditLogService);
  protected readonly loading = this.auditLog.loading;
  protected readonly entries = computed(() => this.auditLog.all().flatMap(entry => {
    const label = SENTENCES[`${entry.resource}.${entry.action}`];
    return label ? [{ id: entry.id, label, when: WHEN.format(new Date(entry.createdAt)) }] : [];
  }));
}
