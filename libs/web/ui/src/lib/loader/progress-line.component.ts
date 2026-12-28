import { ChangeDetectionStrategy, Component } from '@angular/core';

/** Barre qui défile en haut d'un bloc pendant qu'il s'actualise. Le parent est en `position: relative`. */
@Component({
  selector: 'ui-progress-line',
  standalone: true,
  template: '',
  styles: `
    :host { position: absolute; inset: 0 0 auto; height: 4px; overflow: hidden; }
    :host::after {
      content: ''; position: absolute; inset: 0; width: 35%; border-radius: 2px; background: currentColor;
      animation: progress-slide 1.1s ease-in-out infinite;
    }
    @keyframes progress-slide { from { transform: translateX(-100%); } to { transform: translateX(290%); } }
  `,
  host: { 'aria-hidden': 'true' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgressLineComponent {}
