import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { PERIOD_OPTIONS, PeriodService } from '@patrimo/data-access';

/** Choix de la période, partagé par tous les écrans qui montrent un gain. */
@Component({
  selector: 'app-period-picker',
  standalone: true,
  template: `
    <div role="group" aria-label="Période">
      @for (option of periods; track option.id) {
        <button type="button" [attr.aria-pressed]="period() === option.id" [title]="option.caption"
                (click)="select(option.id)">{{ option.label }}</button>
      }
    </div>
  `,
  styles: `
    div {
      display: grid; grid-template-columns: repeat(11, 1fr); gap: 4px;
      padding: 5px; border: 1px solid var(--rule-soft); border-radius: 14px; background: var(--surface);
    }
    button {
      min-height: 40px; padding: 0; border: 0; border-radius: var(--r);
      background: none; color: var(--ink-3); font-size: 14.5px; font-weight: 500; cursor: pointer;
      &[aria-pressed='true'] { background: var(--brand); color: #fff; }
    }
    @media (hover: hover) and (pointer: fine) {
      button:not([aria-pressed='true']):hover { background: var(--paper); }
    }
    // Onze périodes au toucher : deux rangées, toutes visibles.
    @media (max-width: 600px) {
      div { grid-template-columns: repeat(6, 1fr); }
      button { min-height: 44px; }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PeriodPickerComponent {
  private readonly periodService = inject(PeriodService);
  protected readonly periods = PERIOD_OPTIONS;
  protected readonly period = this.periodService.period;
  protected readonly select = this.periodService.set.bind(this.periodService);
}
