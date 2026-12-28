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
            <label class="toggle">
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
  styles: `
    h2 { margin: 0 0 6px; font-size: 17px; font-weight: 600; letter-spacing: -0.02em; }
    p { margin: 8px 0 0; color: var(--ink-3); font-size: 14px; }
    ul { margin: 0; padding: 0; list-style: none; }
    li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 20px; min-height: 60px; border-top: 1px solid var(--rule-soft); }
    li:first-child { border-top: 0; }
    .toggle { display: flex; align-items: center; gap: 12px; min-height: 44px; cursor: pointer; }
    .threshold { display: flex; align-items: center; gap: 8px; font-size: 14px; color: var(--ink-3); }
    input[type='number'] { width: 84px; min-height: 40px; padding: 0 10px; border: 1px solid var(--rule); border-radius: var(--r); background: var(--surface); color: var(--ink); font: inherit; text-align: right; }
    input[role='switch'] {
      appearance: none; position: relative; flex: none; width: 40px; height: 24px; margin: 0; border-radius: 12px; background: var(--ink-4); cursor: pointer; transition: background 140ms var(--ease-out);
      &::after { content: ''; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%; background: #fff; transition: transform 140ms var(--ease-out); }
      &:checked { background: var(--brand); &::after { transform: translateX(16px); } }
      &:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
    }
  `,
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
