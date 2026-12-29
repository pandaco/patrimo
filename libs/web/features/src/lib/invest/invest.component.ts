import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { EURO_FUND } from '@patrimo/contracts';
import { EnvelopeService, EtfService, PreferencesService, ToastService, TransactionService, WealthOverviewService, contributionsByAccount } from '@patrimo/data-access';
import { EntryDialogComponent, EntryDialogData, EntryResult, InfoComponent, formatPercentRaw, formatQuantity, suggestedFees } from '@patrimo/ui';
import { RegularOperationsService } from '../regular/regular-operations.service';
import { MoneyService } from '../shared/money.service';
import { INVESTING_ACCOUNTS, MonthPlanService } from '../shared/month-plan.service';
import { PostponedService } from '../shared/postponed.service';
import { isLifeInsurance, isPea } from '../tax/withdrawal';
import { Approach, Proposal, ProposedAccount, proposeAccounts } from './account-plan';
import { AgainstSplit, purchasesAgainstSplit } from './against-split';
import { PlannedOrder, planOrders } from './order-plan';
import { SplitWizardComponent, WizardAccount, WizardAnswer } from './split-wizard.component';
import { savedAccountTargets, toAllocationTargets } from './targets';

const APPROACH_KEY = 'patrimo.investApproach';
/** Proposé quand aucun montant mensuel n'est fixé dans les réglages. */
const EXAMPLE_AMOUNT = 500;
/** « Garder ainsi » : l'écart se redit un trimestre plus tard, s'il est toujours là. */
const KEPT_DAYS = 90;
const APPROACHES: Record<Approach, string> = { 'catch-up': 'Rattraper l’écart', split: 'Partager ce versement' };

interface InvestAccount extends WizardAccount {
  broker: string;
  /** Espèces déjà là, prêtes à être investies. Une assurance vie n'en a pas. */
  cash: number;
}

function storedApproach(): Approach {
  try {
    return localStorage.getItem(APPROACH_KEY) === 'split' ? 'split' : 'catch-up';
  } catch {
    return 'catch-up';
  }
}

/** Quelques questions pour fixer la répartition, puis des propositions : combien sur chaque compte, et quoi acheter. */
@Component({
  selector: 'app-invest',
  standalone: true,
  imports: [FormsModule, InfoComponent, SplitWizardComponent],
  templateUrl: './invest.component.html',
  styleUrl: './invest.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InvestComponent {
  private readonly dialog = inject(MatDialog);
  private readonly envelopes = inject(EnvelopeService);
  private readonly etfs = inject(EtfService);
  private readonly transactions = inject(TransactionService);
  private readonly overview = inject(WealthOverviewService);
  private readonly preferences = inject(PreferencesService);
  private readonly toast = inject(ToastService);
  private readonly regular = inject(RegularOperationsService);
  private readonly postponed = inject(PostponedService);
  protected readonly month = inject(MonthPlanService);
  protected readonly money = inject(MoneyService);
  protected readonly quantity = formatQuantity;
  protected readonly approaches = APPROACHES;

  protected readonly loading = computed(() =>
    this.preferences.loading() || (this.etfs.loading() && this.etfs.all().length === 0) || (this.envelopes.loading() && this.envelopes.all().length === 0)
    || (this.transactions.loading() && this.transactions.all().length === 0) || (this.overview.overview() === null && !this.overview.error()));

  // --- Les comptes et ce qu'ils contiennent
  protected readonly accounts = computed<InvestAccount[]>(() => {
    const values = this.overview.valueByAccount();
    return this.envelopes.all()
      .filter(account => INVESTING_ACCOUNTS.includes(account.glyph))
      .map(account => {
        const euroFund = isLifeInsurance(account.glyph);
        const holdings: Record<string, number> = {};
        for (const line of this.overview.lines()) {
          const key = line.isin ?? (euroFund ? EURO_FUND : null);
          if (line.envelopeId === account.id && key && line.value > 0) holdings[key] = (holdings[key] ?? 0) + line.value;
        }
        const { id, label, glyph, code, broker } = account;
        return { id, label, glyph, code, broker, holdings, value: values.get(id) ?? 0, cash: euroFund ? 0 : account.cash };
      })
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
  });

  // --- La répartition
  protected readonly firstTime = computed(() => !this.preferences.current().allocationTargets?.accounts);
  protected readonly targets = computed(() => {
    const accounts = this.accounts();
    const targets = this.preferences.current().allocationTargets;
    // Une répartition d'avant, par fonds seulement, est celle du compte où ces fonds s'achètent.
    const isins = new Set(this.etfs.all().filter(etf => targets?.etf[etf.ticker] !== undefined).map(etf => etf.isin));
    const purchase = this.transactions.all()
      .filter(operation => operation.type === 'BUY' && isins.has(operation.etf ?? ''))
      .sort((a, b) => b.date.localeCompare(a.date))[0]?.envelope;
    const ids = accounts.map(account => account.id);
    return savedAccountTargets(targets, ids, this.etfs.all(), ids.find(id => id === purchase) ?? ids[0] ?? null);
  });
  protected readonly funds = this.etfs.all;
  protected readonly editing = signal(false);
  protected readonly saving = signal(false);
  protected readonly asking = computed(() => this.editing() || this.targets().length === 0);

  protected async save(answer: WizardAnswer): Promise<void> {
    if (this.saving()) return;
    this.saving.set(true);
    try {
      await this.preferences.update({ allocationTargets: toAllocationTargets(answer.accounts, this.etfs.all()) });
      this.setAmount(answer.amount);
      this.editing.set(false);
      this.toast.success('Répartition enregistrée.');
    } catch {
      this.toast.error('La répartition n’a pas pu être enregistrée. Réessayer.');
    } finally {
      this.saving.set(false);
    }
  }

  /** Un achat mensuel qui éloigne de la répartition : signalé, l'utilisateur décide. */
  protected readonly againstSplit = computed(() => purchasesAgainstSplit(
    this.regular.all().filter(series => series.type === 'BUY'), this.accounts(), this.targets(),
  ).filter(item => !this.postponed.isPostponed(this.noticeId(item))));

  private noticeId({ key }: AgainstSplit): string {
    return `against-split|${key}`;
  }
  protected keep(item: AgainstSplit): void {
    this.postponed.postpone(this.noticeId(item), KEPT_DAYS);
  }
  protected fundName(isin: string): string {
    return this.etfs.all().find(etf => etf.isin === isin)?.name ?? isin;
  }

  // --- Les propositions
  /** Le montant du mois, moins ce qui est déjà placé. Noter une opération ne le change pas en cours de route. */
  protected readonly amount = linkedSignal<number, number | null>({
    source: () => (this.month.target() > 0 ? Math.round(this.month.left()) : EXAMPLE_AMOUNT),
    computation: (left, previous) => (previous && untracked(() => this.recording() || this.done().size > 0) ? previous.value : left || null),
  });
  private readonly approach = signal<Approach>(storedApproach());
  /** Opérations déjà notées depuis cette proposition. */
  protected readonly done = signal<ReadonlySet<string>>(new Set());
  private readonly recording = signal(false);
  /** Une fois une opération notée, la proposition ne bouge plus : sinon elle redemanderait le même montant. */
  private readonly basis = linkedSignal<InvestAccount[], InvestAccount[]>({
    source: this.accounts,
    computation: (accounts, previous) => (previous && (this.recording() || this.done().size > 0) ? previous.value : accounts),
  });

  protected readonly proposals = computed(() => {
    const accounts = new Map(this.basis().map(account => [account.id, account]));
    return proposeAccounts(this.targets().map(target => ({
      id: target.accountId, target: target.share, value: accounts.get(target.accountId)?.value ?? 0,
    })), this.amount() ?? 0);
  });
  protected readonly proposal = computed<Proposal | null>(() => {
    const proposals = this.proposals();
    return proposals.find(item => item.approach === this.approach()) ?? proposals[0] ?? null;
  });
  protected readonly steps = computed(() => (this.proposal()?.accounts ?? []).filter(item => item.amount > 0).flatMap(item => this.stepsOf(item)));
  protected readonly waiting = computed(() => (this.proposal()?.accounts ?? []).filter(item => item.amount <= 0));
  protected readonly finished = computed(() => {
    const keys = this.steps().flatMap(step => [
      ...(step.deposit > 0 ? [step.depositKey] : []), ...step.orders.filter(order => order.quantity > 0).map(order => order.key),
    ]);
    return keys.length > 0 && keys.every(key => this.done().has(key));
  });

  private stepsOf(item: ProposedAccount) {
    const account = this.basis().find(other => other.id === item.id);
    const target = this.targets().find(other => other.accountId === item.id);
    if (!account || !target) return [];
    const wholeShares = isPea(account.glyph);
    const plan = planOrders(Object.entries(target.funds).map(([isin, share]) => {
      const etf = this.etfs.all().find(other => other.isin === isin);
      const euroFund = isin === EURO_FUND;
      return {
        isin, ticker: etf?.ticker ?? '', name: euroFund ? 'Fonds euros' : etf?.name ?? isin,
        price: euroFund ? 1 : etf?.price ?? 0, value: account.holdings[isin] ?? 0, target: share, allowed: !wholeShares || !!etf?.pea,
      };
    }).sort((a, b) => b.target - a.target), item.amount, wholeShares);
    const purchases = plan.orders.filter(order => order.isin !== EURO_FUND);
    const spent = purchases.reduce((sum, order) => sum + order.cost, 0);
    const fees = purchases.reduce((sum, order) => sum + suggestedFees(account, this.transactions.all(), order.cost), 0);
    const deposit = Math.round(Math.max(0, Math.max(item.amount, plan.spent + fees) - account.cash) * 100) / 100;
    const ceiling = contributionsByAccount(this.envelopes.all(), this.transactions.all()).get(account.id)?.ceiling;
    return [{
      ...item,
      account,
      deposit,
      depositKey: `${account.id}:deposit`,
      euroFund: plan.orders.find(order => order.isin === EURO_FUND)?.cost ?? 0,
      orders: purchases.map(order => ({ ...order, key: `${account.id}:${order.isin}` })),
      spent,
      fees,
      left: wholeShares ? Math.max(0, item.amount - spent - fees) : 0,
      /** Place restante sous le plafond, quand le versement proposé la dépasse. */
      room: ceiling && deposit > ceiling.remaining && this.done().size === 0 ? ceiling.remaining : null,
    }];
  }

  protected labelOf(id: string): string {
    return this.accounts().find(account => account.id === id)?.label ?? '';
  }
  /** Une décimale au besoin : sinon « 65 % aujourd'hui, 65 % ensuite » cache le chemin fait. */
  protected readonly rate = (value: number): string => formatPercentRaw(value, Number.isInteger(Math.round(value * 10) / 10) ? 0 : 1);

  protected setAmount(amount: number | null): void {
    this.amount.set(amount);
    this.done.set(new Set());
  }
  protected choose(approach: Approach): void {
    this.approach.set(approach);
    this.done.set(new Set());
    try {
      localStorage.setItem(APPROACH_KEY, approach);
    } catch {
      // Le choix reste valable pour la session.
    }
  }

  // --- Noter ce qui a été fait, dans la fenêtre de saisie habituelle, déjà remplie
  protected recordDeposit(key: string, envelopeId: string, amount: number): void {
    this.record(key, { choice: 'cash', envelopeId, amount });
  }
  protected recordOrder(key: string, envelopeId: string, order: PlannedOrder): void {
    this.record(key, { choice: 'buy', envelopeId, etfIsin: order.isin, quantity: order.quantity });
  }
  private record(key: string, data: EntryDialogData): void {
    this.recording.set(true);
    const [accountId] = key.split(':');
    this.dialog.open<EntryDialogComponent, EntryDialogData, EntryResult>(EntryDialogComponent, {
      panelClass: 'transaction-dialog-panel', maxWidth: 'min(580px, calc(100vw - 24px))', width: '100%', data,
    }).afterClosed().subscribe(result => {
      // Le versement noté avec l'achat n'est plus à faire à part.
      const keys = result === 'saved-with-deposit' ? [key, `${accountId}:deposit`] : result ? [key] : [];
      this.done.update(done => new Set([...done, ...keys]));
      this.recording.set(false);
    });
  }
}
