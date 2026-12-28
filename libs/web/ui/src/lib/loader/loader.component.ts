import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Attente visible : un rond qui tourne et une phrase, annoncés aux lecteurs d'écran. */
@Component({
  selector: 'ui-loader',
  standalone: true,
  template: `<span class="spinner" aria-hidden="true"></span><span>{{ text() }}</span>`,
  styles: `
    :host { display: inline-flex; align-items: center; gap: 12px; font-size: 15px; font-weight: 500; }
    .spinner {
      flex: none; width: 20px; height: 20px;
      border: 2.5px solid color-mix(in srgb, currentColor 28%, transparent); border-top-color: currentColor; border-radius: 50%;
      animation: loader-turn 0.8s linear infinite;
    }
    @keyframes loader-turn { to { transform: rotate(1turn); } }
  `,
  host: { role: 'status' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoaderComponent {
  readonly text = input.required<string>();
}
