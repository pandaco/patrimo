import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Etf, EtfService, ToastService } from '@patrimo/data-access';
import { ASSET_TYPE_LABELS, AssetIconComponent, ConfirmService, EtfDialogComponent, formatPercentRaw } from '@patrimo/ui';

const DIALOG = { panelClass: 'transaction-dialog-panel', maxWidth: 'min(580px, calc(100vw - 24px))', width: '100%' };

/** Les fonds connus de Patrimo : les fonds détenus d'abord. */
@Component({
  selector: 'app-funds-settings',
  standalone: true,
  imports: [AssetIconComponent],
  template: `
    <section class="card" data-testid="funds">
      <ul>
        @for (etf of funds(); track etf.isin) {
          <li>
            <ui-asset-icon [type]="etf.assetType" />
            <span class="name"><b>{{ etf.name }}</b><small>{{ labels[etf.assetType] }} · {{ etf.ticker || etf.isin }}@if (etf.qty > 0) { · détenu }</small></span>
            <span class="fees" [class.missing]="!(etf.ter > 0)">{{ etf.ter > 0 ? percent(etf.ter) + ' par an' : 'Frais à compléter' }}</span>
            <button type="button" class="btn sm" (click)="edit(etf)" [attr.aria-label]="'Modifier ' + etf.name">Modifier</button>
            @if (etf.qty > 0) { <span></span> }
            @else { <button type="button" class="btn sm ghost danger" (click)="remove(etf)" [attr.aria-label]="'Supprimer ' + etf.name">Supprimer</button> }
          </li>
        } @empty { <li>{{ loading() ? 'Chargement…' : 'Aucun fonds pour le moment.' }}</li> }
      </ul>
      <button type="button" class="btn" (click)="add()">+ Ajouter un fonds</button>
    </section>
  `,
  styles: `
    .card { max-width: 860px; }
    ul { margin: 0 0 14px; padding: 0; list-style: none; }
    li { display: grid; grid-template-columns: auto minmax(0, 1fr) 130px 84px 96px; align-items: center; gap: 14px; padding: 12px 0; border-bottom: 1px solid var(--rule-soft); }
    .name { min-width: 0; overflow-wrap: anywhere; b { font-weight: 600; } small { display: block; font-size: 13px; color: var(--ink-3); } }
    .fees { font-size: 14px; color: var(--ink-3); text-align: right; &.missing { color: var(--warn); } }
    @media (max-width: 700px) {
      li { grid-template-columns: auto minmax(0, 1fr) auto; }
      .fees { grid-column: 2; text-align: left; }
      .btn { min-height: 44px; }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FundsSettingsComponent {
  private readonly etfs = inject(EtfService);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);
  private readonly confirmation = inject(ConfirmService);

  protected readonly labels = ASSET_TYPE_LABELS;
  protected readonly loading = this.etfs.loading;
  protected readonly percent = (ter: number): string => formatPercentRaw(ter, 2);
  protected readonly funds = computed(() => [...this.etfs.all()].sort((a, b) =>
    Number(b.qty > 0) - Number(a.qty > 0) || a.name.localeCompare(b.name)));

  protected add(): void {
    this.dialog.open(EtfDialogComponent, DIALOG);
  }
  protected edit(etf: Etf): void {
    this.dialog.open(EtfDialogComponent, { ...DIALOG, data: { etf } });
  }
  protected async remove(etf: Etf): Promise<void> {
    if (!await this.confirmation.ask({ title: 'Supprimer ce fonds ?', text: etf.name, action: 'Supprimer' })) return;
    try {
      await this.etfs.remove(etf.isin);
      this.toast.success('Fonds supprimé.');
    } catch (error) {
      const used = error instanceof HttpErrorResponse && error.status === 409;
      this.toast.error(used ? 'Ce fonds a des opérations : les supprimer d’abord.' : 'Le fonds n’a pas pu être supprimé. Réessayer.');
    }
  }
}
