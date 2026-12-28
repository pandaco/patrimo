import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AlertType } from '@patrimo/contracts';
import { AlertService, ToastService } from '@patrimo/data-access';
import { alertRoute } from './alert-route';

interface RuleText {
  type: AlertType;
  label: string;
  /** Le seuil réglable, quand il y en a un. */
  threshold: { before: string; unit: string; initial: number } | null;
}

const RULES: RuleText[] = [
  { type: 'DCA_PENDING',       label: 'Aucun achat ce mois-ci', threshold: null },
  { type: 'ALLOCATION_DRIFT',  label: 'Tes fonds s’éloignent de ta répartition', threshold: { before: 'à partir de', unit: 'points', initial: 5 } },
  { type: 'CASH_IDLE',         label: 'Des espèces dorment sur un compte', threshold: { before: 'à partir de', unit: '€', initial: 100 } },
  { type: 'PLAFOND_NEAR',      label: 'Un plafond est presque atteint', threshold: { before: 'à partir de', unit: '%', initial: 80 } },
  { type: 'PEA_AGE_NEAR',      label: 'Un PEA arrive à 5 ans', threshold: null },
  { type: 'DIVIDEND_RECENT',   label: 'Un dividende est arrivé', threshold: { before: 'depuis moins de', unit: 'jours', initial: 7 } },
  { type: 'USD_CONCENTRATION', label: 'Beaucoup de fonds cotés en dollars', threshold: { before: 'à partir de', unit: '%', initial: 70 } },
];

@Component({
  selector: 'app-alerts',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './alerts.component.html',
  styleUrl: './alerts.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AlertsComponent {
  private readonly alerts = inject(AlertService);
  private readonly toast = inject(ToastService);

  protected readonly route = alertRoute;
  protected readonly loading = this.alerts.loading;
  protected readonly active = computed(() => this.alerts.all().filter(alert => !alert.dismissed));
  protected readonly ignored = computed(() => this.alerts.all().filter(alert => alert.dismissed));
  protected readonly showIgnored = signal(false);

  protected readonly rules = computed(() => RULES.map(text => {
    const saved = this.alerts.rules().find(rule => rule.type === text.type);
    const threshold = saved?.threshold ?? text.threshold?.initial ?? 0;
    return {
      ...text,
      id: saved?.id ?? null,
      enabled: saved?.enabled ?? true,
      value: text.threshold?.unit === '%' && threshold <= 1 ? threshold * 100 : threshold,
    };
  }));

  protected dismiss(id: string): Promise<void> {
    return this.run(() => this.alerts.dismiss(id));
  }

  protected async change(type: AlertType, patch: { enabled?: boolean; threshold?: number }): Promise<void> {
    if (patch.threshold !== undefined && !(patch.threshold > 0)) return;
    const rule = this.rules().find(item => item.type === type);
    if (!rule) return;
    await this.run(() => rule.id
      ? this.alerts.updateRule(rule.id, patch)
      : this.alerts.createRule({ type, threshold: rule.value, channels: ['WEB'], enabled: true, ...patch }));
  }

  private async run(action: () => Promise<void>): Promise<void> {
    try {
      await action();
    } catch {
      this.toast.error('Le changement n’a pas pu être enregistré. Réessaie.');
    }
  }
}
