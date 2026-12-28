import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AccountContributions, AssetTypeDto, WealthLineDto } from '@patrimo/contracts';
import { Envelope, ExchangeRateService } from '@patrimo/data-access';
import { AppIconComponent, AssetIconComponent, EnvGlyphComponent, InfoComponent, formatPercentRaw } from '@patrimo/ui';
import { ContributionsComponent } from '../tax/contributions.component';
import { envelopeTax, formatDate } from '../tax/envelope-tax';
import { HouseholdService } from '../tax/household.service';
import { Household, TaxPosition } from '../tax/tax-position';
import { GainCurveComponent } from './gain-curve.component';
import { WealthGroup } from './wealth-groups';

/** Détail d'un type d'actif ou d'un compte, à droite de l'accueil sans le quitter. */
@Component({
  selector: 'app-holding-panel',
  standalone: true,
  imports: [RouterLink, AppIconComponent, AssetIconComponent, ContributionsComponent, EnvGlyphComponent, GainCurveComponent, InfoComponent],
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
  readonly closed = output<void>();
  readonly edit = output<void>();
  readonly updateValue = output<void>();

  private readonly exchangeRate = inject(ExchangeRateService);
  private readonly householdService = inject(HouseholdService);
  protected readonly household = this.householdService.household;

  protected readonly lines = computed(() => [...this.group().lines].sort((a, b) => b.value - a.value));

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

  /** Gain depuis l'achat des titres encore détenus. Un compte montre plutôt son gain depuis l'ouverture. */
  protected readonly unrealised = computed(() => {
    if ((this.account()?.contributions.gain ?? null) !== null) return null;
    const known = this.group().lines.filter(line => line.unrealisedGain !== null && line.value > 0);
    return known.length > 0 ? known.reduce((sum, line) => sum + (line.unrealisedGain ?? 0), 0) : null;
  });

  protected readonly tax = computed(() => {
    const account = this.account();
    return account ? envelopeTax(account) : null;
  });
  protected readonly nextDate = computed(() => {
    const milestone = this.tax()?.milestone;
    return milestone && !milestone.reached ? formatDate(milestone.date) : null;
  });
  /** Un PEA de moins de 5 ans se ferme au premier retrait : l'avertissement reste toujours visible. */
  protected readonly closesPlan = computed(() =>
    ['pea', 'peapme'].includes(this.account()?.glyph ?? '') && this.nextDate() !== null);
  /** Une valeur sans cours se met à jour à la main. */
  protected readonly manualValue = computed(() =>
    this.account() !== null && this.group().lines.some(line =>
      line.assetType === 'private-equity' || (line.isin === null && line.assetType !== 'cash')));

  protected setHousehold(value: string): void {
    this.householdService.set(value as Household);
  }

  protected subtitle(line: WealthLineDto): string {
    if (line.value <= 0) return 'Vendu';
    return this.account() ? '' : this.accountLabels().get(line.envelopeId) ?? '';
  }

  protected readonly euro = (amount: number): string => this.exchangeRate.format(amount, 0);
  protected readonly signed = (amount: number): string =>
    Math.abs(amount) < 0.5 ? this.euro(0) : `${amount > 0 ? '+' : '−'}${this.euro(Math.abs(amount))}`;
  protected readonly percent = (value: number): string =>
    `${value > 0 ? '+' : value < 0 ? '−' : ''}${formatPercentRaw(Math.abs(value), 1)}`;
  protected tone(amount: number | null): 'gain' | 'loss' | 'flat' {
    if (amount === null || Math.abs(amount) < 0.5) return 'flat';
    return amount > 0 ? 'gain' : 'loss';
  }
}
