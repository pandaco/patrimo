import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatDialogRef } from '@angular/material/dialog';
import { Envelope, EnvelopeService, EtfService, ToastService, TransactionService } from '@patrimo/data-access';
import { AppIconComponent, MissingCash, OperationWriterService, missingCash } from '@patrimo/ui';
import { MoneyService } from '../shared/money.service';
import { Occurrence } from './regular-operations';
import { RegularOperationsService } from './regular-operations.service';

interface Row {
  occurrence: Occurrence;
  /** Faux : elle n'a pas eu lieu ce mois-ci. */
  included: boolean;
  date: string;
  quantity: number | null;
  amount: number | null;
  price: number | null;
  /** Prix corrigé à la main : le cours ne l'écrase plus. */
  typedPrice: boolean;
}

interface Funding extends MissingCash {
  account: Envelope;
  date: string;
}

const QUANTITY_PRECISION = 1e6;
/** Des intérêts pas encore connus : ils attendent, sans retenir le reste. */
const isWaiting = ({ occurrence, amount }: Row) => occurrence.series.type === 'INTEREST' && amount === null;
const localToday = () => new Date().toLocaleDateString('sv-SE');

/** Les opérations du mois, déjà remplies : l'utilisateur corrige au besoin, puis enregistre tout d'un coup. */
@Component({
  selector: 'app-regular-confirm-dialog',
  standalone: true,
  imports: [AppIconComponent, FormsModule],
  templateUrl: './regular-confirm-dialog.component.html',
  styleUrl: './regular-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegularConfirmDialogComponent {
  private readonly dialogRef = inject(MatDialogRef<RegularConfirmDialogComponent>);
  private readonly envelopes = inject(EnvelopeService);
  private readonly etfs = inject(EtfService);
  private readonly transactions = inject(TransactionService);
  private readonly writer = inject(OperationWriterService);
  private readonly toast = inject(ToastService);
  protected readonly regular = inject(RegularOperationsService);
  protected readonly money = inject(MoneyService);
  protected readonly today = localToday();

  protected readonly rows = signal<Row[]>(this.regular.due().map(occurrence => ({
    occurrence, included: true, date: occurrence.date, price: null, typedPrice: false,
    quantity: occurrence.series.wholeShares,
    // Les intérêts changent chaque mois : c'est le seul montant à taper.
    amount: occurrence.series.type === 'INTEREST' ? null : occurrence.series.amount,
  })));
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);

  /** Comptes dont l'utilisateur a changé la case « Noter aussi ce versement ». */
  private readonly fundingChoices = signal<Readonly<Record<string, boolean>>>({});
  protected readonly fundings = computed<Funding[]>(() => this.envelopes.all().flatMap((account): Funding[] => {
    const own = this.rows().filter(row => row.included && row.occurrence.series.accountId === account.id);
    const purchases = own.filter(row => row.occurrence.series.type === 'BUY');
    if (purchases.length === 0) return [];
    // Le versement et les intérêts confirmés en même temps paient déjà les achats faits à partir de leur date.
    const incoming = own.filter(row => row.occurrence.series.type !== 'BUY').map(row => ({ date: row.date, amount: row.amount ?? 0 }));
    const costs = purchases.map(row => ({ date: row.date, amount: this.cost(row) + row.occurrence.series.fees }));
    const missing = missingCash(account, this.transactions.all(), costs, incoming);
    return missing ? [{ ...missing, account, date: purchases.map(row => row.date).sort()[0] }] : [];
  }));

  constructor() {
    for (const row of this.rows()) void this.loadPrice(row);
  }

  protected isFunded({ account, tracked }: Funding): boolean {
    return this.fundingChoices()[account.id] ?? tracked;
  }
  protected setFunded({ account }: Funding, wanted: boolean): void {
    this.fundingChoices.update(choices => ({ ...choices, [account.id]: wanted }));
  }

  /** Hors frais. */
  protected cost({ occurrence, quantity, price, amount }: Row): number {
    return occurrence.series.wholeShares === null ? amount ?? 0 : Math.round((quantity ?? 0) * (price ?? 0) * 100) / 100;
  }

  protected change({ occurrence }: Row, patch: Partial<Row>): void {
    this.rows.update(rows => rows.map(row => (row.occurrence.id === occurrence.id ? { ...row, ...patch } : row)));
    this.error.set(null);
  }
  protected setDate(row: Row, date: string): void {
    this.change(row, { date });
    void this.loadPrice({ ...row, date });
  }

  private async loadPrice({ occurrence, date, typedPrice }: Row): Promise<void> {
    const { type, isin } = occurrence.series;
    if (type !== 'BUY' || !isin || typedPrice || !date || date > this.today) return;
    const price = await this.etfs.priceOn(isin, date);
    this.rows.update(rows => rows.map(row => (row.occurrence.id === occurrence.id && row.date === date && !row.typedPrice
      ? { ...row, price: price === null ? null : Number(price.toFixed(4)) } : row)));
  }

  protected close(): void {
    this.dialogRef.close();
  }

  private problem(rows: readonly Row[]): string | null {
    for (const row of rows) {
      const { series } = row.occurrence;
      const name = this.regular.title(series);
      if (!row.date || row.date > this.today) return `${name} : choisir une date passée ou celle d’aujourd’hui.`;
      if (series.type === 'BUY' && !((row.price ?? 0) > 0)) return `${name} : indiquer le prix d’une part.`;
      if (!(this.cost(row) > 0) && series.type === 'BUY') return `${name} : indiquer la quantité ou le montant.`;
      if (series.type !== 'BUY' && !((row.amount ?? 0) > 0)) return `${name} : indiquer le montant.`;
    }
    return null;
  }

  protected async save(): Promise<void> {
    if (this.submitting()) return;
    const waiting = this.rows().filter(row => row.included && isWaiting(row));
    const included = this.rows().filter(row => row.included && !isWaiting(row));
    const problem = included.length === 0 && waiting.length > 0 ? 'Indiquer le montant des intérêts.' : this.problem(included);
    this.error.set(problem);
    if (problem) return;

    this.submitting.set(true);
    // Figés avant d'écrire : les espèces changent à chaque enregistrement.
    const fundings = this.fundings().filter(funding => this.isFunded(funding));
    // L'argent arrive avant les achats qu'il paie.
    const order = [...included].sort((a, b) => Number(a.occurrence.series.type === 'BUY') - Number(b.occurrence.series.type === 'BUY'));
    try {
      for (const funding of fundings) {
        await this.writer.pay({ account: funding.account, other: null, direction: 'DEPOSIT', amount: funding.amount, date: funding.date });
        this.setFunded(funding, false);
      }
      for (const row of order) {
        await this.write(row);
        // Retirée au fur et à mesure : réessayer après un échec ne la note pas deux fois.
        this.rows.update(rows => rows.filter(other => other.occurrence.id !== row.occurrence.id));
      }
      for (const row of this.rows()) if (!row.included) this.regular.skip(row.occurrence);
      const message = included.length === 0 ? 'C’est noté : rien ce mois-ci.' : included.length === 1 ? 'Opération enregistrée.' : `${included.length} opérations enregistrées.`;
      this.toast.success(waiting.length > 0 ? `${message} Les intérêts restent à confirmer.` : message);
      this.close();
    } catch {
      this.error.set('L’enregistrement s’est arrêté. Ce qui reste ici n’est pas encore noté : réessayer.');
    } finally {
      this.submitting.set(false);
    }
  }

  private async write(row: Row): Promise<void> {
    const { series } = row.occurrence;
    const account = this.envelopes.all().find(item => item.id === series.accountId);
    if (!account) throw new Error('Compte introuvable');
    const amount = row.amount ?? 0;
    if (series.type === 'INTEREST') return this.writer.receive({ account, type: 'INTEREST', isin: null, amount, date: row.date });
    if (series.type === 'DEPOSIT') return this.writer.pay({ account, other: null, direction: 'DEPOSIT', amount, date: row.date });
    const price = row.price ?? 0;
    return this.writer.trade({
      accountId: account.id, isin: series.isin ?? '', type: 'BUY', date: row.date, price, fees: series.fees, taxes: 0,
      quantity: series.wholeShares === null ? Math.round(amount / price * QUANTITY_PRECISION) / QUANTITY_PRECISION : row.quantity ?? 0,
      amount: this.cost(row),
    });
  }
}
