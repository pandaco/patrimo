import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { CreateEtfDto, EtfAllocationDto, EtfDto, EtfLookupResultDto, INSTRUMENT_ASSET_TYPES, InstrumentAssetTypeDto } from '@patrimo/contracts';
import { EtfService, ToastService } from '@patrimo/data-access';
import { ASSET_TYPE_LABELS } from '../asset-type/asset-type';
import { formatEuro, formatNumber } from '../format';
import { AppIconComponent } from '../icons/app-icon.component';
import { InfoComponent } from '../tooltip/info.component';

export interface EtfDialogData {
  etf?: EtfDto;
  /** Coche « Éligible au PEA » d'avance : le fonds est ajouté pendant un achat dans un PEA. */
  pea?: boolean;
}

/** `search` : on cherche · `found` : trouvé, tout est rempli · `manual` : introuvable, à remplir · `unquoted` : sans cours. */
type Step = 'search' | 'found' | 'manual' | 'unquoted' | 'edit';

const ISIN_PATTERN = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;
const CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF'];
const MAXIMUM_FEES = 5;
/** L'ancien « rôle » ne se demande plus : il se déduit du type choisi. */
const ROLES: Partial<Record<InstrumentAssetTypeDto, EtfAllocationDto>> = { bonds: 'Obligations', commodities: 'Matières premières' };

const localToday = () => new Date().toLocaleDateString('sv-SE');

/** Ajouter un fonds avec son nom ou son code ; le reste se remplit tout seul quand il est connu. */
@Component({
  selector: 'app-etf-dialog',
  standalone: true,
  imports: [FormsModule, AppIconComponent, InfoComponent],
  templateUrl: './etf-dialog.component.html',
  styleUrl: './etf-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EtfDialogComponent {
  private readonly dialogRef = inject<MatDialogRef<EtfDialogComponent, EtfDto>>(MatDialogRef);
  private readonly data = inject<EtfDialogData | null>(MAT_DIALOG_DATA, { optional: true });
  private readonly etfs = inject(EtfService);
  private readonly toast = inject(ToastService);

  private readonly source = this.data?.etf;
  protected readonly editing = this.source !== undefined;
  protected readonly today = localToday();
  protected readonly step = signal<Step>(this.editing ? 'edit' : 'search');

  protected readonly isin = signal(this.source?.isin ?? '');
  protected readonly ticker = signal(this.source?.ticker ?? '');
  protected readonly name = signal(this.source?.name ?? '');
  // Des frais à zéro se lisent « à compléter » ailleurs : ici, le champ reste vide.
  protected readonly ter = signal<number | null>(this.source?.ter || null);
  protected readonly currency = signal(this.source?.currency ?? 'EUR');
  protected readonly distrib = signal(this.source?.distrib || 'Capitalisant');
  protected readonly repli = signal(this.source?.repli ?? '');
  protected readonly issuer = signal(this.source?.issuer ?? '');
  protected readonly index = signal(this.source?.index ?? '');
  protected readonly pea = signal(this.source?.pea ?? this.data?.pea ?? false);
  /** Vide : le type est déduit du nom. */
  protected readonly assetType = signal<InstrumentAssetTypeDto | ''>(this.source?.assetType ?? '');

  protected readonly assetTypes = INSTRUMENT_ASSET_TYPES.map(id => ({ id, label: ASSET_TYPE_LABELS[id] }));
  protected readonly currencies = CURRENCIES;

  // ─── Recherche ────────────────────────────────────────────────────────────

  protected readonly query = signal('');
  protected readonly searching = signal(false);
  /** `null` tant que rien n'a été cherché. */
  protected readonly results = signal<EtfLookupResultDto[] | null>(null);
  /** Un code inconnu se retrouve par le nom, un nom inconnu par le code. */
  protected readonly nothingFound = computed(() => (ISIN_PATTERN.test(this.query().trim().toUpperCase())
    ? 'Ce code n’est pas reconnu. Essayer avec le nom du fonds.'
    : 'Aucun fonds trouvé. Essayer avec son code ISIN : il est sur la page du fonds, chez le courtier.'));
  protected readonly found = signal<EtfLookupResultDto | null>(null);
  protected readonly recognised = signal(false);

  protected async search(): Promise<void> {
    const query = this.query().trim();
    if (query.length < 2 || this.searching()) return;
    this.searching.set(true);
    this.results.set(null);
    try {
      const results = await this.etfs.lookup(query);
      this.results.set(results);
      // Un code désigne un seul fonds : autant l'ouvrir tout de suite, coté en euros si possible.
      const only = results.find(result => result.currency === 'EUR') ?? results[0];
      if (only && ISIN_PATTERN.test(query.toUpperCase())) await this.pick(only);
    } catch {
      this.results.set([]);
    } finally {
      this.searching.set(false);
    }
  }

  protected async pick(result: EtfLookupResultDto): Promise<void> {
    const query = this.query().trim().toUpperCase();
    if (result.unquoted) {
      // Reconnu par son code mais sans cours : le nom et le code sont repris, la valeur se saisit.
      this.recognised.set(true);
      this.name.set(result.name);
      this.isin.set(query);
      this.step.set('unquoted');
      return;
    }
    this.found.set(result);
    this.ticker.set(result.symbol);
    this.name.set(result.name);
    this.currency.set(result.currency && CURRENCIES.includes(result.currency) ? result.currency : 'EUR');
    this.ter.set(result.ter);
    this.step.set('found');
    // Chercher par nom ne donne pas le code : il se recopie depuis la page du courtier.
    this.isin.set('');
    if (ISIN_PATTERN.test(query)) await this.setIsin(query);
  }

  /** Dès que le code est complet, frais et autres détails se remplissent. */
  protected async setIsin(value: string): Promise<void> {
    const isin = value.trim().toUpperCase();
    this.isin.set(isin);
    if (this.editing || this.step() === 'unquoted' || !ISIN_PATTERN.test(isin)) return;
    try {
      const details = await this.etfs.metadata(isin);
      if (this.isin() !== isin) return;
      if (details.ter !== null) this.ter.set(details.ter);
      if (details.repli) this.repli.set(details.repli);
      if (details.distrib) this.distrib.set(details.distrib);
      if (details.issuer) this.issuer.set(details.issuer);
    } catch {
      // Ces détails aident, sans être nécessaires.
    }
  }

  /** Revenir à la recherche oublie le fonds d'avant : le suivant n'hérite ni de son nom, ni de ses frais. */
  protected restart(): void {
    this.found.set(null);
    this.recognised.set(false);
    for (const field of [this.isin, this.ticker, this.name, this.repli, this.issuer, this.index]) field.set('');
    this.ter.set(null);
    this.error.set(null);
    this.step.set('search');
  }
  protected fill(step: 'manual' | 'unquoted'): void {
    const query = this.query().trim();
    if (ISIN_PATTERN.test(query.toUpperCase())) void this.setIsin(query);
    else if (!this.name()) this.name.set(query);
    this.step.set(step);
  }

  // ─── Fonds sans cours (FCPR, SCPI…) ───────────────────────────────────────

  protected readonly lastValuation = this.source?.valuation ?? null;
  protected readonly unquoted = computed(() => this.step() === 'unquoted' || (this.editing && this.lastValuation !== null));
  protected readonly manualPrice = signal<number | null>(this.lastValuation?.price ?? null);
  protected readonly manualPriceDate = signal(this.today);

  // ─── Enregistrement ───────────────────────────────────────────────────────

  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly isinValid = computed(() => ISIN_PATTERN.test(this.isin()));
  /** Affiché tant que le code manque, et modifiable jusqu'à l'ajout. */
  protected readonly asksIsin = computed(() => !this.editing && !(this.step() === 'found' && ISIN_PATTERN.test(this.query().trim().toUpperCase())));
  protected readonly summary = computed(() => {
    const found = this.found();
    if (!found) return '';
    const price = found.price === null ? null : found.currency === 'EUR' ? formatEuro(found.price, 2) : `${formatNumber(found.price, 2)} ${found.currency ?? ''}`;
    return [found.symbol, found.exchange, price].filter(Boolean).join(' · ');
  });

  protected close(): void {
    this.dialogRef.close();
  }

  private problem(): string | null {
    const ter = this.ter() ?? 0;
    if (!this.name().trim()) return 'Indiquer le nom du fonds.';
    if (!this.editing && !this.isinValid()) return 'Indiquer le code ISIN : deux lettres puis dix caractères, comme FR0011550185.';
    if (this.unquoted() && !((this.manualPrice() ?? 0) > 0)) return 'Indiquer la valeur d’une part.';
    if (!this.unquoted() && !this.ticker().trim()) return 'Indiquer le code de cotation, dans « Plus d’options ».';
    return ter < 0 || ter > MAXIMUM_FEES ? `Les frais se comptent en % par an, entre 0 et ${MAXIMUM_FEES}.` : null;
  }

  protected async save(): Promise<void> {
    if (this.submitting()) return;
    const problem = this.problem();
    this.error.set(problem);
    if (problem) return;
    this.submitting.set(true);
    try {
      const saved = this.source ? await this.etfs.update(this.source.isin, this.fields()) : await this.etfs.create({ isin: this.isin(), ...this.fields() });
      this.toast.success(this.editing ? 'Fonds modifié.' : 'Fonds ajouté.');
      this.dialogRef.close(saved);
    } catch (error) {
      this.error.set(this.explain(error));
    } finally {
      this.submitting.set(false);
    }
  }

  private fields(): Omit<CreateEtfDto, 'isin'> {
    const assetType = this.assetType();
    const [repli, issuer, index] = [this.repli(), this.issuer().trim(), this.index().trim()];
    return {
      ...this.manualFields(),
      // Un fonds sans cours n'a pas de code de cotation : son ISIN en tient lieu.
      ticker: (this.ticker().trim() || this.isin()).toUpperCase(),
      name: this.name().trim(),
      ter: this.ter() ?? 0,
      currency: this.currency(),
      distrib: this.distrib(),
      pea: this.pea(),
      alloc: this.source?.alloc ?? (assetType ? ROLES[assetType] : undefined) ?? 'Core',
      ...(assetType ? { assetType } : {}),
      ...(repli ? { repli } : {}),
      ...(issuer ? { issuer } : {}),
      ...(index ? { index } : {}),
    };
  }

  private manualFields(): Pick<CreateEtfDto, 'manualPrice' | 'manualPriceDate'> {
    const price = this.manualPrice();
    // Une valeur inchangée n'ajoute pas de point à l'historique.
    if (!this.unquoted() || price === null || this.lastValuation?.price === price) return {};
    return { manualPrice: price, manualPriceDate: this.manualPriceDate() };
  }

  private explain(error: unknown): string {
    const status = error instanceof HttpErrorResponse ? error.status : 0;
    if (status === 409) return 'Ce fonds est déjà dans la liste.';
    if (status === 400) return 'Aucun cours trouvé pour ce fonds. Vérifier son code, ou revenir en arrière et choisir « Il n’a pas de cours ».';
    return 'L’enregistrement a échoué. Réessayer.';
  }
}
