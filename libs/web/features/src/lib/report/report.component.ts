import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { AuthService, EnvelopeService, PERIOD_OPTIONS, TransactionService, WealthOverviewService, contributionsByAccount } from '@patrimo/data-access';
import { formatDate } from '@patrimo/ui';
import { groupByAccount, groupByType, summarise } from '../home/wealth-groups';
import { MoneyService } from '../shared/money.service';
import { startOfYearISO } from '../shared/realized-gain';
import { computeTaxEstimate } from '../tax/tax-estimate';

/** Une page à imprimer ou à enregistrer en PDF, avec les mêmes montants que l'accueil. */
@Component({
  selector: 'app-report',
  standalone: true,
  templateUrl: './report.component.html',
  styleUrl: './report.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReportComponent {
  private readonly overview = inject(WealthOverviewService);
  private readonly envelopes = inject(EnvelopeService);
  private readonly transactions = inject(TransactionService);
  protected readonly money = inject(MoneyService);
  protected readonly formatDate = formatDate;

  protected readonly user = inject(AuthService).user;
  protected readonly year = new Date().getFullYear();
  protected readonly today = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  protected readonly month = new Date().toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });

  protected readonly loading = computed(() => this.overview.overview() === null);
  protected readonly caption = computed(() => PERIOD_OPTIONS.find(option => option.id === this.overview.overview()?.period)?.caption ?? '');
  protected readonly total = computed(() => summarise([...this.overview.lines()]));
  protected readonly types = computed(() => groupByType([...this.overview.lines()]).filter(group => group.value > 0));
  protected readonly accounts = computed(() => {
    const values = this.overview.valueByAccount();
    const accounts = this.envelopes.all().map(account => ({ ...account, value: values.get(account.id) ?? 0 }));
    const contributions = contributionsByAccount(accounts, this.transactions.all());
    return groupByAccount([...this.overview.lines()], accounts).map(group => ({
      ...group,
      paidIn: contributions.get(group.id)?.payments?.paidIn ?? null,
      withdrawn: contributions.get(group.id)?.payments?.withdrawn ?? 0,
      sinceOpening: contributions.get(group.id)?.gain ?? null,
    }));
  });
  protected readonly tax = computed(() => computeTaxEstimate(this.transactions.all(), this.envelopes.all(), startOfYearISO()));
  protected readonly operations = computed(() => {
    const month = new Date().toLocaleDateString('sv-SE').slice(0, 7);
    const labels = new Map(this.envelopes.all().map(account => [account.id, account.label]));
    return this.transactions.all()
      .filter(operation => operation.date.startsWith(month))
      .sort((a, b) => b.date.localeCompare(a.date))
      .map(operation => ({ ...operation, label: this.transactions.labels[operation.type].label, account: labels.get(operation.envelope) ?? '' }));
  });

  protected print(): void {
    window.print();
  }
}
