import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { ContributionCeiling } from '@patrimo/contracts';

/** Part du plafond déjà utilisée. Jamais en vert ni en rouge : ce n'est ni un gain ni une perte. */
@Component({
  selector: 'app-ceiling-bar',
  standalone: true,
  template: `<div class="track" role="img" [attr.aria-label]="label()"><span [style.width.%]="percent()"></span></div>`,
  styles: `
    :host { display: block; }
    .track { height: var(--bar-height, 8px); border-radius: 999px; background: var(--brand-soft); overflow: hidden; }
    span { display: block; min-width: 3px; height: 100%; border-radius: inherit; background: var(--brand); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CeilingBarComponent {
  readonly ceiling = input.required<ContributionCeiling>();

  protected readonly percent = computed(() => Math.min(100, (this.ceiling().used / this.ceiling().limit) * 100));
  protected readonly label = computed(() => `${Math.round(this.percent())} % du plafond`);
}
