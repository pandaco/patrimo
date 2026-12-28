import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { CalculationStep } from './calculation';

/** Une addition posée : ce qu'on ajoute, ce qu'on enlève, la réponse. */
@Component({
  selector: 'app-calculation-steps',
  standalone: true,
  template: `
    <dl>
      @for (step of steps(); track $index) {
        <div [class]="step.kind ?? ''"><dt>{{ step.label }} @if (step.detail) { <small>{{ step.detail }}</small> }</dt><dd>{{ step.amount }}</dd></div>
      }
    </dl>
  `,
  styles: `
    dl { margin: 0; }
    div { display: flex; align-items: baseline; justify-content: space-between; gap: 16px; padding: 10px 0; border-top: 1px solid var(--rule-soft); font-size: 15px; }
    dt { min-width: 0; color: var(--ink-2); overflow-wrap: anywhere; }
    small { display: block; font-size: 14px; font-weight: 400; color: var(--ink-3); }
    dd { flex-shrink: 0; margin: 0; font-variant-numeric: tabular-nums; }
    .sum { dt { color: var(--ink); } dd { font-weight: 600; } }
    .total { border-top-color: var(--rule); font-size: 16px; font-weight: 700; dt { color: var(--ink); } }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CalculationStepsComponent {
  readonly steps = input.required<readonly CalculationStep[]>();
}
