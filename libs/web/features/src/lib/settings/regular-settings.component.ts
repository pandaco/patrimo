import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ToastService } from '@patrimo/data-access';
import { RegularOperationsService } from '../regular/regular-operations.service';

/** Les opérations qui reviennent chaque mois, à préparer ou non. */
@Component({
  selector: 'app-regular-settings',
  standalone: true,
  template: `
    @if (series().length > 0) {
      <section class="card" data-testid="regular-settings">
        <h2>Chaque mois, prépare-moi…</h2>
        <ul>
          @for (item of series(); track item.key) {
            <li>
              <label>
                <input type="checkbox" role="switch" [checked]="item.prepared" (change)="change(item.key, $any($event.target).checked)" />
                <span>{{ item.title }}<small>{{ item.account }}</small></span>
              </label>
            </li>
          }
        </ul>
        <p>Rien n’est enregistré sans ton accord : tu confirmes depuis « À faire ».</p>
      </section>
    }
  `,
  styleUrl: './switches.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegularSettingsComponent {
  private readonly regular = inject(RegularOperationsService);
  private readonly toast = inject(ToastService);

  protected readonly series = computed(() => this.regular.all().map(series => ({
    key: series.key, title: this.regular.title(series), account: this.regular.accountLabel(series), prepared: this.regular.isPrepared(series),
  })));

  protected async change(key: string, prepared: boolean): Promise<void> {
    try {
      await this.regular.choose({ [key]: prepared });
    } catch {
      this.toast.error('Le changement n’a pas pu être enregistré. Réessaie.');
    }
  }
}
