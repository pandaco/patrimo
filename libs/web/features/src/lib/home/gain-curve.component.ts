import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';

const WIDTH = 1000;
const HEIGHT = 170;
const PADDING = 12;

const day = (iso: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', options);

/** Courbe du gain cumulé, départ à zéro. Une seule série : la couleur vient de l'écran qui l'accueille. */
@Component({
  selector: 'app-gain-curve',
  standalone: true,
  template: `
    @if (points().length > 1) {
      <div class="plot" role="img" [attr.aria-label]="description()"
           (pointermove)="follow($event)" (pointerdown)="follow($event)" (pointerleave)="hovered.set(null)">
        <svg [attr.viewBox]="'0 0 ' + width + ' ' + height" preserveAspectRatio="none" aria-hidden="true">
          <path class="area" [attr.d]="area()" />
          <line class="zero" x1="0" [attr.x2]="width" [attr.y1]="zero()" [attr.y2]="zero()" />
          <path class="line" [attr.d]="line()" />
        </svg>
        @if (hover(); as h) {
          <span class="cross" [style.left.%]="h.left"></span>
          <span class="dot" [style.left.%]="h.left" [style.top.%]="h.top"></span>
          <span class="tip" [style.left.%]="h.left" [class.start]="h.left < 15" [class.end]="h.left > 85">
            {{ h.date }} <b>{{ format()(h.gain) }}</b>
          </span>
        }
      </div>
      <div class="ends" aria-hidden="true"><span>{{ start() }}</span><span>Aujourd’hui</span></div>
    }
  `,
  styles: `
    :host { display: block; }
    .plot { position: relative; height: var(--curve-height, 170px); touch-action: pan-y; }
    svg { display: block; width: 100%; height: 100%; }
    .line { fill: none; stroke: currentColor; stroke-width: 2.5; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
    .area { fill: currentColor; opacity: 0.12; }
    .zero { stroke: currentColor; opacity: 0.35; stroke-dasharray: 4 5; vector-effect: non-scaling-stroke; }
    .cross { position: absolute; inset: 0 auto 0; width: 1px; background: currentColor; opacity: 0.5; }
    .dot {
      position: absolute; width: 11px; height: 11px; margin: -5.5px 0 0 -5.5px; border-radius: 50%;
      background: currentColor; box-shadow: 0 0 0 2px var(--curve-surface, var(--surface));
    }
    .tip {
      position: absolute; top: 0; z-index: 2; transform: translateX(-50%);
      padding: 6px 10px; border-radius: 8px; background: var(--ink); color: #fff;
      font-size: 13px; white-space: nowrap; pointer-events: none;
      b { margin-left: 6px; font-weight: 600; }
      &.start { transform: none; }
      &.end { transform: translateX(-100%); }
    }
    .ends { display: flex; justify-content: space-between; padding: 6px 0 0; font-size: 12.5px; opacity: 0.85; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GainCurveComponent {
  readonly labels = input.required<string[]>();
  readonly series = input.required<number[]>();
  readonly format = input.required<(gain: number) => string>();

  protected readonly width = WIDTH;
  protected readonly height = HEIGHT;
  protected readonly hovered = signal<number | null>(null);

  private readonly scale = computed(() => {
    const low = Math.min(0, ...this.series());
    const high = Math.max(0, ...this.series());
    const span = high - low || 1;
    return (gain: number) => PADDING + (1 - (gain - low) / span) * (HEIGHT - 2 * PADDING);
  });

  protected readonly points = computed(() => {
    const series = this.series();
    const y = this.scale();
    return series.map((gain, i) => ({ x: (i / Math.max(1, series.length - 1)) * WIDTH, y: y(gain) }));
  });
  protected readonly zero = computed(() => this.scale()(0));
  protected readonly line = computed(() =>
    this.points().map((point, i) => `${i ? 'L' : 'M'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(''));
  protected readonly area = computed(() => `${this.line()}L${WIDTH} ${this.zero()}L0 ${this.zero()}Z`);

  protected readonly start = computed(() => this.labels()[0] ? day(this.labels()[0], { day: 'numeric', month: 'short', year: 'numeric' }) : '');
  protected readonly description = computed(() =>
    `Gain depuis le ${this.start()} : ${this.format()(this.series().at(-1) ?? 0)}`);

  protected readonly hover = computed(() => {
    const index = this.hovered();
    const point = index === null ? undefined : this.points()[index];
    if (index === null || !point) return null;
    return {
      left: (point.x / WIDTH) * 100,
      top: (point.y / HEIGHT) * 100,
      gain: this.series()[index],
      date: day(this.labels()[index], { day: 'numeric', month: 'short', year: 'numeric' }),
    };
  });

  protected follow(event: PointerEvent): void {
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    this.hovered.set(Math.round(ratio * (this.series().length - 1)));
  }
}
