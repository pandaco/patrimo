import { ChangeDetectionStrategy, Component, Injectable, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';

export interface ConfirmQuestion {
  title: string;
  text?: string;
  /** Verbe du bouton : « Supprimer ». */
  action: string;
}

/** Une question avant un geste définitif. */
@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  template: `
    <div class="modal question" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" data-testid="confirm-dialog">
      <h2 id="confirm-title">{{ question.title }}</h2>
      @if (question.text) { <p>{{ question.text }}</p> }
      <footer>
        <button type="button" class="btn" (click)="close(false)">Annuler</button>
        <button type="button" class="btn danger" (click)="close(true)" data-testid="confirm-yes">{{ question.action }}</button>
      </footer>
    </div>
  `,
  styles: `
    .question { padding: 22px 24px; }
    h2 { margin: 0 0 8px; font-size: 19px; letter-spacing: -0.02em; }
    p { margin: 0; color: var(--ink-3); overflow-wrap: anywhere; }
    footer { display: flex; justify-content: flex-end; gap: 8px; margin-top: 20px; .btn { min-height: 44px; } }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfirmDialogComponent {
  private readonly dialogRef = inject(MatDialogRef<ConfirmDialogComponent>);
  protected readonly question = inject<ConfirmQuestion>(MAT_DIALOG_DATA);

  protected close(accepted: boolean): void {
    this.dialogRef.close(accepted);
  }
}

@Injectable({ providedIn: 'root' })
export class ConfirmService {
  private readonly dialog = inject(MatDialog);

  /** Vrai seulement si la personne accepte ; fermer la fenêtre vaut un non. */
  async ask(question: ConfirmQuestion): Promise<boolean> {
    const closed = this.dialog.open(ConfirmDialogComponent, {
      data: question, panelClass: 'transaction-dialog-panel', maxWidth: 'min(440px, calc(100vw - 24px))', width: '100%',
    }).afterClosed();
    return (await firstValueFrom(closed)) === true;
  }
}
