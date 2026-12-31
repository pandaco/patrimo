import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatDialogRef } from '@angular/material/dialog';
import type { StatementBankDto, StatementChoicesDto, StatementOperationDto, StatementPreviewDto } from '@patrimo/contracts';
import {
  EnvelopeService, ExchangeRateService, StatementService, ToastService, TransactionService,
} from '@patrimo/data-access';
import { formatDate, formatQuantity } from '@patrimo/ui';

/** Où télécharger le fichier de chaque banque. */
const BANKS: { bank: StatementBankDto; name: string; url: string; where: string }[] = [
  { bank: 'trade-republic', name: 'Trade Republic', url: 'https://app.traderepublic.com', where: 'Paramètres, relevés, export des opérations (CSV).' },
  { bank: 'fortuneo', name: 'Fortuneo', url: 'https://mabanque.fortuneo.fr', where: 'PEA, Historique, « Télécharger un historique » : une fois Titres, une fois Espèces.' },
  { bank: 'linxea', name: 'Linxea', url: 'https://www.linxea.com', where: 'Contrat, « Relevé de situation » (PDF).' },
  { bank: 'amundi', name: 'Amundi', url: 'https://www.amundi-ee.com', where: 'Épargne salariale, export des opérations (PDF).' },
];

@Component({
  selector: 'app-statement-dialog',
  standalone: true,
  templateUrl: './statement-dialog.component.html',
  styleUrl: './statement-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatementDialogComponent {
  private readonly statements = inject(StatementService);
  private readonly envelopeService = inject(EnvelopeService);
  private readonly transactions = inject(TransactionService);
  private readonly toasts = inject(ToastService);
  private readonly money = inject(ExchangeRateService);
  private readonly dialogRef = inject(MatDialogRef<StatementDialogComponent>);

  protected readonly labels = inject(TransactionService).labels;
  protected readonly envelopes = this.envelopeService.all;
  protected readonly formatDate = formatDate;

  private files: File[] = [];
  private choices: Required<Pick<StatementChoicesDto, 'accounts' | 'instruments'>> = { accounts: {}, instruments: {} };
  protected readonly preview = signal<StatementPreviewDto | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  private readonly checked = signal<ReadonlySet<string>>(new Set());

  /** Dernière opération de chaque compte d'une banque connue. */
  protected readonly banks = computed(() => BANKS.map(bank => ({
    ...bank,
    accounts: this.envelopes()
      .filter(envelope => `${envelope.label} ${envelope.broker}`.toLowerCase().includes(bank.name.toLowerCase()))
      .map(envelope => ({
        label: envelope.label,
        last: this.transactions.all().filter(row => row.envelope === envelope.id).map(row => row.date).sort().at(-1) ?? null,
      })),
  })));

  protected readonly rows = computed(() => this.preview()?.operations.filter(row => row.status !== 'duplicate') ?? []);
  protected readonly duplicates = computed(() => (this.preview()?.operations.length ?? 0) - this.rows().length);
  private readonly selected = computed(() => this.rows().filter(row => row.ready && this.checked().has(row.id)));
  protected readonly selectedCount = computed(() => this.selected().length);

  protected readonly accountLabels = computed(() => new Map(this.preview()?.accounts.map(account => [account.key, account.label])));

  protected isChecked(row: StatementOperationDto): boolean {
    return row.ready && this.checked().has(row.id);
  }

  protected toggle(id: string): void {
    this.checked.update(current => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  protected detail(row: StatementOperationDto): string {
    const shares = row.quantity > 0 && (row.type === 'BUY' || row.type === 'SELL') ? `${formatQuantity(row.quantity)} part(s)` : null;
    return [formatDate(row.date), this.accountLabels().get(row.accountKey), shares].filter(Boolean).join(', ');
  }

  protected euro(amount: number): string {
    return this.money.format(amount, 2);
  }

  protected async pick(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (files.length === 0) return;
    this.files = files;
    this.choices = { accounts: {}, instruments: {} };
    this.preview.set(null);
    await this.read();
  }

  protected async chooseAccount(key: string, envelopeId: string): Promise<void> {
    this.choices.accounts[key] = envelopeId;
    await this.read();
  }

  protected async chooseInstrument(key: string, isin: string): Promise<void> {
    this.choices.instruments[key] = isin.trim().toUpperCase();
    await this.read();
  }

  /** Une ligne nouvelle est cochée d'office, une ligne douteuse attend un oui. */
  private async read(): Promise<void> {
    const before = this.preview();
    this.busy.set(true);
    this.error.set('');
    try {
      const preview = await this.statements.preview(this.files, this.choices);
      const known = new Set(before?.operations.filter(row => row.ready).map(row => row.id));
      const kept = this.checked();
      this.preview.set(preview);
      this.checked.set(new Set(preview.operations
        .filter(row => row.ready && (known.has(row.id) ? kept.has(row.id) : row.status === 'new'))
        .map(row => row.id)));
    } catch (error) {
      this.error.set(this.reason(error, 'Les fichiers n’ont pas pu être lus.'));
    } finally {
      this.busy.set(false);
    }
  }

  protected async save(): Promise<void> {
    if (this.busy() || this.selectedCount() === 0) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const { count } = await this.statements.import(this.files, { ...this.choices, selected: this.selected().map(row => row.id) });
      this.toasts.success(`${count} opération${count > 1 ? 's' : ''} ajoutée${count > 1 ? 's' : ''}.`);
      this.dialogRef.close();
    } catch (error) {
      this.error.set(this.reason(error, 'Les opérations n’ont pas pu être enregistrées.'));
      this.busy.set(false);
    }
  }

  protected close(): void {
    this.dialogRef.close();
  }

  private reason(error: unknown, fallback: string): string {
    const message: unknown = error instanceof HttpErrorResponse ? error.error?.message : null;
    return typeof message === 'string' && message.startsWith('Fichier') ? message : fallback;
  }
}
