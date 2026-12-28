import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';

const WIDTH = 1000;
const HEIGHT = 220;
const PADDING = 14;

const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });

/** Deux gains cumulés sur la même échelle : le mien, et celui du même argent dans l'indice. */
@Component({
  selector: 'app-comparison-curve',
  standalone: true,
  template: `
    <div class="plot" role="img" [attr.aria-label]="description()"
         (pointermove)="follow($event)" (pointerdown)="follow($event)" (pointerleave)="hovered.set(null)">
      <svg [attr.viewBox]="'0 0 ' + width + ' ' + height" preserveAspectRatio="none" aria-hidden="true">
        <line class="zero" x1="0" [attr.x2]="width" [attr.y1]="y(0)" [attr.y2]="y(0)" />
        @if (benchmark(); as series) { <path class="benchmark" [attr.d]="path(series)" /> }
        <path class="mine" [attr.d]="path(mine())" />
      </svg>
      @if (hover(); as h) {
        <span class="cross" [style.left.%]="h.left"></span>
        <span class="dot mine" [style.left.%]="h.left" [style.top.%]="h.mineTop"></span>
        @if (h.benchmarkTop !== null) { <span class="dot benchmark" [style.left.%]="h.left" [style.top.%]="h.benchmarkTop"></span> }
        <span class="tip" [style.left.%]="h.left" [class.start]="h.left < 20" [class.end]="h.left > 80">
          <small>{{ h.date }}</small>
          <span>Tes fonds <b>{{ format()(h.mine) }}</b></span>
          @if (h.benchmark !== null) { <span>{{ benchmarkName() }} <b>{{ format()(h.benchmark) }}</b></span> }
        </span>
      }
    </div>
    <div class="ends" aria-hidden="true"><span>{{ start() }}</span><span>Aujourd’hui</span></div>
  `,
  styles: `
    :host { display: block; }
    .plot { position: relative; height: 220px; touch-action: pan-y; }
    svg { display: block; width: 100%; height: 100%; }
    path { fill: none; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
    path.mine { stroke: var(--brand); stroke-width: 2.5; }
    path.benchmark { stroke: var(--ink-3); stroke-width: 2; stroke-dasharray: 6 4; }
    .zero { stroke: var(--rule); vector-effect: non-scaling-stroke; }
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
    .ends { display: flex; justify-content: space-between; padding-top: 6px; font-size: 12.5px; color: var(--ink-3); }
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

  private readonly bounds = computed(() => {
    const values = [0, ...this.mine(), ...(this.benchmark() ?? [])];
    const low = Math.min(...values);
    return { low, span: Math.max(...values) - low || 1 };
  });

  protected y(gain: number): number {
    const { low, span } = this.bounds();
    return PADDING + (1 - (gain - low) / span) * (HEIGHT - 2 * PADDING);
  }

  protected path(series: number[]): string {
    const step = WIDTH / Math.max(1, series.length - 1);
    return series.map((gain, i) => `${i ? 'L' : 'M'}${(i * step).toFixed(1)} ${this.y(gain).toFixed(1)}`).join('');
  }

  protected readonly start = computed(() => (this.labels()[0] ? day(this.labels()[0]) : ''));
  protected readonly description = computed(() => {
    const benchmark = this.benchmark()?.at(-1);
    return `Depuis le ${this.start()}, tes fonds : ${this.format()(this.mine().at(-1) ?? 0)}`
      + (benchmark === undefined ? '' : `, ${this.benchmarkName()} : ${this.format()(benchmark)}`);
  });

  protected readonly hover = computed(() => {
    const index = this.hovered();
    if (index === null || this.mine()[index] === undefined) return null;
    const benchmark = this.benchmark()?.[index] ?? null;
    return {
      left: (index / Math.max(1, this.mine().length - 1)) * 100,
      mine: this.mine()[index],
      mineTop: (this.y(this.mine()[index]) / HEIGHT) * 100,
      benchmark,
      benchmarkTop: benchmark === null ? null : (this.y(benchmark) / HEIGHT) * 100,
      date: day(this.labels()[index]),
    };
  });

  protected follow(event: PointerEvent): void {
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    this.hovered.set(Math.round(ratio * (this.mine().length - 1)));
  }
}
