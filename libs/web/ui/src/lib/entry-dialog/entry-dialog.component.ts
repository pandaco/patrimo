import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, resource, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { EtfDto, UpdateTransactionDto } from '@patrimo/contracts';
import {
  Envelope, EnvelopeService, EtfService, ToastService, Transaction, TransactionService, TransactionType, WealthOverviewService, contributionsByAccount,
} from '@patrimo/data-access';
import { EnvelopeDialogComponent } from '../envelope-dialog/envelope-dialog.component';
import { EtfDialogComponent } from '../etf-dialog/etf-dialog.component';
import { formatEuro, formatQuantity } from '../format';
import { AppIconComponent } from '../icons/app-icon.component';
import { heldQuantity, latest, missingCash, planValue, shiftedBalances, suggestedFees, valueTargets } from './entry';
import { OperationWriterService, balanceDto, tradeDto } from './operation-writer.service';

export type EntryChoice = 'buy' | 'sell' | 'cash' | 'income' | 'value';
/** `saved-with-deposit` : l'achat, et le versement qui le paie. */
export type EntryResult = 'saved' | 'saved-with-deposit';

export interface EntryDialogData {
  choice?: EntryChoice;
  envelopeId?: string;
  etfIsin?: string;
  quantity?: number;
  /** Date proposée, à la place d'aujourd'hui. */
  date?: string;
  /** Montant d'un versement. */
  amount?: number;
  /** Opération à modifier. */
  transaction?: Transaction;
}

const CHOICES: { id: EntryChoice; label: string; types: TransactionType[] }[] = [
  { id: 'buy',    label: 'Achat', types: ['BUY'] },
  { id: 'sell',   label: 'Vente', types: ['SELL'] },
  { id: 'income', label: 'Intérêts ou dividende', types: ['INTEREST', 'DIVIDEND'] },
  { id: 'cash',   label: 'Versement ou retrait', types: ['DEPOSIT', 'WITHDRAWAL'] },
  { id: 'value',  label: 'Mettre à jour une valeur', types: [] },
];

const DIALOG = { panelClass: 'transaction-dialog-panel', maxWidth: 'min(580px, calc(100vw - 24px))', width: '100%' };

/** Jour local : `toISOString` donnerait la veille entre minuit et deux heures. */
const localToday = () => new Date().toLocaleDateString('sv-SE');

/** Toute la saisie : ce qui s'est passé, puis un écran court déjà rempli. Sert aussi à modifier. */
@Component({
  selector: 'app-entry-dialog',
  standalone: true,
  imports: [FormsModule, AppIconComponent],
  templateUrl: './entry-dialog.component.html',
  styleUrl: './entry-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EntryDialogComponent {
  private readonly dialogRef = inject<MatDialogRef<EntryDialogComponent, EntryResult>>(MatDialogRef);
  private readonly data = inject<EntryDialogData | null>(MAT_DIALOG_DATA, { optional: true });
  private readonly dialog = inject(MatDialog);
  private readonly envelopes = inject(EnvelopeService);
  private readonly etfs = inject(EtfService);
  private readonly transactions = inject(TransactionService);
  private readonly overview = inject(WealthOverviewService);
  private readonly writer = inject(OperationWriterService);
  private readonly toast = inject(ToastService);

  /** L'opération modifiée ; absente pour une nouvelle. */
  private readonly source = this.data?.transaction;
  protected readonly editing = this.source !== undefined;

  /** Une valeur saisie à la main n'est pas une opération : on ne peut pas en transformer une en l'autre. */
  protected readonly choices = CHOICES.filter(choice => !this.editing || choice.id !== 'value');
  protected readonly today = localToday();
  protected readonly choice = signal<EntryChoice>(
    CHOICES.find(({ types }) => this.source && types.includes(this.source.type))?.id ?? this.data?.choice ?? 'buy');
  protected readonly isTrade = computed(() => this.choice() === 'buy' || this.choice() === 'sell');

  protected readonly date = signal(this.source?.date ?? this.data?.date ?? this.today);
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);

  /** Les opérations sans celle qu'on modifie : elle ne compte pas deux fois. */
  private readonly operations = computed(() => this.transactions.all().filter(operation => operation.id !== this.source?.id));

  // ─── Compte ───────────────────────────────────────────────────────────────

  protected readonly accounts = this.envelopes.all;
  private readonly chosenAccountId = signal(this.data?.envelopeId ?? this.source?.envelope ?? null);
  /** Par défaut : le compte de la dernière opération du même genre. */
  protected readonly accountId = computed<string>(() => {
    const accounts = this.accounts();
    const types = this.isTrade() ? ['BUY', 'SELL'] : CHOICES.find(choice => choice.id === this.choice())?.types ?? [];
    const last = () => latest(this.operations(), operation => types.includes(operation.type))?.envelope;
    const find = (id: string | null | undefined) => accounts.find(account => account.id === id)?.id;
    return find(this.chosenAccountId()) ?? find(last()) ?? accounts[0]?.id ?? '';
  });
  protected readonly account = computed<Envelope | null>(
    () => this.accounts().find(account => account.id === this.accountId()) ?? null);

  /** L'autre bout du versement ou du retrait ; vide : la banque. */
  private readonly chosenOtherId = signal('');
  protected readonly others = computed(() => this.accounts().filter(account => account.id !== this.accountId()));
  protected readonly other = computed(() => this.others().find(account => account.id === this.chosenOtherId()) ?? null);

  // ─── Achat, vente ─────────────────────────────────────────────────────────

  private readonly held = computed(() =>
    new Map(this.etfs.all().map(etf => [etf.isin, heldQuantity(this.operations(), this.accountId(), etf.isin)])));
  /** Ce que le compte détient déjà vient en tête ; hors achat, il n'y a que ça. */
  protected readonly supports = computed(() => {
    const held = this.held();
    const all = [...this.etfs.all()].sort((a, b) => a.name.localeCompare(b.name));
    const owned = all.filter(etf => (held.get(etf.isin) ?? 0) > 0 || etf.isin === this.source?.etf);
    return this.choice() === 'buy' ? [...owned, ...all.filter(etf => !owned.includes(etf))] : owned;
  });
  private readonly chosenIsin = signal(this.data?.etfIsin ?? this.source?.etf ?? null);
  protected readonly isin = computed<string>(() => {
    const supports = this.supports();
    const last = () => latest(this.operations(), operation =>
      operation.envelope === this.accountId() && (operation.type === 'BUY' || operation.type === 'SELL'))?.etf;
    const find = (isin: string | null | undefined) => supports.find(etf => etf.isin === isin)?.isin;
    return find(this.chosenIsin()) ?? find(last()) ?? supports[0]?.isin ?? '';
  });
  protected readonly support = computed(() => this.supports().find(etf => etf.isin === this.isin()) ?? null);
  protected readonly available = computed(() => this.held().get(this.isin()) ?? 0);
  protected readonly notEligible = computed(() =>
    this.choice() === 'buy' && this.account()?.glyph === 'pea' && this.support()?.pea === false);

  protected readonly quantity = signal<number | null>(this.data?.quantity ?? (this.source?.price ? this.source.qty : null));

  /** Tapé par l'utilisateur, ou celui de l'opération modifiée. Changer de fonds l'oublie. */
  protected readonly typedPrice = linkedSignal<string, number | null | undefined>({
    source: this.isin,
    computation: isin => (this.source?.etf === isin ? this.source.price ?? undefined : undefined),
  });
  /** Le cours d'aujourd'hui est déjà là pour un fonds détenu ; les autres se demandent. */
  protected readonly dayPrice = resource({
    params: () => {
      const [isin, date] = [this.isin(), this.date()];
      const known = date === this.today && (this.support()?.price ?? 0) > 0;
      return this.isTrade() && isin && date && date <= this.today && !known && this.typedPrice() === undefined ? { isin, date } : undefined;
    },
    loader: ({ params }) => this.etfs.priceOn(params.isin, params.date),
  });
  protected readonly price = computed<number | null>(() => {
    const typed = this.typedPrice();
    if (typed !== undefined) return typed;
    const live = this.support()?.price ?? 0;
    const price = this.date() === this.today && live > 0 ? live : this.dayPrice.value() ?? 0;
    return price > 0 ? Number(price.toFixed(4)) : null;
  });
  protected readonly priceHelp = computed(() => {
    if (this.typedPrice() !== undefined || !this.support()) return null;
    if (this.dayPrice.isLoading()) return 'Recherche du cours…';
    if (this.price() === null) return 'Cours inconnu ce jour-là : prix payé à saisir.';
    return this.date() === this.today ? null : 'Cours de clôture de ce jour-là, à corriger au besoin.';
  });

  private readonly gross = computed(() => (this.quantity() ?? 0) * (this.price() ?? 0));
  private readonly suggestedFees = computed(() => {
    const account = this.account();
    return account ? suggestedFees(account, this.operations(), this.gross()) : 0;
  });
  private readonly typedFees = signal<number | null | undefined>(this.source?.fees);
  /** Proposés tant que l'utilisateur n'a rien tapé ; changer la quantité ne les écrase plus ensuite. */
  protected readonly fees = computed(() => {
    const typed = this.typedFees();
    return typed === undefined ? this.suggestedFees() : typed;
  });
  protected readonly taxes = signal<number | null>(this.source?.taxes ?? 0);
  protected readonly showTaxes = signal((this.source?.taxes ?? 0) > 0);
  protected readonly total = computed(() => {
    const costs = (this.fees() ?? 0) + (this.taxes() ?? 0);
    return this.choice() === 'buy' ? this.gross() + costs : Math.max(0, this.gross() - costs);
  });

  /** Les espèces du compte ne paient pas tout l'achat. */
  protected readonly missing = computed(() => {
    const account = this.account();
    return this.choice() === 'buy' && !this.editing && account ? missingCash(account, this.operations(), [{ date: this.date() || this.today, amount: this.total() }]) : null;
  });
  private readonly chosenFunding = signal<boolean | null>(null);
  /** Coché d'avance, sauf pour qui ne note pas ses versements. */
  protected readonly funding = computed(() => this.chosenFunding() ?? this.missing()?.tracked ?? false);

  protected readonly lastPurchase = computed(() => {
    if (this.editing) return null;
    const operation = latest(this.transactions.all(), item => item.type === 'BUY' && item.etf !== null);
    const etf = this.etfs.all().find(item => item.isin === operation?.etf);
    const account = this.accounts().find(item => item.id === operation?.envelope);
    if (!operation || !etf || !account) return null;
    return { operation, label: `${formatQuantity(operation.qty)} part${operation.qty >= 2 ? 's' : ''} de ${etf.name}, ${account.label}` };
  });

  // ─── Versement, retrait, argent reçu ──────────────────────────────────────

  protected readonly direction = signal<'DEPOSIT' | 'WITHDRAWAL'>(this.source?.type === 'WITHDRAWAL' ? 'WITHDRAWAL' : 'DEPOSIT');
  protected readonly income = signal<'INTEREST' | 'DIVIDEND'>(this.source?.type === 'DIVIDEND' ? 'DIVIDEND' : 'INTEREST');
  protected readonly amount = signal<number | null>(this.data?.amount ?? this.source?.amount ?? null);
  /** Ouverte pour une opération précise : il n'y en a pas d'autre à enchaîner. */
  protected readonly prefilled = this.editing || this.data?.quantity !== undefined || this.data?.amount !== undefined;
  protected readonly newBalance = computed(() => {
    const account = this.account();
    if (!account || this.editing) return null;
    const [amount, operations, date] = [this.amount() ?? 0, this.operations(), this.date()];
    const received = this.choice() === 'income';
    if (received && this.income() === 'DIVIDEND') return null;
    const change = received || this.direction() === 'DEPOSIT' ? amount : -amount;
    return shiftedBalances(account, operations, change, date, received ? 'income' : 'payment').declaredValue ?? null;
  });
  /** Le solde saisi à la main ne suit pas une correction : on ne sait pas s'il en tenait déjà compte. */
  protected readonly handEntered = computed(() => {
    const account = this.account();
    return this.editing && !this.isTrade() && (account?.declaredValue != null || account?.declaredContributions != null);
  });
  /** Ce qu'on peut encore verser ; un dépassement est signalé, jamais bloqué : c'est peut-être une vieille opération. */
  protected readonly ceiling = computed(() => {
    if (this.choice() !== 'cash' || this.direction() !== 'DEPOSIT') return null;
    return contributionsByAccount(this.accounts(), this.operations()).get(this.accountId())?.ceiling ?? null;
  });

  // ─── Valeur saisie à la main ──────────────────────────────────────────────

  protected readonly targets = computed(() =>
    valueTargets(this.overview.overview()?.lines ?? [], this.accounts(), this.etfs.all(), this.transactions.all()));
  protected readonly targetId = linkedSignal<string>(() => {
    const targets = this.targets();
    const own = targets.filter(target => target.accountId === this.data?.envelopeId);
    return (own.find(target => target.kind === 'unit') ?? own[0] ?? targets[0])?.id ?? '';
  });
  protected readonly target = computed(() => this.targets().find(target => target.id === this.targetId()) ?? null);
  protected readonly newValue = signal<number | null>(null);
  protected readonly plan = computed(() => {
    const target = this.target();
    const value = this.newValue();
    return target && value !== null ? planValue(target, value) : null;
  });

  // ─── Actions ──────────────────────────────────────────────────────────────

  protected readonly euro = (amount: number): string => formatEuro(amount, 2);
  protected readonly quantityText = formatQuantity;

  protected setAccount(id: string): void {
    this.chosenAccountId.set(id);
  }
  protected setOther(id: string): void {
    this.chosenOtherId.set(id);
  }
  protected setSupport(isin: string): void {
    this.chosenIsin.set(isin);
  }
  protected setFees(fees: number | null): void {
    this.typedFees.set(fees);
  }
  protected setFunding(wanted: boolean): void {
    this.chosenFunding.set(wanted);
  }

  protected select(choice: EntryChoice): void {
    if (choice === this.choice()) return;
    this.choice.set(choice);
    this.typedFees.set(undefined);
    this.error.set(null);
  }

  protected repeatLastPurchase(): void {
    const last = this.lastPurchase();
    if (!last) return;
    this.select('buy');
    this.chosenAccountId.set(last.operation.envelope);
    this.chosenIsin.set(last.operation.etf);
    this.quantity.set(last.operation.qty);
    this.date.set(this.today);
  }

  protected addSupport(): void {
    // Acheté dans un PEA, il y est forcément éligible.
    const data = { pea: this.account()?.glyph === 'pea' || this.account()?.glyph === 'peapme' };
    this.dialog.open(EtfDialogComponent, { ...DIALOG, data }).afterClosed().subscribe((created: EtfDto | undefined) => {
      if (created) this.chosenIsin.set(created.isin);
    });
  }

  protected addAccount(): void {
    this.dialog.open(EnvelopeDialogComponent, DIALOG);
  }

  protected close(): void {
    this.dialogRef.close();
  }

  protected async save(another = false): Promise<void> {
    if (this.submitting()) return;
    const problem = this.problem();
    this.error.set(problem);
    if (problem) return;

    this.submitting.set(true);
    try {
      const { message, result } = await this.write();
      this.toast.success(message);
      if (!another) {
        this.dialogRef.close(result);
        return;
      }
      // La suivante part du même compte et du même fonds.
      this.chosenAccountId.set(this.accountId());
      if (this.isTrade()) this.chosenIsin.set(this.isin());
      this.quantity.set(null);
      this.typedPrice.set(undefined);
      this.typedFees.set(undefined);
      this.taxes.set(0);
      this.chosenFunding.set(null);
      this.amount.set(null);
      this.newValue.set(null);
    } catch (error) {
      const message = error instanceof HttpErrorResponse ? error.error?.message : null;
      this.error.set(typeof message === 'string' ? message : 'L’enregistrement a échoué. Réessayer.');
    } finally {
      this.submitting.set(false);
    }
  }

  private problem(): string | null {
    if (!this.date() || this.date() > this.today) return 'Choisir une date passée ou celle d’aujourd’hui.';
    if (this.choice() === 'value') {
      const target = this.target();
      if (!target) return 'Aucune valeur à mettre à jour.';
      if (this.newValue() === null) return 'Indiquer la nouvelle valeur.';
      if (!this.plan()) {
        return target.kind === 'unit' ? 'La valeur doit être positive.' : 'La valeur baisse : saisir plutôt un retrait.';
      }
      return null;
    }
    if (!this.account()) return 'Choisir un compte.';
    if (this.choice() === 'income' && this.income() === 'DIVIDEND' && !this.support()) return 'Ce compte ne contient aucun fonds.';
    if (!this.isTrade()) return (this.amount() ?? 0) > 0 ? null : 'Indiquer le montant.';
    if (!this.support()) return this.choice() === 'sell' ? 'Ce compte ne contient rien à vendre.' : 'Choisir un fonds.';
    if (!((this.quantity() ?? 0) > 0)) return 'Indiquer la quantité.';
    if (!((this.price() ?? 0) > 0)) return 'Indiquer le prix.';
    if ((this.fees() ?? 0) < 0 || (this.taxes() ?? 0) < 0) return 'Les frais et les taxes ne peuvent pas être négatifs.';
    if (this.choice() === 'sell' && (this.quantity() ?? 0) > this.available() + 1e-8) {
      return `Quantité détenue : ${formatQuantity(this.available())}, pas plus.`;
    }
    return null;
  }

  /** Enregistre, et dit ce qui a été fait. */
  private async write(): Promise<{ message: string; result: EntryResult }> {
    if (this.choice() === 'value') return { message: await this.writeValue(), result: 'saved' };
    const account = this.account() as Envelope;
    if (this.source) {
      await this.transactions.update(this.source.id, this.correction(account));
      return { message: 'Opération modifiée.', result: 'saved' };
    }

    const date = this.date();
    const amount = this.amount() ?? 0;
    if (this.choice() === 'cash') {
      const direction = this.direction();
      const other = this.other();
      await this.writer.pay({ account, other, direction, amount, date });
      return { message: other ? 'Virement enregistré.' : direction === 'DEPOSIT' ? 'Versement enregistré.' : 'Retrait enregistré.', result: 'saved' };
    }
    if (this.choice() === 'income') {
      const type = this.income();
      await this.writer.receive({ account, type, isin: type === 'DIVIDEND' ? this.isin() : null, amount, date });
      return { message: type === 'DIVIDEND' ? 'Dividende enregistré.' : 'Intérêts enregistrés.', result: 'saved' };
    }

    const trade = this.trade(account);
    const missing = this.missing();
    const funded = missing !== null && this.funding();
    if (funded) {
      await this.writer.pay({ account, other: this.other(), direction: 'DEPOSIT', amount: missing.amount, date });
      // Si l'achat échoue ensuite, réessayer ne verse pas une deuxième fois.
      this.chosenFunding.set(false);
    }
    await this.writer.trade(trade);
    if (funded) return { message: 'Versement et achat enregistrés.', result: 'saved-with-deposit' };
    return { message: trade.type === 'BUY' ? 'Achat enregistré.' : 'Vente enregistrée.', result: 'saved' };
  }

  private trade(account: Envelope) {
    const [quantity, price] = [this.quantity() ?? 0, this.price() ?? 0];
    // Une correction de date ou de frais ne change pas le montant au centime.
    const untouched = this.source?.qty === quantity && this.source.price === price;
    return {
      accountId: account.id, isin: this.isin(), type: this.choice() === 'buy' ? 'BUY' as const : 'SELL' as const,
      date: this.date(), quantity, price, fees: this.fees() ?? 0, taxes: this.taxes() ?? 0,
      ...(untouched && this.source ? { amount: this.source.amount } : {}),
    };
  }

  private correction(account: Envelope): UpdateTransactionDto {
    if (this.isTrade()) return tradeDto(this.trade(account));
    const type = this.choice() === 'cash' ? this.direction() : this.income();
    return {
      ...balanceDto(account.id, type, this.amount() ?? 0, this.date(), type === 'DIVIDEND' ? this.isin() : null),
      // Ces montants ne se voient pas ici : ils restent tels quels.
      fees: this.source?.fees ?? 0, taxes: this.source?.taxes ?? 0,
    };
  }

  private async writeValue(): Promise<string> {
    const target = this.target();
    const plan = this.plan();
    if (!target || !plan) throw new Error('Valeur incomplète');
    if (target.isin && plan.unitPrice !== null) {
      await this.etfs.update(target.isin, { manualPrice: plan.unitPrice, manualPriceDate: this.date() });
    }
    // La valeur d'abord : si les intérêts échouent, réessayer ne les compte pas deux fois.
    if (plan.declaredValue !== null) await this.envelopes.update(target.accountId, { declaredValue: plan.declaredValue });
    if (plan.interest > 0) await this.transactions.create(balanceDto(target.accountId, 'INTEREST', plan.interest, this.date()));
    return 'Valeur mise à jour.';
  }
}
