import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TipDirective } from './tip.directive';

/** Rond « i » : l'explication s'ouvre au survol, au clavier ou au toucher. */
@Component({
  selector: 'ui-info',
  standalone: true,
  imports: [TipDirective],
  template: `<button type="button" data-tip [attr.data-tip]="text()" [attr.aria-label]="'Explication : ' + text()">i</button>`,
  styles: `
    :host { display: inline-flex; vertical-align: middle; }
    button {
      position: relative;
      width: 18px; height: 18px; padding: 0;
      border: 1.5px solid currentColor; border-radius: 50%;
      background: none; color: inherit; opacity: 0.8;
      font: 700 11px/1 var(--font-sans);
      text-decoration: none; cursor: help;
      // Zone de toucher plus grande que le rond.
      &::after { content: ''; position: absolute; inset: -11px; }
      &:hover, &:focus-visible { opacity: 1; }
      &:focus-visible { border-radius: 50%; }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InfoComponent {
  readonly text = input.required<string>();
}
