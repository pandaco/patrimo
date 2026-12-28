import { ChangeDetectionStrategy, Component, Injectable, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { AppIconComponent } from '@patrimo/ui';
import { Calculation } from './calculation';
import { CalculationStepsComponent } from './calculation-steps.component';

/** « D'où vient ce chiffre ? » : le calcul, ligne par ligne. */
@Component({
  selector: 'app-calculation-dialog',
  standalone: true,
  imports: [AppIconComponent, CalculationStepsComponent],
  template: `
    <div class="modal calculation" role="dialog" aria-modal="true" aria-labelledby="calculation-title" data-testid="calculation">
      <header>
        <div>
          <h2 id="calculation-title">{{ calculation.title }}</h2>
          @if (calculation.subtitle) { <p class="muted">{{ calculation.subtitle }}</p> }
        </div>
        <button type="button" class="btn icon ghost" (click)="dialogRef.close()" aria-label="Fermer"><app-ico name="close" /></button>
      </header>
      @for (block of calculation.blocks; track $index) {
        <section>
          @if (block.title) { <h3>{{ block.title }}</h3> }
          <app-calculation-steps [steps]="block.steps" />
        </section>
      }
      @if (calculation.note) { <p class="muted" data-testid="calculation-note">{{ calculation.note }}</p> }
    </div>
  `,
  styles: `
    .calculation { display: grid; gap: 16px; padding: 20px 24px 24px; }
    header { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 0; border: 0; .btn { flex: none; width: 40px; height: 40px; margin: -6px -8px 0 0; font-size: 18px; } }
    h2 { margin: 0; font-size: 19px; letter-spacing: -0.02em; }
    h3 { margin: 0 0 6px; font-size: 14px; font-weight: 500; color: var(--ink-3); }
    p { margin: 0; }
    .muted { font-size: 14px; color: var(--ink-3); }
    @media (max-width: 600px) { .calculation { padding: 18px 16px 20px; } }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CalculationDialogComponent {
  protected readonly dialogRef = inject(MatDialogRef<CalculationDialogComponent>);
  protected readonly calculation = inject<Calculation>(MAT_DIALOG_DATA);
}

@Injectable({ providedIn: 'root' })
export class CalculationService {
  private readonly dialog = inject(MatDialog);

  show(calculation: Calculation | null): void {
    if (!calculation) return;
    this.dialog.open(CalculationDialogComponent, {
      data: calculation, panelClass: 'transaction-dialog-panel', maxWidth: 'min(480px, calc(100vw - 24px))', width: '100%', autoFocus: 'dialog',
    });
  }
}
