import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AccountContributions, AssetTypeDto, WealthLineDto } from '@patrimo/contracts';
import { Envelope, EtfService, TransactionService } from '@patrimo/data-access';
import { AppIconComponent, AssetIconComponent, EnvGlyphComponent, InfoComponent, formatPercentRaw, formatQuantity, heldQuantity } from '@patrimo/ui';
import { ExplainedComponent } from '../shared/calculation/explained.component';
import { MoneyService } from '../shared/money.service';
import { ContributionsComponent } from '../tax/contributions.component';
import { envelopeTax, formatDate } from '../tax/envelope-tax';
import { planAvailability } from '../tax/plan-availability';
import { HouseholdService } from '../tax/household.service';
import { TaxPosition } from '../tax/tax-position';
import { Household, isLifeInsurance, isPea } from '../tax/withdrawal';
import { ExplanationService } from './explanation.service';
import { GainCurveComponent } from './gain-curve.component';
import { priceDateNotices } from './price-dates';
import { WealthGroup } from './wealth-groups';

/** Détail d'un type d'actif ou d'un compte, à droite de l'accueil sans le quitter. */
@Component({
  selector: 'app-holding-panel',
  standalone: true,
  imports: [RouterLink, AppIconComponent, AssetIconComponent, ContributionsComponent, EnvGlyphComponent, ExplainedComponent, GainCurveComponent, InfoComponent],
  templateUrl: './holding-panel.component.html',
  styleUrl: './holding-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HoldingPanelComponent {
  readonly group = input.required<WealthGroup>();
  readonly assetType = input<AssetTypeDto | null>(null);
  readonly account = input<(Envelope & { position: TaxPosition; contributions: AccountContributions }) | null>(null);
  readonly accountLabels = input.required<ReadonlyMap<string, string>>();
  readonly labels = input.required<string[]>();
  readonly caption = input.required<string>();
  readonly openedFund = input<string | null>(null);
  readonly closed = output<void>();
  readonly edit = output<void>();
  readonly updateValue = output<void>();
  readonly editFund = output<string>();

  private readonly money = inject(MoneyService);
  protected readonly explain = inject(ExplanationService);
  private readonly etfs = inject(EtfService);
  private readonly transactions = inject(TransactionService);
  private readonly householdService = inject(HouseholdService);
  protected readonly household = this.householdService.household;

  protected readonly priceNotices = computed(() => priceDateNotices(this.group().lines, this.labels()[0] ?? ''));

  /** Des espèces toutes dépensées ne servent qu'au calcul du départ : rien à montrer ici. */
  protected readonly lines = computed(() => this.group().lines
    .filter(line => line.assetType !== 'cash' || line.value >= 0.01 || (line.gain ?? 0) > 0)
    .sort((a, b) => b.value - a.value));

  /** Un livret ou une valeur saisie : le contenu répéterait le total. */
  protected readonly singleBalance = computed(() =>
    this.account() !== null && this.lines().length === 1 && this.lines()[0].isin === null);

  /** Gain depuis l'ouverture du compte. Absent quand la période choisie donne déjà le même. */
  protected readonly gainSinceOpening = computed(() => {
    const account = this.account();
    // Valeur et versements se contredisent : le panneau demande de vérifier, pas de croire ce chiffre.
    const gain = account?.position.inconsistent ? null : account?.contributions.gain ?? null;
    const period = this.group().gain;
    return gain === null || (period !== null && Math.abs(gain - period) < 1) ? null : gain;
  });

  protected readonly stillHeld = computed(() => this.group().lines.filter(line => line.unrealisedGain !== null && line.value > 0));
  /** Gain depuis l'achat des titres encore détenus. Un compte montre plutôt son gain depuis l'ouverture. */
  protected readonly unrealised = computed(() => {
    if ((this.account()?.contributions.gain ?? null) !== null) return null;
    const known = this.stillHeld();
    return known.length > 0 ? known.reduce((sum, line) => sum + (line.unrealisedGain ?? 0), 0) : null;
  });

  protected readonly tax = computed(() => {
    const account = this.account();
    return account ? envelopeTax(account) : null;
  });
  /** Épargne salariale : disponible aujourd'hui, et ce qui se libère ensuite. */
  protected readonly plan = computed(() => {
    const account = this.account();
    if (account?.glyph !== 'pee') return null;
    const operations = this.transactions.all().filter(operation => operation.envelope === account.id);
    const priceOf = (isin: string): number => {
      const line = this.group().lines.find(item => item.isin === isin && item.envelopeId === account.id);
      const quantity = heldQuantity(operations, account.id, isin);
      return line && quantity > 0 ? line.value / quantity : 0;
    };
    return planAvailability(operations, priceOf, new Date().toISOString().slice(0, 10));
  });
  protected readonly day = formatDate;
  protected readonly nextDate = computed(() => {
    const milestone = this.tax()?.milestone;
    return milestone && !milestone.reached ? formatDate(milestone.date) : null;
  });
  /** Un PEA de moins de 5 ans se ferme au premier retrait : l'avertissement reste toujours visible. */
  protected readonly closesPlan = computed(() =>
    isPea(this.account()?.glyph ?? '') && this.nextDate() !== null);
  /** Le simulateur connaît le PEA et l'assurance vie. */
  protected readonly canSimulate = computed(() => {
    const account = this.account();
    return account !== null && account.position.net !== null && (isPea(account.glyph) || isLifeInsurance(account.glyph));
  });
  /** Une valeur sans cours se met à jour à la main. */
  protected readonly manualValue = computed(() =>
    this.account() !== null && this.group().lines.some(line =>
      line.assetType === 'private-equity' || (line.isin === null && line.assetType !== 'cash')));

  protected setHousehold(value: string): void {
    this.householdService.set(value as Household);
  }

  protected subtitle(line: WealthLineDto): string {
    if (line.isin && line.value <= 0) return 'Vendu';
    return this.account() ? '' : this.accountLabels().get(line.envelopeId) ?? '';
  }

  // --- Détail d'un fonds
  private readonly openedLine = linkedSignal<string | null>(() => {
    const fund = this.openedFund();
    return fund ? this.group().lines.find(line => line.isin === fund)?.id ?? null : null;
  });
  protected isOpen(line: WealthLineDto): boolean {
    return this.openedLine() === line.id;
  }
  protected toggle(line: WealthLineDto): void {
    this.openedLine.update(current => (current === line.id ? null : line.id));
  }
  protected readonly fund = computed(() => {
    const line = this.group().lines.find(item => item.id === this.openedLine());
    const etf = line && this.etfs.all().find(item => item.isin === line.isin);
    if (!line || !etf) return null;
    const quantity = heldQuantity(this.transactions.all(), line.envelopeId, etf.isin);
    return {
      isin: etf.isin,
      accountId: line.envelopeId,
      quantity: quantity > 0 ? formatQuantity(quantity) : null,
      price: quantity > 0 ? line.value / quantity : null,
      averagePrice: quantity > 0 && line.unrealisedGain !== null ? (line.value - line.unrealisedGain) / quantity : null,
      ter: etf.ter > 0 ? etf.ter : null,
      quoted: !etf.valuation,
    };
  });

  protected readonly euro = this.money.euro;
  protected readonly cents = this.money.cents;
  protected readonly signed = this.money.signed;
  protected readonly percent = this.money.percent;
  protected readonly tone = this.money.tone;
  protected readonly yearlyFee = (ter: number): string => formatPercentRaw(ter, 2);
}
