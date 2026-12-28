import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { EnvelopeService, TransactionService, WealthOverviewService } from '@patrimo/data-access';
import { InfoComponent, formatPercentRaw } from '@patrimo/ui';
import { MoneyService } from '../shared/money.service';
import { envelopeTax, formatDate } from '../tax/envelope-tax';
import { HouseholdService } from '../tax/household.service';
import { withdrawalAccount } from '../tax/tax-position';
import {
  Household, LIFE_INSURANCE_ALLOWANCE, TaxPart, allowanceOf, isLifeInsurance, isPea, simulateWithdrawal, spreadWithdrawal, withoutIncomeTax,
} from '../tax/withdrawal';

const DAYS_PER_YEAR = 365.25;
const DEFAULT_AMOUNT = 2000;
/** Hypothèse de départ pour un retrait plus tard, modifiable à l'écran. */
const DEFAULT_GROWTH = { pea: 5, lifeInsurance: 3 };

/** Combien je reçois si je retire de l'argent d'un PEA ou d'une assurance vie, et comment l'impôt se calcule. */
@Component({
  selector: 'app-withdrawal',
  standalone: true,
  imports: [FormsModule, RouterLink, InfoComponent],
  templateUrl: './withdrawal.component.html',
  styleUrl: './withdrawal.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WithdrawalComponent {
  private readonly envelopes = inject(EnvelopeService);
  private readonly transactions = inject(TransactionService);
  private readonly overview = inject(WealthOverviewService);
  private readonly householdService = inject(HouseholdService);
  private readonly route = inject(ActivatedRoute);
  private readonly query = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  protected readonly money = inject(MoneyService);
  protected readonly household = this.householdService.household;

  protected readonly loading = computed(() =>
    this.envelopes.loading() || this.transactions.loading() || (this.overview.overview() === null && !this.overview.error()));

  // --- La question : combien, d'où, quand
  protected readonly amount = signal<number | null>(DEFAULT_AMOUNT);
  protected readonly accounts = computed(() => {
    const values = this.overview.valueByAccount();
    return this.envelopes.all()
      .filter(account => isPea(account.glyph) || isLifeInsurance(account.glyph))
      .map(account => ({ ...account, value: values.get(account.id) ?? 0 }))
      .sort((a, b) => b.value - a.value);
  });
  protected readonly accountId = linkedSignal<string>(() => {
    const asked = this.query().get('account');
    const accounts = this.accounts();
    return (accounts.find(account => account.id === asked) ?? accounts[0])?.id ?? '';
  });
  protected readonly account = computed(() => this.accounts().find(account => account.id === this.accountId()) ?? null);
  protected readonly lifeInsurance = computed(() => isLifeInsurance(this.account()?.glyph ?? ''));

  /** Date à partir de laquelle l'impôt baisse, `null` quand elle est passée. */
  private readonly milestone = computed(() => {
    const account = this.account();
    const milestone = account ? envelopeTax(account)?.milestone : null;
    return milestone && !milestone.reached ? milestone : null;
  });
  protected readonly milestoneDate = computed(() => {
    const milestone = this.milestone();
    return milestone ? formatDate(milestone.date) : null;
  });
  private readonly laterFor = signal<string | null>(null);
  /** Simuler après cette date plutôt qu'aujourd'hui. Changer de compte ramène à aujourd'hui. */
  protected readonly later = computed(() => this.milestone() !== null && this.laterFor() === this.accountId());
  protected readonly growth = linkedSignal<number | null>(() =>
    this.lifeInsurance() ? DEFAULT_GROWTH.lifeInsurance : DEFAULT_GROWTH.pea);

  // --- Le compte le jour du retrait
  private readonly basis = computed(() => {
    const account = this.account();
    if (!account) return null;
    const operations = this.transactions.all().filter(operation => operation.envelope === account.id);
    const today = withdrawalAccount(account, operations, this.household());
    const milestone = this.milestone();
    if (!today || !milestone || !this.later()) return today;
    const growth = 1 + Math.max(0, this.growth() ?? 0) / 100;
    return { ...today, matured: true, value: today.value * growth ** (milestone.daysLeft / DAYS_PER_YEAR) };
  });

  // --- La réponse
  protected readonly result = computed(() => {
    const basis = this.basis();
    if (!basis) return null;
    const withdrawal = simulateWithdrawal(basis, this.amount() ?? 0);
    if (withdrawal.gross <= 0) return null;
    const width = (part: number) => (part / withdrawal.gross) * 100;
    return {
      ...withdrawal,
      value: basis.value,
      contributed: basis.contributed,
      limited: !withdrawal.closesPlan && (this.amount() ?? 0) > basis.value,
      taxShare: width(withdrawal.tax),
      bar: { contributions: width(withdrawal.contributions), gain: width(Math.max(0, withdrawal.gain - withdrawal.tax)), tax: width(withdrawal.tax) },
      /** Fonds euros : les prélèvements sociaux ont été pris au fil des années. */
      socialPaid: !basis.socialDue && withdrawal.gain > 0,
      exempt: basis.matured && isPea(basis.glyph),
    };
  });

  // --- L'abattement annuel de l'assurance vie
  protected readonly allowance = computed(() => {
    const basis = this.basis();
    const result = this.result();
    if (!basis || !result || allowanceOf(basis) === 0) return null;
    const total = allowanceOf(basis);
    return {
      total,
      used: result.allowanceUsed,
      progress: (result.allowanceUsed / total) * 100,
      limit: withoutIncomeTax(basis),
      whole: withoutIncomeTax(basis) >= basis.value,
      spread: spreadWithdrawal(basis, this.amount() ?? 0),
    };
  });
  protected readonly yearlyAllowance = computed(() => LIFE_INSURANCE_ALLOWANCE[this.household()]);

  protected showLater(later: boolean): void {
    this.laterFor.set(later ? this.accountId() : null);
  }

  protected setHousehold(household: Household): void {
    this.householdService.set(household);
  }

  protected taxLabel(part: TaxPart): string {
    return part.kind === 'social' ? 'Prélèvements sociaux' : 'Impôt sur le revenu';
  }

  protected readonly rate = (value: number): string => formatPercentRaw(value, 1);
  protected readonly share = (value: number): string => formatPercentRaw(value * 100, 2);
}
