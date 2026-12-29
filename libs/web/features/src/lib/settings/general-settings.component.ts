import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { API_BASE_URL, EtfService, PreferencesService, ToastService } from '@patrimo/data-access';
import { InfoComponent } from '@patrimo/ui';
import { firstValueFrom } from 'rxjs';
import { RegularSettingsComponent } from './regular-settings.component';
import { ReminderSettingsComponent } from './reminder-settings.component';

const CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF'] as const;
const DEFAULT_BENCHMARK = 'FR0010261198';

@Component({
  selector: 'app-general-settings',
  standalone: true,
  imports: [FormsModule, InfoComponent, RegularSettingsComponent, ReminderSettingsComponent],
  templateUrl: './general-settings.component.html',
  styleUrl: './general-settings.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GeneralSettingsComponent {
  private readonly preferences = inject(PreferencesService);
  private readonly etfs = inject(EtfService);
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);
  private readonly toast = inject(ToastService);

  protected readonly currencies = CURRENCIES;
  protected readonly loading = this.preferences.loading;
  protected readonly monthlyTarget = linkedSignal<number | null>(() => this.preferences.current().monthlyTarget);
  protected readonly horizonYears = linkedSignal<number | null>(() => this.preferences.current().horizonYears);
  protected readonly displayCurrency = linkedSignal(() => this.preferences.current().displayCurrency);
  protected readonly benchmarkIsin = linkedSignal(() => this.preferences.current().benchmarkIsin);
  /** Un indice se choisit parmi les fonds cotés ; le MSCI World reste proposé même absent du catalogue. */
  protected readonly benchmarks = computed(() => {
    const funds = this.etfs.all().filter(etf => !etf.valuation).map(etf => ({ isin: etf.isin, label: etf.index ? `${etf.index} (${etf.name})` : etf.name }));
    return funds.some(fund => fund.isin === DEFAULT_BENCHMARK) ? funds : [{ isin: DEFAULT_BENCHMARK, label: 'MSCI World' }, ...funds];
  });

  protected readonly saving = signal(false);
  protected async save(): Promise<void> {
    if (this.saving()) return;
    this.saving.set(true);
    try {
      await this.preferences.update({
        monthlyTarget: Math.max(0, this.monthlyTarget() ?? 0),
        horizonYears: Math.max(0, Math.min(100, Math.round(this.horizonYears() ?? 0))),
        displayCurrency: this.displayCurrency(),
        benchmarkIsin: this.benchmarkIsin() || DEFAULT_BENCHMARK,
      });
      this.toast.success('Réglages enregistrés.');
    } catch {
      this.toast.error('Les réglages n’ont pas pu être enregistrés. Réessayer.');
    } finally {
      this.saving.set(false);
    }
  }

  protected readonly refreshing = signal(false);
  /** Cours, historiques et composition des fonds : tout est redemandé, rien de saisi n'est touché. */
  protected async refresh(): Promise<void> {
    if (this.refreshing()) return;
    this.refreshing.set(true);
    try {
      await firstValueFrom(this.http.delete(`${this.baseUrl}/portfolio/cache`));
      this.etfs.reload();
      this.toast.success('Cours actualisés.');
    } catch {
      this.toast.error('L’actualisation a échoué. Réessayer.');
    } finally {
      this.refreshing.set(false);
    }
  }
}
