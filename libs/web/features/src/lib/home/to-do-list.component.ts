import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { AppIconComponent } from '@patrimo/ui';
import { ToDo } from './to-do';

/** Le bloc « À faire » : une ligne, un bouton. */
@Component({
  selector: 'app-to-do-list',
  standalone: true,
  imports: [AppIconComponent],
  template: `
    <section class="card" aria-labelledby="to-do-title" data-testid="to-do">
      <h2 id="to-do-title">À faire</h2>
      <ul>
        @for (item of items(); track item.id) {
          <li>
            <span class="ico" aria-hidden="true"><app-ico [name]="item.icon" /></span>
            <div class="what"><b>{{ item.text }}</b><small>{{ item.detail }}</small></div>
            <span class="actions">
              <button type="button" class="btn ghost" (click)="later.emit(item)" title="Revient dans une semaine" [attr.aria-label]="'Plus tard : ' + item.text">Plus tard</button>
              <button type="button" class="btn" (click)="follow.emit(item)">{{ item.button }}</button>
            </span>
          </li>
        }
      </ul>
    </section>
  `,
  styles: `
    .card { padding: 16px 20px 8px; }
    h2 { margin: 0 0 4px; font-size: 17px; font-weight: 600; letter-spacing: -0.02em; }
    ul { margin: 0; padding: 0; list-style: none; }
    li { display: flex; align-items: center; gap: 14px; padding: 12px 0; border-top: 1px solid var(--rule-soft); }
    li:first-child { border-top: 0; }
    .ico { display: inline-grid; flex: none; place-items: center; width: 38px; height: 38px; border-radius: 10px; background: var(--brand-soft); color: var(--brand-ink); font-size: 19px; }
    .what { flex: 1; min-width: 0; }
    b { display: block; font-size: 15px; font-weight: 600; }
    small { display: block; margin-top: 2px; font-size: 13.5px; color: var(--ink-3); }
    .actions { display: flex; flex: none; gap: 6px; }
    .ghost { color: var(--ink-3); }
    @media (max-width: 600px) {
      .card { padding-inline: 16px; }
      li { flex-wrap: wrap; gap: 10px 12px; }
      .what { flex-basis: calc(100% - 50px); }
      .actions { width: 100%; padding-left: 50px; justify-content: space-between; flex-direction: row-reverse; }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToDoListComponent {
  readonly items = input.required<ToDo[]>();
  readonly follow = output<ToDo>();
  readonly later = output<ToDo>();
}
