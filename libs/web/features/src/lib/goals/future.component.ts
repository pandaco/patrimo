import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PreferencesService, WealthOverviewService } from '@patrimo/data-access';
import { InfoComponent } from '@patrimo/ui';
import { MoneyService } from '../shared/money.service';
import { computeProjection } from './projection';

const MARGIN = 2;

/** Ce que pourrait devenir le patrimoine : une hypothèse, avec sa fourchette. */
@Component({
  selector: 'app-future',
  standalone: true,
  imports: [FormsModule, InfoComponent],
  template: `
    <section class="card" data-testid="future">
      <h2>Et plus tard ? <ui-info text="Un calcul simple : le même versement chaque mois et le même rendement chaque année. La réalité varie, et l’inflation n’est pas comptée." /></h2>
      <div class="inputs">
        <label>Chaque mois <span><input type="number" min="0" step="50" inputmode="decimal" [ngModel]="monthly()" (ngModelChange)="monthly.set($event)" /> €</span></label>
        <label>Pendant <span><input type="number" min="1" max="60" inputmode="numeric" [ngModel]="years()" (ngModelChange)="years.set($event)" /> ans</span></label>
        <label>Rendement par an <span><input type="number" min="0" max="15" step="0.5" inputmode="decimal" [ngModel]="rate()" (ngModelChange)="rate.set($event)" /> %</span></label>
      </div>
      @if (result(); as r) {
        <p class="answer">Tu aurais environ <b data-testid="future-value">{{ money.euro(r.value) }}</b></p>
        <p class="muted">Entre {{ money.euro(r.low) }} et {{ money.euro(r.high) }}, si le rendement est de {{ r.lowRate }} ou de {{ r.highRate }} % par an.</p>
        <ul>
          @for (step of r.steps; track step.year) {
            <li>
              <span>{{ step.label }}</span>
              <span class="track" aria-hidden="true"><span class="paid" [style.width.%]="step.paid"></span><span class="gain" [style.width.%]="step.gain"></span></span>
              <b>{{ money.euro(step.value) }}</b>
            </li>
          }
        </ul>
        <p class="legend muted"><span class="key paid" aria-hidden="true"></span>Ce que tu as aujourd’hui et verseras <span class="key gain" aria-hidden="true"></span>Ce que ça rapporterait</p>
      }
    </section>
  `,
  styles: `
    .card { display: grid; gap: 14px; margin-top: 16px; }
    h2 { display: flex; align-items: center; gap: 8px; margin: 0; font-size: 17px; font-weight: 600; letter-spacing: -0.02em; ui-info { color: var(--ink-3); font-weight: 400; } }
    p { margin: 0; }
    .inputs {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 14px;
      label { display: grid; gap: 6px; font-size: 14px; color: var(--ink-3); }
      span { display: flex; align-items: center; gap: 8px; }
      input { width: 100%; min-width: 0; min-height: 44px; padding: 0 12px; border: 1px solid var(--rule); border-radius: var(--r); background: var(--surface); color: var(--ink); font: inherit; font-size: 16px; }
    }
    .answer { font-size: 16px; color: var(--ink-2); b { font-size: 24px; color: var(--ink); letter-spacing: -0.02em; } }
    .muted { font-size: 14px; color: var(--ink-3); }
    ul { display: grid; gap: 10px; margin: 0; padding: 0; list-style: none; font-size: 14.5px; }
    li { display: grid; grid-template-columns: 90px minmax(0, 1fr) 110px; align-items: center; gap: 12px; b { text-align: right; font-weight: 600; } }
    .track { display: flex; gap: 2px; height: 14px; > span { border-radius: 3px; } }
    .paid { background: #A5A2F2; }
    .gain { background: var(--brand); }
    .legend { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .key { width: 12px; height: 12px; border-radius: 3px; &.gain { margin-left: 12px; } }
    @media (max-width: 600px) { li { grid-template-columns: 62px minmax(0, 1fr) 88px; } }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FutureComponent {
  private readonly preferences = inject(PreferencesService);
  private readonly overview = inject(WealthOverviewService);
  protected readonly money = inject(MoneyService);

  protected readonly monthly = linkedSignal<number | null>(() => this.preferences.current().monthlyTarget);
  protected readonly years = linkedSignal<number | null>(() => this.preferences.current().horizonYears || 20);
  protected readonly rate = signal<number | null>(5);

  protected readonly result = computed(() => {
    const years = Math.min(60, Math.max(0, Math.round(this.years() ?? 0)));
    const total = this.overview.total();
    if (years === 0 || total <= 0) return null;
    const rate = this.rate() ?? 0;
    const at = (annualRate: number) => computeProjection(total, Math.max(0, this.monthly() ?? 0), annualRate, years);
    const points = at(rate);
    const highest = points[years].value || 1;
    const lowRate = Math.max(0, rate - MARGIN);
    const highRate = rate + MARGIN;
    const steps = [...new Set([1, 2, 3, 4].map(quarter => Math.round((years * quarter) / 4)))].filter(year => year > 0);
    return {
      value: points[years].value, low: at(lowRate)[years].value, high: at(highRate)[years].value, lowRate, highRate,
      steps: steps.map(year => ({
        year,
        label: `Dans ${year} an${year > 1 ? 's' : ''}`,
        value: points[year].value,
        paid: (points[year].contributed / highest) * 100,
        gain: (Math.max(0, points[year].value - points[year].contributed) / highest) * 100,
      })),
    };
  });
}
