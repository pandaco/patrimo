import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { AssetTypeDto } from '@patrimo/contracts';
import { AppIconComponent } from '../icons/app-icon.component';

/** Pastille colorée d'un type d'actif. Le nom du type l'accompagne toujours. */
@Component({
  selector: 'ui-asset-icon',
  standalone: true,
  imports: [AppIconComponent],
  template: `<app-ico [name]="type()" />`,
  host: { '[style.background]': "'var(--asset-' + type() + ')'", 'aria-hidden': 'true' },
  styles: `
    :host {
      display: inline-grid; place-items: center; flex-shrink: 0;
      width: 38px; height: 38px; border-radius: 11px;
      color: #fff; font-size: 20px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssetIconComponent {
  readonly type = input.required<AssetTypeDto>();
}
