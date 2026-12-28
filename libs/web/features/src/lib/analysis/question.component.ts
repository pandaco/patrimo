import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

/** Une question et sa réponse en une phrase, toujours lisibles ; le détail s'ouvre au clic. */
@Component({
  selector: 'app-question',
  standalone: true,
  template: `
    <section class="card">
      <h2>
        <button type="button" [attr.aria-expanded]="opened()" [attr.aria-controls]="name() + '-detail'" (click)="opened.set(!opened())">
          <span class="title">{{ title() }}</span>
          <span class="answer"><ng-content select="[answer]" /></span>
        </button>
      </h2>
      @if (opened()) { <div class="detail" [id]="name() + '-detail'"><ng-content /></div> }
    </section>
  `,
  styles: `
    .card { padding: 0; min-width: 0; }
    h2 { margin: 0; font: inherit; }
    button {
      position: relative; display: grid; gap: 4px; width: 100%; padding: 16px 56px 16px 20px;
      border: 0; border-radius: var(--r-lg); background: none; color: inherit; font: inherit; text-align: left; cursor: pointer;
      &::after {
        content: ''; position: absolute; right: 24px; top: calc(50% - 7px); width: 9px; height: 9px;
        border: solid var(--ink-3); border-width: 0 2px 2px 0; transform: rotate(45deg); transition: transform 160ms var(--ease-out);
      }
      &[aria-expanded='true']::after { transform: translateY(5px) rotate(225deg); }
    }
    .title { font-size: 15px; color: var(--ink-3); }
    .answer { font-size: 17px; line-height: 1.4; color: var(--ink); letter-spacing: -0.01em; }
    .detail { display: grid; gap: 14px; min-width: 0; padding: 2px 20px 20px; }
    @media (hover: hover) and (pointer: fine) { button:hover .title { color: var(--ink); } }
    @media (max-width: 600px) { button { padding: 14px 46px 14px 16px; &::after { right: 18px; } } .detail { padding: 2px 16px 16px; } }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuestionComponent {
  /** Pour relier la question à son détail. */
  readonly name = input.required<string>();
  readonly title = input.required<string>();
  readonly opened = model(false);
}
