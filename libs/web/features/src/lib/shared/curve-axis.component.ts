import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { curveTicks, pointDate } from './curve-time';

/** Repères de temps sous une courbe : heures ou jours sur une période courte, sinon le début et aujourd'hui. */
@Component({
  selector: 'app-curve-axis',
  standalone: true,
  template: `
    @if (ticks().length > 1) {
      <div class="ticks">
        @for (tick of ticks(); track tick.left) { <span [style.left.%]="tick.left">{{ tick.text }}</span> }
      </div>
    } @else {
      <div class="ends"><span>{{ start() }}</span><span>Aujourd’hui</span></div>
    }
  `,
  styles: `
    :host { display: block; padding-top: 6px; font-size: 12.5px; }
    .ends { display: flex; justify-content: space-between; }
    .ticks { position: relative; height: 1.5em; }
    .ticks span { position: absolute; transform: translateX(-50%); white-space: nowrap; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
})
export class CurveAxisComponent {
  readonly labels = input.required<string[]>();

  protected readonly ticks = computed(() => curveTicks(this.labels()));
  protected readonly start = computed(() => pointDate(this.labels(), 0));
}
