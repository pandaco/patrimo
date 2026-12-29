import { ImportTransactionsResultDto } from '@patrimo/contracts';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { MatDialog } from '@angular/material/dialog';
import { API_BASE_URL, EnvelopeService, EtfService, ExchangeRateService, ToastService, Transaction, TransactionService, TransactionType } from '@patrimo/data-access';
import { AppIconComponent, ConfirmService, EntryDialogComponent, EnvGlyphComponent, formatDate, formatQuantity } from '@patrimo/ui';
import { firstValueFrom } from 'rxjs';

type FilterType = TransactionType | 'ALL';

const FILTER_OPTIONS: { id: FilterType; label: string }[] = [
  { id: 'ALL',        label: 'Tous les types' },
  { id: 'BUY',        label: 'Achats' },
  { id: 'SELL',       label: 'Ventes' },
  { id: 'DEPOSIT',    label: 'Versements' },
  { id: 'WITHDRAWAL', label: 'Retraits' },
  { id: 'DIVIDEND',   label: 'Dividendes' },
  { id: 'INTEREST',   label: 'Intérêts' },
];

export interface TxGroup {
  month: string;
  label: string;
  transactions: Transaction[];
}

@Component({
  selector: 'app-transactions',
  standalone: true,
  imports: [AppIconComponent, EnvGlyphComponent],
  templateUrl: './transactions.component.html',
  styleUrl: './transactions.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransactionsComponent {
  protected readonly transactionService  = inject(TransactionService);
  private readonly envelopeService  = inject(EnvelopeService);
  private readonly etfService  = inject(EtfService);
  private readonly dialog  = inject(MatDialog);
  private readonly confirmation = inject(ConfirmService);
  private readonly http    = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  protected readonly filters   = FILTER_OPTIONS;
  protected readonly activeFilter = signal<FilterType>('ALL');
  protected readonly envelopeFilter = signal('');
  protected readonly etfFilter      = signal('');
  protected readonly searchQuery    = signal('');

  constructor() {
    const route = inject(ActivatedRoute);
    route.queryParams.subscribe(params => {
      if (params['env']) this.envelopeFilter.set(params['env']);
      if (params['etf']) this.etfFilter.set(params['etf']);
      if (params['type']) this.activeFilter.set(params['type'] as FilterType);
    });
  }

  protected readonly loading   = this.transactionService.loading;
  protected readonly envelopes = this.envelopeService.all;
  protected readonly etfs      = this.etfService.all;
  protected readonly labels    = this.transactionService.labels;

  protected readonly totalCount = computed(() => this.transactionService.all().length);

  // Seuls les ETFs réellement présents dans le journal sont proposés en filtre.
  protected readonly tradedEtfs = computed(() => {
    const isins = new Set(this.transactionService.all().map(t => t.etf).filter(Boolean));
    return this.etfs().filter(e => isins.has(e.isin));
  });

  protected readonly filtered = computed<Transaction[]>(() => {
    const type  = this.activeFilter();
    const envId = this.envelopeFilter();
    const isin  = this.etfFilter();
    const query = this.searchQuery().trim().toLowerCase();
    return this.transactionService.all().filter(transaction => {
      if (type !== 'ALL' && transaction.type !== type) return false;
      if (envId && transaction.envelope !== envId) return false;
      if (isin && transaction.etf !== isin) return false;
      if (query) {
        const etf = this.getEtf(transaction.etf);
        const env = this.getEnv(transaction.envelope);
        const haystack = [
          etf?.ticker, etf?.name, etf?.isin,
          env?.label, env?.code, env?.broker,
          this.labels[transaction.type].label, transaction.date,
        ].filter(Boolean).join(' ').toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
  });

  protected readonly filteredCount = computed(() => this.filtered().length);
  protected readonly hasActiveFilters = computed(() =>
    this.activeFilter() !== 'ALL' || !!this.envelopeFilter() || !!this.etfFilter() || !!this.searchQuery().trim(),
  );

  protected resetFilters(): void {
    this.activeFilter.set('ALL');
    this.envelopeFilter.set('');
    this.etfFilter.set('');
    this.searchQuery.set('');
  }

  protected readonly groups = computed<TxGroup[]>(() => {
    const filtered = this.filtered();

    const map = new Map<string, Transaction[]>();
    for (const transaction of filtered) {
      const key = transaction.date.slice(0, 7);
      let bucket = map.get(key);
      if (!bucket) { bucket = []; map.set(key, bucket); }
      bucket.push(transaction);
    }

    return Array.from(map.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([month, transactions]) => {
        const d = new Date(month + '-01');
        const label = d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
        const sorted = [...transactions].sort((a, b) => b.date.localeCompare(a.date));
        return { month, label, transactions: sorted };
      });
  });

  protected readonly displayCount = signal(30);

  protected readonly importing = signal(false);
  private readonly toasts = inject(ToastService);

  protected readonly pagedGroups = computed<TxGroup[]>(() => {
    let remaining = this.displayCount();
    const result: TxGroup[] = [];
    for (const g of this.groups()) {
      if (remaining <= 0) break;
      if (g.transactions.length <= remaining) {
        result.push(g);
        remaining -= g.transactions.length;
      } else {
        result.push({ ...g, transactions: g.transactions.slice(0, remaining) });
        remaining = 0;
      }
    }
    return result;
  });

  protected readonly hasMore = computed(() =>
    this.groups().reduce((a, g) => a + g.transactions.length, 0) > this.displayCount(),
  );

  protected loadMore(): void { this.displayCount.update(c => c + 30); }

  /** Solde de chaque compte d'après ses seules opérations. */
  private readonly cashDetails = computed(() => {
    const balances = new Map<string, number>();
    for (const { envelope, type, amount } of this.transactionService.all()) {
      const sign = type === 'WITHDRAWAL' || type === 'BUY' ? -1 : 1;
      balances.set(envelope, (balances.get(envelope) ?? 0) + sign * amount);
    }
    return [...balances].map(([envId, cashBalance]) => ({ envId, cashBalance }));
  });

  /** Comptes dont les achats dépassent les versements saisis (au centime près). */
  protected readonly unfunded = computed(() => this.cashDetails()
    .filter(row => row.cashBalance < -0.005)
    .map(row => ({ id: row.envId, label: this.getEnv(row.envId)?.label ?? '', missing: -row.cashBalance })));

  protected readonly importReport = signal<ImportTransactionsResultDto | null>(null);

  private readonly exchangeRateService = inject(ExchangeRateService);
  // Exchange-aware: converts EUR-base amounts into the display currency.
  protected readonly formatEuro = (n: number, d = 2): string => this.exchangeRateService.format(n, d);
  protected readonly formatDate = formatDate;

  protected getEnv(id: string) {
    return this.envelopes().find(e => e.id === id);
  }

  protected getEtf(isin: string | null) {
    return isin ? this.etfs().find(e => e.isin === isin) : null;
  }

  /** Seuls ces encaissements sont un gain : un versement ou une vente ne l'est pas. */
  protected isIncome(type: TransactionType): boolean {
    return type === 'DIVIDEND' || type === 'INTEREST';
  }

  /** « 3 parts à 254,29 €, frais 1,00 € » : ce que le montant seul ne dit pas. */
  protected detail(transaction: Transaction): string {
    const parts: string[] = [];
    if (transaction.etf && transaction.qty > 0 && transaction.price) {
      parts.push(`${formatQuantity(transaction.qty)} à ${this.formatEuro(transaction.price)}`);
    }
    if (transaction.fees > 0) parts.push(`frais ${this.formatEuro(transaction.fees)}`);
    if (transaction.taxes > 0) parts.push(`impôt ${this.formatEuro(transaction.taxes)}`);
    return parts.join(', ');
  }

  protected openEditTx(transaction: Transaction): void {
    this.dialog.open(EntryDialogComponent, {
      data: { transaction },
      panelClass: 'transaction-dialog-panel',
      maxWidth: 'min(580px, calc(100vw - 24px))',
      width: '100%',
    });
  }

  protected async deleteTx(transaction: Transaction): Promise<void> {
    const env  = this.getEnv(transaction.envelope);
    const typeLabel  = this.labels[transaction.type].label;
    const fund = this.getEtf(transaction.etf)?.name;
    const text = [fund ? `${typeLabel} de ${fund}` : typeLabel, this.formatEuro(transaction.amount), env?.label, formatDate(transaction.date)]
      .filter(Boolean).join(', ') + (transaction.transferId ? '. L’autre côté du virement est supprimé aussi.' : '.');
    if (!await this.confirmation.ask({ title: 'Supprimer cette opération ?', text, action: 'Supprimer' })) return;
    try {
      await this.transactionService.remove(transaction.id);
      this.toasts.success('Opération supprimée.');
    } catch {
      this.toasts.error('L’opération n’a pas pu être supprimée. Réessayer.');
    }
  }

  protected async exportCsv(): Promise<void> {
    const blob = await firstValueFrom(
      this.http.get(`${this.baseUrl}/transactions/export`, { responseType: 'blob' }),
    );
    const url = URL.createObjectURL(blob);
    const a   = document.createElement('a');
    a.href = url; a.download = 'transactions.csv'; a.click();
    URL.revokeObjectURL(url);
  }

  protected downloadTemplate(): void {
    // Mêmes colonnes que celles attendues par l'import ; « ; » s'ouvre directement dans Excel.
    const envelope = this.envelopeService.all()[0]?.code ?? 'PEA';
    const csvContent = [
      'Date;Type;Enveloppe;ISIN ou ticker;Quantité;Prix;Frais;Taxes;Montant',
      `15/01/2024;Versement;${envelope};;;;0;0;1000`,
      `16/01/2024;Achat;${envelope};IE00B5BMR087;2;450,50;0,99;0;901,99`,
    ].join('\n') + '\n';

    const blob = new Blob(['\uFEFF', csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'patrimo_transactions_modele.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  protected async importFile(event: Event): Promise<void> {
    const el   = event.target as HTMLInputElement;
    const file = el.files?.[0];
    if (!file || this.importing()) return;

    this.importing.set(true);
    this.importReport.set(null);
    try {
      const report = await this.transactionService.importCsv(file);
      const { count, skipped } = report;
      if (skipped > 0) this.importReport.set(report);
      const skipNote = skipped > 0 ? ` (${skipped} ligne${skipped > 1 ? 's' : ''} ignorée${skipped > 1 ? 's' : ''})` : '';
      this.toasts.success(`${count} opération${count > 1 ? 's' : ''} importée${count > 1 ? 's' : ''}${skipNote}.`);
    } catch (err) {
      console.error('Import failed', err);
      this.toasts.error('Erreur lors de l\'import CSV. Format à vérifier.');
    } finally {
      this.importing.set(false);
      el.value = '';
    }
  }
}
