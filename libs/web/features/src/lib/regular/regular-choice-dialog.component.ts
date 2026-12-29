import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MatDialogRef } from '@angular/material/dialog';
import { ToastService } from '@patrimo/data-access';
import { AppIconComponent } from '@patrimo/ui';
import { MoneyService } from '../shared/money.service';
import { RegularSeries } from './regular-operations';
import { RegularOperationsService } from './regular-operations.service';

/** « Ça revient chaque mois. Patrimo peut la préparer. » : posée une seule fois par opération. */
@Component({
  selector: 'app-regular-choice-dialog',
  standalone: true,
  imports: [AppIconComponent],
  template: `
    <div class="modal regular" role="dialog" aria-modal="true" aria-labelledby="regular-title" data-testid="regular-choice">
      <header>
        <h2 id="regular-title">Ça revient chaque mois</h2>
        <button type="button" class="btn icon ghost" (click)="close()" aria-label="Fermer"><app-ico name="close" /></button>
      </header>
      <p class="hint">Patrimo peut les préparer : il ne resterait qu’à confirmer. Décocher celles à saisir à la main.</p>
      <ul>
        @for (series of all; track series.key) {
          <li>
            <label class="pick">
              <input type="checkbox" [checked]="chosen().has(series.key)" (change)="toggle(series.key)" />
              <span><b>{{ regular.title(series) }}</b><small>{{ detail(series) }}</small></span>
            </label>
          </li>
        }
      </ul>
      <footer>
        <span class="hint">Modifiable à tout moment dans Réglages.</span>
        <button type="button" class="btn primary" [disabled]="saving()" (click)="save()" data-testid="regular-choice-save">Valider</button>
      </footer>
    </div>
  `,
  styleUrl: './regular-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegularChoiceDialogComponent {
  private readonly dialogRef = inject(MatDialogRef<RegularChoiceDialogComponent>);
  private readonly money = inject(MoneyService);
  private readonly toast = inject(ToastService);
  protected readonly regular = inject(RegularOperationsService);

  /** La liste du moment de l'ouverture : elle ne bouge plus sous les yeux. */
  protected readonly all = this.regular.unanswered();
  protected readonly chosen = signal<ReadonlySet<string>>(new Set(this.all.map(series => series.key)));
  protected readonly saving = signal(false);

  protected detail(series: RegularSeries): string {
    const amount = series.type === 'INTEREST' ? 'montant à saisir'
      : series.wholeShares !== null ? `${series.wholeShares} part${series.wholeShares > 1 ? 's' : ''}` : this.money.cents(series.amount);
    return `${this.regular.accountLabel(series)}, vers le ${series.day === 1 ? '1er' : series.day}, ${amount}`;
  }

  protected toggle(key: string): void {
    const chosen = new Set(this.chosen());
    if (!chosen.delete(key)) chosen.add(key);
    this.chosen.set(chosen);
  }

  protected close(): void {
    this.dialogRef.close();
  }

  protected async save(): Promise<void> {
    if (this.saving()) return;
    this.saving.set(true);
    try {
      await this.regular.choose(Object.fromEntries(this.all.map(series => [series.key, this.chosen().has(series.key)])));
      this.toast.success(this.chosen().size > 0 ? 'C’est noté. Elles apparaîtront dans « À faire » le jour venu.' : 'C’est noté.');
      this.close();
    } catch {
      this.toast.error('Le choix n’a pas pu être enregistré. Réessayer.');
    } finally {
      this.saving.set(false);
    }
  }
}
