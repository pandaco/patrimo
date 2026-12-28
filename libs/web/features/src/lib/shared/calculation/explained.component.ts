import { ChangeDetectionStrategy, Component } from '@angular/core';

/** Un chiffre qui s'explique : souligné de points, un clic montre son calcul. */
@Component({
  // Un vrai bouton, pour le clavier et les lecteurs d'écran.
  // eslint-disable-next-line @angular-eslint/component-selector
  selector: 'button[app-explained]',
  standalone: true,
  template: '<ng-content />',
  styles: `
    :host {
      position: relative; padding: 0; border: 0; border-radius: 4px; background: none; color: inherit; font: inherit; letter-spacing: inherit; text-align: inherit; cursor: pointer;
      text-decoration: underline dotted 1.5px color-mix(in srgb, currentColor 45%, transparent); text-underline-offset: 4px;
    }
    // Zone de toucher plus haute que le texte.
    :host::after { content: ''; position: absolute; inset: -8px -4px; }
    @media (hover: hover) and (pointer: fine) { :host(:hover) { text-decoration-color: currentColor; } }
  `,
  host: { type: 'button', title: 'Voir le calcul', 'aria-haspopup': 'dialog' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExplainedComponent {}
