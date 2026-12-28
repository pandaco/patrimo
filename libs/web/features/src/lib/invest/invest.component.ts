import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { EnvelopeService, EtfService, PreferencesService, ToastService, TransactionService, etfValue } from '@patrimo/data-access';
import { AppIconComponent, EntryDialogComponent, EntryDialogData, InfoComponent, formatQuantity, suggestedFees } from '@patrimo/ui';
import { MoneyService } from '../shared/money.service';
import { PlannedOrder, planOrders } from './order-plan';
import { toAllocationTargets } from './targets';

const WHOLE_SHARES = ['pea', 'peapme'];
const TRADING = [...WHOLE_SHARES, 'cto', 'av', 'per'];

/** Combien, sur quel compte, et donc quoi acheter pour rejoindre la répartition voulue. */
@Component({
  selector: 'app-invest',
  standalone: true,
  imports: [FormsModule, AppIconComponent, InfoComponent],
  templateUrl: './invest.component.html',
  styleUrl: './invest.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InvestComponent {
  private readonly dialog = inject(MatDialog);
  private readonly envelopes = inject(EnvelopeService);
  private readonly etfs = inject(EtfService);
  private readonly transactions = inject(TransactionService);
  private readonly preferences = inject(PreferencesService);
  private readonly toast = inject(ToastService);
  protected readonly money = inject(MoneyService);
  protected readonly quantity = formatQuantity;

  protected readonly loading = computed(() => this.etfs.loading() || this.preferences.loading());
  private readonly targets = computed(() => this.preferences.current().allocationTargets?.etf ?? {});
  protected readonly hasTargets = computed(() => Object.keys(this.targets()).length > 0);

  // --- Montant et compte
  protected readonly amount = linkedSignal<number | null>(() => this.preferences.current().monthlyTarget || 500);
  protected readonly accounts = computed(() => this.envelopes.all().filter(account => TRADING.includes(account.glyph)));
  /** Par défaut, le compte où les fonds visés ont été achetés en dernier. */
  protected readonly accountId = linkedSignal<string>(() => {
    const isins = new Set(this.etfs.all().filter(etf => this.targets()[etf.ticker] !== undefined).map(etf => etf.isin));
    const purchases = this.transactions.all()
      .filter(operation => operation.type === 'BUY' && isins.has(operation.etf ?? ''))
      .sort((a, b) => b.date.localeCompare(a.date));
    const accounts = this.accounts();
    return accounts.find(account => account.id === purchases[0]?.envelope)?.id ?? accounts[0]?.id ?? '';
  });
  protected readonly account = computed(() => this.accounts().find(account => account.id === this.accountId()) ?? null);
  protected readonly wholeShares = computed(() => WHOLE_SHARES.includes(this.account()?.glyph ?? ''));

  // --- Ordres
  protected readonly plan = computed(() => planOrders(
    this.etfs.all()
      .filter(etf => (this.targets()[etf.ticker] ?? 0) > 0)
      .map(etf => ({
        isin: etf.isin, ticker: etf.ticker, name: etf.name, price: etf.price, value: etfValue(etf),
        target: this.targets()[etf.ticker], allowed: !this.wholeShares() || etf.pea,
      }))
      .sort((a, b) => b.target - a.target),
    this.amount() ?? 0,
    this.wholeShares(),
  ));
  protected readonly fees = computed(() => {
    const account = this.account();
    if (!account) return 0;
    return this.plan().orders.reduce((sum, order) => sum + suggestedFees(account, this.transactions.all(), order.cost), 0);
  });
  protected readonly total = computed(() => this.plan().spent + this.fees());
  /** Ce qu'il manque sur le compte pour passer ces ordres. */
  protected readonly missingCash = computed(() => {
    const missing = this.total() - (this.account()?.cash ?? 0);
    return missing > 0.01 ? missing : 0;
  });

  /** La fenêtre de saisie habituelle, déjà remplie : on y corrige le prix obtenu. */
  protected record(order: PlannedOrder): void {
    const data: EntryDialogData = { choice: 'buy', envelopeId: this.accountId(), etfIsin: order.isin, quantity: order.quantity };
    this.dialog.open(EntryDialogComponent, {
      panelClass: 'transaction-dialog-panel', maxWidth: 'min(580px, calc(100vw - 24px))', width: '100%', data,
    });
  }

  // --- Répartition voulue
  protected readonly editing = signal(false);
  protected readonly saving = signal(false);
  protected readonly draft = signal<Record<string, number>>({});
  protected readonly draftFunds = computed(() => Object.keys(this.draft()).map(ticker => ({
    ticker, name: this.etfs.all().find(etf => etf.ticker === ticker)?.name ?? ticker, share: this.draft()[ticker],
  })));
  protected readonly draftTotal = computed(() => Object.values(this.draft()).reduce((sum, share) => sum + (share || 0), 0));
  protected readonly addable = computed(() => this.etfs.all()
    .filter(etf => etf.price > 0 || etf.qty > 0 || !etf.valuation)
    .filter(etf => this.draft()[etf.ticker] === undefined)
    .sort((a, b) => a.name.localeCompare(b.name)));

  protected edit(): void {
    this.draft.set({ ...this.targets() });
    this.editing.set(true);
  }
  protected setShare(ticker: string, share: number | null): void {
    this.draft.update(draft => ({ ...draft, [ticker]: Math.max(0, share ?? 0) }));
  }
  protected add(ticker: string): void {
    if (ticker) this.setShare(ticker, Math.max(0, 100 - this.draftTotal()));
  }
  protected remove(ticker: string): void {
    this.draft.update(draft => Object.fromEntries(Object.entries(draft).filter(([key]) => key !== ticker)));
  }
  protected async save(): Promise<void> {
    if (this.saving() || Math.abs(this.draftTotal() - 100) > 0.01) return;
    this.saving.set(true);
    try {
      await this.preferences.update({
        allocationTargets: toAllocationTargets(this.draft(), this.etfs.all(), this.preferences.current().allocationTargets),
      });
      this.editing.set(false);
      this.toast.success('Répartition enregistrée.');
    } catch {
      this.toast.error('La répartition n’a pas pu être enregistrée. Réessaie.');
    } finally {
      this.saving.set(false);
    }
  }
}
