import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AppIconComponent, formatPercentRaw } from '@patrimo/ui';
import { isComplete, roundShares, totalOf, withShare } from './targets';

export interface ShareRow {
  key: string;
  label: string;
  /** Valeur détenue aujourd'hui, pour situer la part actuelle. */
  held: number;
}

/** Des lignes à répartir jusqu'à 100 %, avec deux points de départ : ce qui est détenu, ou des parts égales. */
@Component({
  selector: 'app-share-editor',
  standalone: true,
  imports: [FormsModule, AppIconComponent],
  template: `
    @if (rows().length > 1) {
      <div class="starts">
        @if (total() > 0) { <button type="button" class="btn sm" (click)="sharesChange.emit(today())">Comme aujourd’hui</button> }
        <button type="button" class="btn sm" (click)="sharesChange.emit(equal())">À parts égales</button>
      </div>
    }
    <ul>
      @for (row of rows(); track row.key) {
        <li>
          <label [for]="'share-' + row.key">{{ row.label }} @if (total() > 0) { <small>{{ percent(row.held / total() * 100) }} aujourd’hui</small> }</label>
          <span class="input"><input type="number" inputmode="decimal" min="0" max="100" step="any" placeholder="0" [id]="'share-' + row.key"
            [ngModel]="shares()[row.key] || null" [ngModelOptions]="{ standalone: true }" (ngModelChange)="change(row.key, $event)" /> %</span>
          @if (removable()) {
            <button type="button" class="btn icon ghost" (click)="removed.emit(row.key)" [attr.aria-label]="'Retirer ' + row.label"><app-ico name="close" /></button>
          }
        </li>
      }
    </ul>
    @if (rows().length > 0) {
      <p role="status" [class.off]="!complete()">{{ message() }}</p>
    }
  `,
  styles: `
    :host { display: grid; gap: 12px; }
    .starts { display: flex; flex-wrap: wrap; gap: 8px; }
    ul { margin: 0; padding: 0; list-style: none; }
    li { display: flex; align-items: center; gap: 12px; padding: 10px 0; border-top: 1px solid var(--rule-soft); }
    label { flex: 1; min-width: 0; font-weight: 500; overflow-wrap: anywhere; }
    small { display: block; font-size: 13px; font-weight: 400; color: var(--ink-3); }
    .input { display: flex; align-items: center; gap: 8px; color: var(--ink-3); }
    input {
      width: 92px; min-height: 44px; padding: 0 12px; border: 1px solid var(--rule); border-radius: var(--r);
      background: var(--surface); color: var(--ink); font: inherit; font-size: 16px; text-align: right;
    }
    p { margin: 0; font-weight: 600; }
    .off { color: var(--warn); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShareEditorComponent {
  readonly rows = input.required<readonly ShareRow[]>();
  readonly shares = input.required<Readonly<Record<string, number>>>();
  readonly removable = input(false);
  readonly sharesChange = output<Record<string, number>>();
  readonly removed = output<string>();

  protected readonly total = computed(() => this.rows().reduce((sum, row) => sum + row.held, 0));
  protected readonly complete = computed(() => isComplete(this.shares()));
  protected readonly message = computed(() => {
    const total = Math.round(totalOf(this.shares()) * 100) / 100;
    if (this.complete()) return 'Total : 100 %';
    return total < 100 ? `Il manque ${this.percent(100 - total)}` : `${this.percent(total - 100)} de trop`;
  });

  private readonly keys = computed(() => this.rows().map(row => row.key));
  /** Une ligne à zéro reste affichée : elle garde sa clé. */
  private withEveryKey(shares: Record<string, number>): Record<string, number> {
    return Object.fromEntries(this.keys().map(key => [key, shares[key] ?? 0]));
  }
  protected today(): Record<string, number> {
    return this.withEveryKey(roundShares(Object.fromEntries(this.rows().map(row => [row.key, row.held]))));
  }
  protected equal(): Record<string, number> {
    return this.withEveryKey(roundShares(Object.fromEntries(this.keys().map(key => [key, 1]))));
  }
  protected change(key: string, share: number | null): void {
    this.sharesChange.emit(withShare(this.shares(), key, share));
  }

  protected readonly percent = (value: number): string => formatPercentRaw(value, Number.isInteger(Math.round(value * 100) / 100) || value >= 10 ? 0 : 1);
}
