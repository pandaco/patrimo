import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { CurveAxisComponent } from '../shared/curve-axis.component';
import { curveFrame, curveScale, pointDate } from '../shared/curve-time';

const WIDTH = 1000;
const HEIGHT = 220;
const PADDING = 14;
/** Avec les montants écrits au-dessus et au-dessous des courbes. */
const LABELLED_PADDING = 28;

/** Deux gains cumulés sur la même échelle : le mien, et celui du même argent dans l'indice. */
@Component({
  selector: 'app-comparison-curve',
  standalone: true,
  imports: [CurveAxisComponent],
  template: `
    <div class="plot" role="img" [attr.aria-label]="description()"
         (pointermove)="follow($event)" (pointerdown)="follow($event)" (pointerleave)="hovered.set(null)">
      <svg [attr.viewBox]="'0 0 ' + width + ' ' + height" preserveAspectRatio="none" aria-hidden="true">
        @if (!frame().zoomed) { <line class="zero" x1="0" [attr.x2]="width" [attr.y1]="y()(0)" [attr.y2]="y()(0)" /> }
        @if (shownBenchmark(); as series) { <path class="benchmark" [attr.d]="path(series)" /> }
        <path class="mine" [attr.d]="path(shownMine())" />
      </svg>
      @if (frame().zoomed) {
        <span class="bound high">{{ format()(frame().high) }}</span>
        <span class="bound low">{{ format()(frame().low) }}</span>
      }
      @if (hover(); as h) {
        <span class="cross" [style.left.%]="h.left"></span>
        <span class="dot mine" [style.left.%]="h.left" [style.top.%]="h.mineTop"></span>
        @if (h.benchmarkTop !== null) { <span class="dot benchmark" [style.left.%]="h.left" [style.top.%]="h.benchmarkTop"></span> }
        <span class="tip" [style.left.%]="h.left" [class.start]="h.left < 20" [class.end]="h.left > 80">
          <small>{{ h.date }}</small>
          <span>Fonds détenus <b>{{ format()(h.mine) }}</b></span>
          @if (h.benchmark !== null) { <span>{{ benchmarkName() }} <b>{{ format()(h.benchmark) }}</b></span> }
        </span>
      }
    </div>
    <app-curve-axis [labels]="shownLabels()" />
  `,
  styles: `
    :host { display: block; }
    .plot { position: relative; height: 220px; touch-action: pan-y; }
    svg { display: block; width: 100%; height: 100%; }
    path { fill: none; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
    path.mine { stroke: var(--brand); stroke-width: 2.5; }
    path.benchmark { stroke: var(--ink-3); stroke-width: 2; stroke-dasharray: 6 4; }
    .zero { stroke: var(--rule); vector-effect: non-scaling-stroke; }
    .bound { position: absolute; left: 0; font-size: 12.5px; line-height: 1; color: var(--ink-3); pointer-events: none; &.high { top: 4px; } &.low { bottom: 4px; } }
    .cross { position: absolute; inset: 0 auto 0; width: 1px; background: var(--ink-4); }
    .dot {
      position: absolute; width: 11px; height: 11px; margin: -5.5px 0 0 -5.5px; border-radius: 50%;
      box-shadow: 0 0 0 2px var(--surface);
      &.mine { background: var(--brand); }
      &.benchmark { background: var(--ink-3); }
    }
    .tip {
      position: absolute; top: 0; z-index: 2; transform: translateX(-50%); display: grid; gap: 2px;
      padding: 8px 12px; border-radius: 8px; background: var(--ink); color: #fff;
      font-size: 13px; white-space: nowrap; pointer-events: none;
      > span { display: flex; justify-content: space-between; gap: 14px; }
      b { font-weight: 600; }
      small { opacity: 0.8; }
      &.start { transform: none; }
      &.end { transform: translateX(-100%); }
    }
    app-curve-axis { color: var(--ink-3); }
    @media (max-width: 600px) { .plot { height: 170px; } }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComparisonCurveComponent {
  readonly labels = input.required<string[]>();
  readonly mine = input.required<number[]>();
  readonly benchmark = input.required<number[] | null>();
  readonly benchmarkName = input.required<string>();
  readonly format = input.required<(gain: number) => string>();

  protected readonly width = WIDTH;
  protected readonly height = HEIGHT;
  protected readonly hovered = signal<number | null>(null);

  protected readonly frame = computed(() => curveFrame(this.labels(), this.mine(), this.benchmark() ?? []));
  protected readonly shownLabels = computed(() => this.labels().slice(this.frame().from));
  protected readonly shownMine = computed(() => this.mine().slice(this.frame().from));
  protected readonly shownBenchmark = computed(() => this.benchmark()?.slice(this.frame().from) ?? null);
  protected readonly y = computed(() => curveScale(this.frame(), HEIGHT, this.frame().zoomed ? LABELLED_PADDING : PADDING));

  protected path(series: number[]): string {
    const step = WIDTH / Math.max(1, series.length - 1);
    return series.map((gain, i) => `${i ? 'L' : 'M'}${(i * step).toFixed(1)} ${this.y()(gain).toFixed(1)}`).join('');
  }

  protected readonly description = computed(() => {
    const benchmark = this.benchmark()?.at(-1);
    return `Depuis le ${pointDate(this.labels(), 0)}, fonds détenus : ${this.format()(this.mine().at(-1) ?? 0)}`
      + (benchmark === undefined ? '' : `, ${this.benchmarkName()} : ${this.format()(benchmark)}`);
  });

  protected readonly hover = computed(() => {
    const index = this.hovered();
    const series = this.shownMine();
    if (index === null || series[index] === undefined) return null;
    const benchmark = this.shownBenchmark()?.[index] ?? null;
    return {
      left: (index / Math.max(1, series.length - 1)) * 100,
      mine: series[index],
      mineTop: (this.y()(series[index]) / HEIGHT) * 100,
      benchmark,
      benchmarkTop: benchmark === null ? null : (this.y()(benchmark) / HEIGHT) * 100,
      date: pointDate(this.shownLabels(), index),
    };
  });

  protected follow(event: PointerEvent): void {
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    this.hovered.set(Math.round(ratio * (this.shownMine().length - 1)));
  }
}
