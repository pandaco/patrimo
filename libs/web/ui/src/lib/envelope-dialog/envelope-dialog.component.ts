import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { CreateEnvelopeDto, legalCeiling } from '@patrimo/contracts';
import { Envelope, EnvelopeService, ToastService, TransactionService } from '@patrimo/data-access';
import { formatEuro } from '../format';

interface GlyphOption { value: string; label: string }

export interface EnvelopeDialogData {
  envelope?: Envelope;
  /** Pre-select the envelope type (e.g. when created from a family header). */
  presetGlyph?: string;
}

const GLYPHS: GlyphOption[] = [
  { value: 'pea',    label: 'PEA' },
  { value: 'peapme', label: 'PEA-PME' },
  { value: 'cto',    label: 'Compte-titres (CTO)' },
  { value: 'av',     label: 'Assurance vie' },
  { value: 'per',    label: 'PER' },
  { value: 'pee',    label: 'Épargne salariale (PEE)' },
  { value: 'livret', label: 'Livret (A, LDDS, LEP…)' },
  { value: 'crypto', label: 'Crypto' },
  { value: 'immo',   label: 'Immobilier, SCPI' },
  { value: 'metal',  label: 'Métaux précieux' },
];

/** Identifiant interne, unique par utilisateur : le nom suffit, l'écran ne le demande pas. */
function codeFor(label: string, taken: readonly string[]): string {
  for (let i = 1; ; i++) {
    const suffix = i === 1 ? '' : ` ${i}`;
    const code = label.slice(0, 32 - suffix.length) + suffix;
    if (!taken.includes(code)) return code;
  }
}

@Component({
  selector: 'app-envelope-dialog',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './envelope-dialog.component.html',
  styleUrl: './envelope-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EnvelopeDialogComponent {
  private readonly dialogRef = inject(MatDialogRef<EnvelopeDialogComponent>);
  private readonly data      = inject<EnvelopeDialogData>(MAT_DIALOG_DATA, { optional: true });
  private readonly envelopeService = inject(EnvelopeService);
  private readonly transactions = inject(TransactionService);
  private readonly toast = inject(ToastService);

  protected readonly editing   = !!this.data?.envelope;
  private readonly editingId   = this.data?.envelope?.id ?? null;

  protected readonly glyphs = GLYPHS;

  private readonly code = this.data?.envelope?.code ?? '';
  protected glyph    = signal(this.data?.envelope?.glyph ?? this.data?.presetGlyph ?? 'pea');
  protected label    = signal(this.data?.envelope?.label ?? '');
  protected broker   = signal(this.data?.envelope?.broker ?? '');
  protected openedAt = signal(this.data?.envelope?.openedAt ?? new Date().toISOString().slice(0, 10));
  protected plafond  = signal<number | null>(this.data?.envelope?.plafond ?? null);
  /** Plafond appliqué quand le champ reste vide. */
  protected readonly ceilingHelp = computed(() => {
    const legal = legalCeiling({ glyph: this.glyph(), code: this.code, label: this.label() });
    return legal ? `Vide : ${formatEuro(legal, 0)}, le plafond légal.` : 'Vide : pas de plafond.';
  });

  protected declaredContributions = signal<number | null>(this.data?.envelope?.declaredContributions ?? null);
  protected declaredValue = signal<number | null>(this.data?.envelope?.declaredValue ?? null);

  // Plan d'épargne salariale : les deux chiffres affichés par le gestionnaire donnent le prix d'achat.
  protected readonly fiscalBasis = signal<number | null>(this.data?.envelope?.fiscalBasis ?? null);
  protected readonly fiscalBasisDate = signal(this.data?.envelope?.fiscalBasisDate ?? new Date().toISOString().slice(0, 10));
  protected readonly shownValue = signal<number | null>(null);
  protected readonly shownGain = signal<number | null>(null);
  protected readonly formatEuro = formatEuro;

  protected readonly submitting = signal(false);
  protected readonly error      = signal<string | null>(null);

  protected close(): void { this.dialogRef.close(); }

  protected async save(): Promise<void> {
    if (this.submitting()) return;
    this.error.set(null);

    const label  = this.label().trim();
    const broker = this.broker().trim();
    const glyph  = this.glyph().trim();

    if (!label || !broker) {
      this.error.set('Indiquer le nom du compte et la banque.');
      return;
    }
    const code = this.code || codeFor(label, this.envelopeService.all().map(envelope => envelope.code));

    const value = this.shownValue();
    const gain = this.shownGain();
    if ((value === null) !== (gain === null) || (value !== null && gain !== null && value < gain)) {
      this.error.set('Saisir la valeur et la plus-value fiscale affichées, toutes les deux.');
      return;
    }
    const fiscalBasis = value !== null && gain !== null ? Math.round((value - gain) * 100) / 100 : this.fiscalBasis();

    const payload: CreateEnvelopeDto = {
      code,
      glyph,
      label,
      broker,
      openedAt: this.openedAt(),
      plafond: this.plafond(),
      declaredContributions: this.declaredContributions(),
      declaredValue: this.declaredValue(),
      fiscalBasis,
      fiscalBasisDate: fiscalBasis === null ? null : this.fiscalBasisDate(),
    };

    this.submitting.set(true);
    try {
      if (this.editing && this.editingId) {
        await this.envelopeService.update(this.editingId, payload);
      } else {
        await this.envelopeService.create(payload);
      }
      this.dialogRef.close('saved');
    } catch (err) {
      const serverMessage = err instanceof HttpErrorResponse ? err.error?.message : null;
      this.error.set(typeof serverMessage === 'string'
        ? serverMessage
        : err instanceof Error ? err.message : 'Erreur lors de la sauvegarde');
    } finally {
      this.submitting.set(false);
    }
  }

  // --- Suppression, en deux temps
  protected readonly confirming = signal(false);
  protected readonly operationCount = computed(() =>
    this.transactions.all().filter(operation => operation.envelope === this.editingId).length);

  protected async remove(): Promise<void> {
    if (!this.editingId || this.submitting()) return;
    this.submitting.set(true);
    try {
      await this.envelopeService.remove(this.editingId);
      this.toast.success('Compte supprimé.');
      this.dialogRef.close('deleted');
    } catch {
      this.error.set('Le compte n’a pas pu être supprimé. Réessayer.');
      this.submitting.set(false);
    }
  }
}
