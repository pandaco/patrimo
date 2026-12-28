import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { AccountContributions } from '@patrimo/contracts';
import { ExchangeRateService } from '@patrimo/data-access';
import { InfoComponent } from '@patrimo/ui';
import { CeilingBarComponent } from './ceiling-bar.component';
import { contributionRule } from './contribution-rule';

/** Ce que j'ai versé moi-même sur un compte, et ce que je peux encore y verser. */
@Component({
  selector: 'app-contributions',
  standalone: true,
  imports: [CeilingBarComponent, InfoComponent],
  template: `
    <h3>Tes versements @if (rule(); as text) { <ui-info [text]="text" /> }</h3>
    @if (ceiling(); as limit) {
      <p class="paid-in"><b>{{ euro(limit.used) }}</b> {{ limit.basis === 'balance' ? 'placés' : 'versés' }} sur {{ euro(limit.limit) }}</p>
      <app-ceiling-bar [ceiling]="limit" />
      <p class="detail">
        {{ room() }}
        @if (glyph() === 'peapme' && limit.sharedWith) { · avec ton {{ limit.sharedWith }} }
        @if (withdrawn(); as amount) { · {{ euro(amount) }} retirés }
      </p>
    } @else if (contributions().payments; as payments) {
      <p class="paid-in"><b>{{ euro(payments.paidIn) }}</b> versés</p>
      @if (withdrawn(); as amount) { <p class="detail">{{ euro(amount) }} retirés</p> }
    } @else {
      <p class="detail">Total inconnu : indique-le avec « Modifier ».</p>
    }
  `,
  styles: `
    :host { display: block; }
    h3 { display: flex; align-items: center; gap: 8px; margin: 0 0 4px; font-size: 14px; font-weight: 500; color: var(--ink-3); }
    p { margin: 0; }
    .paid-in { margin-bottom: 8px; font-size: 14.5px; b { font-size: 18px; letter-spacing: -0.01em; } }
    .detail { margin-top: 6px; font-size: 14px; color: var(--ink-3); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContributionsComponent {
  readonly glyph = input.required<string>();
  readonly contributions = input.required<AccountContributions>();

  private readonly exchangeRate = inject(ExchangeRateService);

  protected readonly ceiling = computed(() => this.contributions().ceiling);
  protected readonly rule = computed(() => contributionRule(this.glyph(), this.contributions()));
  protected readonly withdrawn = computed(() => this.contributions().payments?.withdrawn ?? 0);
  protected readonly room = computed(() => {
    const ceiling = this.ceiling();
    if (!ceiling) return '';
    if (ceiling.remaining > 0) return `Tu peux encore verser ${this.euro(ceiling.remaining)}`;
    const excess = ceiling.used - ceiling.limit;
    return ceiling.basis === 'payments' && excess >= 1 ? `Plafond dépassé de ${this.euro(excess)}` : 'Plafond atteint';
  });

  protected readonly euro = (amount: number): string => this.exchangeRate.format(amount, 0);
}
