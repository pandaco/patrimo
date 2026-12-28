import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { CreateTransactionDto, EtfDto } from '@patrimo/contracts';
import { Envelope, EnvelopeService, EtfService, ToastService, TransactionService, WealthOverviewService, contributionsByAccount } from '@patrimo/data-access';
import { EnvelopeDialogComponent } from '../envelope-dialog/envelope-dialog.component';
import { EtfDialogComponent } from '../etf-dialog/etf-dialog.component';
import { formatEuro, formatQuantity } from '../format';
import { AppIconComponent } from '../icons/app-icon.component';
import { TransactionDialogComponent } from '../transaction-dialog/transaction-dialog.component';
import { heldQuantity, latest, planValue, shiftedBalances, suggestedFees, valueTargets } from './entry';

export type EntryChoice = 'buy' | 'sell' | 'cash' | 'value';

export interface EntryDialogData {
  choice?: EntryChoice;
  envelopeId?: string;
  etfIsin?: string;
  quantity?: number;
  /** Montant d'un versement. */
  amount?: number;
}

const CHOICES: { id: EntryChoice; label: string }[] = [
  { id: 'buy',   label: 'J’ai acheté' },
  { id: 'sell',  label: 'J’ai vendu' },
  { id: 'cash',  label: 'J’ai versé ou retiré' },
  { id: 'value', label: 'Mettre à jour une valeur' },
];

const DIALOG = { panelClass: 'transaction-dialog-panel', maxWidth: 'min(580px, calc(100vw - 24px))', width: '100%' };

/** Jour local : `toISOString` donnerait la veille entre minuit et deux heures. */
const localToday = () => new Date().toLocaleDateString('sv-SE');

/** Saisie en deux gestes : ce qui s'est passé, puis un écran court déjà rempli. */
@Component({
  selector: 'app-entry-dialog',
  standalone: true,
  imports: [FormsModule, AppIconComponent],
  templateUrl: './entry-dialog.component.html',
  styleUrl: './entry-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EntryDialogComponent {
  private readonly dialogRef = inject(MatDialogRef<EntryDialogComponent>);
  private readonly data = inject<EntryDialogData | null>(MAT_DIALOG_DATA, { optional: true });
  private readonly dialog = inject(MatDialog);
  private readonly envelopes = inject(EnvelopeService);
  private readonly etfs = inject(EtfService);
  private readonly transactions = inject(TransactionService);
  private readonly overview = inject(WealthOverviewService);
  private readonly toast = inject(ToastService);

  protected readonly choices = CHOICES;
  protected readonly today = localToday();
  protected readonly choice = signal<EntryChoice>(this.data?.choice ?? 'buy');
  protected readonly isTrade = computed(() => this.choice() === 'buy' || this.choice() === 'sell');

  protected readonly date = signal(this.today);
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);

  // ─── Compte ───────────────────────────────────────────────────────────────

  protected readonly accounts = this.envelopes.all;
  /** Par défaut : le compte de la dernière opération du même genre. */
  protected readonly accountId = linkedSignal<string>(() => {
    if (this.data?.envelopeId) return this.data.envelopeId;
    const accounts = this.accounts();
    const types = this.isTrade() ? ['BUY', 'SELL'] : ['DEPOSIT', 'WITHDRAWAL'];
    const last = latest(this.transactions.all(), operation => types.includes(operation.type))?.envelope;
    return accounts.find(account => account.id === last)?.id ?? accounts[0]?.id ?? '';
  });
  protected readonly account = computed<Envelope | null>(
    () => this.accounts().find(account => account.id === this.accountId()) ?? null);

  // ─── Achat, vente ─────────────────────────────────────────────────────────

  private readonly held = computed(() => {
    const operations = this.transactions.all();
    return new Map(this.etfs.all().map(etf => [etf.isin, heldQuantity(operations, this.accountId(), etf.isin)]));
  });
  /** Ce que le compte détient déjà vient en tête ; à la vente, il n'y a que ça. */
  protected readonly supports = computed(() => {
    const held = this.held();
    const all = [...this.etfs.all()].sort((a, b) => a.name.localeCompare(b.name));
    const owned = all.filter(etf => (held.get(etf.isin) ?? 0) > 0);
    return this.choice() === 'sell' ? owned : [...owned, ...all.filter(etf => !owned.includes(etf))];
  });
  protected readonly isin = linkedSignal<string>(() => {
    const supports = this.supports();
    const last = latest(this.transactions.all(), operation =>
      operation.envelope === this.accountId() && (operation.type === 'BUY' || operation.type === 'SELL'))?.etf;
    const preferred = this.data?.etfIsin ?? last;
    return supports.find(etf => etf.isin === preferred)?.isin ?? supports[0]?.isin ?? '';
  });
  protected readonly support = computed(() => this.supports().find(etf => etf.isin === this.isin()) ?? null);
  protected readonly available = computed(() => this.held().get(this.isin()) ?? 0);
  protected readonly notEligible = computed(() =>
    this.choice() === 'buy' && this.account()?.glyph === 'pea' && this.support()?.pea === false);

  protected readonly quantity = signal<number | null>(this.data?.quantity ?? null);
  protected readonly price = linkedSignal<number | null>(() => {
    const price = this.support()?.price ?? 0;
    return price > 0 ? Number(price.toFixed(4)) : null;
  });
  private readonly gross = computed(() => (this.quantity() ?? 0) * (this.price() ?? 0));
  private readonly suggestedFees = computed(() => {
    const account = this.account();
    return account ? suggestedFees(account, this.transactions.all(), this.gross()) : 0;
  });
  private readonly typedFees = signal<number | null | undefined>(undefined);
  /** Proposés tant que l'utilisateur n'a rien tapé ; changer la quantité ne les écrase plus ensuite. */
  protected readonly fees = computed(() => {
    const typed = this.typedFees();
    return typed === undefined ? this.suggestedFees() : typed;
  });
  protected readonly total = computed(() => {
    const fees = this.fees() ?? 0;
    return this.choice() === 'buy' ? this.gross() + fees : Math.max(0, this.gross() - fees);
  });

  protected readonly lastPurchase = computed(() => {
    const operation = latest(this.transactions.all(), item => item.type === 'BUY' && item.etf !== null);
    const etf = this.etfs.all().find(item => item.isin === operation?.etf);
    const account = this.accounts().find(item => item.id === operation?.envelope);
    if (!operation || !etf || !account) return null;
    return { operation, label: `${formatQuantity(operation.qty)} × ${etf.ticker}, ${account.label}` };
  });

  // ─── Versement, retrait ───────────────────────────────────────────────────

  protected readonly direction = signal<'DEPOSIT' | 'WITHDRAWAL'>('DEPOSIT');
  protected readonly amount = signal<number | null>(this.data?.amount ?? null);
  /** Ouverte pour une opération précise : il n'y en a pas d'autre à enchaîner. */
  protected readonly prefilled = this.data?.quantity !== undefined || this.data?.amount !== undefined;
  private readonly shifted = computed(() => {
    const account = this.account();
    const change = (this.amount() ?? 0) * (this.direction() === 'DEPOSIT' ? 1 : -1);
    return account ? shiftedBalances(account, this.transactions.all(), change, this.date()) : {};
  });
  protected readonly newBalance = computed(() => this.shifted().declaredValue ?? null);
  /** Ce qu'on peut encore verser ; un dépassement est signalé, jamais bloqué : c'est peut-être une vieille opération. */
  protected readonly ceiling = computed(() => {
    if (this.direction() !== 'DEPOSIT') return null;
    return contributionsByAccount(this.accounts(), this.transactions.all()).get(this.accountId())?.ceiling ?? null;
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

  protected setFees(fees: number | null): void {
    this.typedFees.set(fees);
  }

  protected select(choice: EntryChoice): void {
    this.choice.set(choice);
    this.typedFees.set(undefined);
    this.error.set(null);
  }

  protected repeatLastPurchase(): void {
    const last = this.lastPurchase();
    if (!last) return;
    this.select('buy');
    this.accountId.set(last.operation.envelope);
    this.isin.set(last.operation.etf ?? '');
    this.quantity.set(last.operation.qty);
    this.date.set(this.today);
  }

  protected addSupport(): void {
    this.dialog.open(EtfDialogComponent, DIALOG).afterClosed().subscribe((created: EtfDto | undefined) => {
      if (created) this.isin.set(created.isin);
    });
  }

  protected addAccount(): void {
    this.dialog.open(EnvelopeDialogComponent, DIALOG);
  }

  /** Dividende, intérêts ou transfert : la fiche complète. */
  protected openOther(): void {
    this.dialogRef.close();
    this.dialog.open(TransactionDialogComponent, { ...DIALOG, data: { presetType: 'DIVIDEND', presetEnvelopeId: this.accountId() } });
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
      this.toast.success(await this.write());
      if (!another) {
        this.dialogRef.close('saved');
        return;
      }
      this.quantity.set(null);
      this.typedFees.set(undefined);
      this.amount.set(null);
      this.newValue.set(null);
    } catch (error) {
      const message = error instanceof HttpErrorResponse ? error.error?.message : null;
      this.error.set(typeof message === 'string' ? message : 'L’enregistrement a échoué. Réessaie.');
    } finally {
      this.submitting.set(false);
    }
  }

  private problem(): string | null {
    if (!this.date() || this.date() > this.today) return 'Choisis une date passée ou celle d’aujourd’hui.';
    if (this.choice() === 'value') {
      const target = this.target();
      if (!target) return 'Aucune valeur à mettre à jour.';
      if (this.newValue() === null) return 'Indique la nouvelle valeur.';
      if (!this.plan()) {
        return target.kind === 'unit' ? 'La valeur doit être positive.' : 'La valeur baisse : saisis plutôt un retrait.';
      }
      return null;
    }
    if (!this.account()) return 'Choisis un compte.';
    if (this.choice() === 'cash') return (this.amount() ?? 0) > 0 ? null : 'Indique le montant.';
    if (!this.support()) return this.choice() === 'sell' ? 'Ce compte ne contient rien à vendre.' : 'Choisis un fonds.';
    if (!((this.quantity() ?? 0) > 0)) return 'Indique la quantité.';
    if (!((this.price() ?? 0) > 0)) return 'Indique le prix.';
    if ((this.fees() ?? 0) < 0) return 'Les frais ne peuvent pas être négatifs.';
    if (this.choice() === 'sell' && (this.quantity() ?? 0) > this.available() + 1e-8) {
      return `Tu en détiens ${formatQuantity(this.available())} au maximum.`;
    }
    return null;
  }

  /** Enregistre et renvoie le message de confirmation. */
  private async write(): Promise<string> {
    if (this.choice() === 'value') return this.writeValue();
    const account = this.account() as Envelope;

    if (this.choice() === 'cash') {
      const shifted = this.shifted();
      await this.transactions.create(this.balanceOperation(account.id, this.direction(), this.amount() ?? 0));
      if (Object.keys(shifted).length > 0) await this.envelopes.update(account.id, shifted);
      return this.direction() === 'DEPOSIT' ? 'Versement enregistré.' : 'Retrait enregistré.';
    }

    await this.transactions.create({
      envelopeId: account.id,
      etfIsin: this.isin(),
      type: this.choice() === 'buy' ? 'BUY' : 'SELL',
      date: this.date(),
      quantity: this.quantity() ?? 0,
      price: this.price(),
      fees: this.fees() ?? 0,
      taxes: 0,
      amount: Number(this.gross().toFixed(2)),
    });
    return this.choice() === 'buy' ? 'Achat enregistré.' : 'Vente enregistrée.';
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
    if (plan.interest > 0) await this.transactions.create(this.balanceOperation(target.accountId, 'INTEREST', plan.interest));
    return 'Valeur mise à jour.';
  }

  private balanceOperation(envelopeId: string, type: 'DEPOSIT' | 'WITHDRAWAL' | 'INTEREST', amount: number): CreateTransactionDto {
    return { envelopeId, etfIsin: null, type, date: this.date(), quantity: 1, price: null, fees: 0, taxes: 0, amount };
  }
}
