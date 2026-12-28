import { Injectable, inject } from '@angular/core';
import { ExchangeRateService } from '@patrimo/data-access';
import { formatPercentRaw } from '@patrimo/ui';

export type Tone = 'gain' | 'loss' | 'flat';

/** Une seule façon d'écrire un montant, un gain ou un pourcentage à l'écran. */
@Injectable({ providedIn: 'root' })
export class MoneyService {
  private readonly exchangeRate = inject(ExchangeRateService);

  readonly euro = (amount: number): string => this.exchangeRate.format(amount, 0);
  readonly cents = (amount: number): string => this.exchangeRate.format(amount, 2);
  readonly signed = (amount: number): string => {
    const text = this.euro(Math.abs(amount));
    return Math.abs(amount) < 0.5 ? text : `${amount > 0 ? '+' : '−'}${text}`;
  };
  readonly percent = (value: number): string => {
    const text = formatPercentRaw(Math.abs(value), 1);
    return Math.abs(value) < 0.05 ? text : `${value > 0 ? '+' : '−'}${text}`;
  };
  /** Part d'un tout, sans signe. */
  readonly share = (value: number): string => (value > 0 && value < 1 ? '< 1 %' : formatPercentRaw(value, 0));
  readonly tone = (amount: number | null): Tone => {
    if (amount === null || Math.abs(amount) < 0.5) return 'flat';
    return amount > 0 ? 'gain' : 'loss';
  };
}
