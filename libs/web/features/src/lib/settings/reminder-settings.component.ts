import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { AlertType } from '@patrimo/contracts';
import { ReminderRuleService, ToastService } from '@patrimo/data-access';

const REMINDERS: readonly { type: AlertType; label: string }[] = [
  { type: 'MONTHLY_INVESTMENT', label: 'Ce qu’il me reste à investir ce mois-ci' },
  { type: 'TAX_DEADLINE', label: 'Une date d’impôt qui approche' },
  { type: 'CEILING_NEAR', label: 'Un plafond bientôt atteint' },
];

/** Ce que l'accueil rappelle dans « À faire ». */
@Component({
  selector: 'app-reminder-settings',
  standalone: true,
  template: `
    <section class="card" data-testid="reminder-settings">
      <h2>Dans « À faire », rappelle-moi…</h2>
      <ul>
        @for (reminder of reminders(); track reminder.type) {
          <li>
            <label>
              <input type="checkbox" role="switch" [checked]="reminder.enabled" (change)="change(reminder.type, { enabled: $any($event.target).checked })" />
              {{ reminder.label }}
            </label>
            @if (reminder.type === 'CEILING_NEAR' && reminder.enabled) {
              <label class="threshold">à partir de
                <input type="number" min="1" max="99" [value]="reminder.threshold" aria-label="Remplissage du plafond, en %"
                       (change)="change(reminder.type, { threshold: +$any($event.target).value })" /> %
              </label>
            }
          </li>
        }
      </ul>
      <p>Une information manquante s’affiche toujours : elle fausse tes montants.</p>
    </section>
  `,
  styleUrl: './switches.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReminderSettingsComponent {
  private readonly service = inject(ReminderRuleService);
  private readonly toast = inject(ToastService);

  protected readonly reminders = computed(() => REMINDERS.map(reminder => ({ ...reminder, ...this.service.rules()[reminder.type] })));

  protected async change(type: AlertType, patch: { enabled?: boolean; threshold?: number }): Promise<void> {
    if (patch.threshold !== undefined && !(patch.threshold > 0 && patch.threshold < 100)) return;
    try {
      await this.service.change(type, patch);
    } catch {
      this.toast.error('Le changement n’a pas pu être enregistré. Réessaie.');
    }
  }
}
