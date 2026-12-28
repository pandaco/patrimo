import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AppIconComponent, PrivacyService } from '@patrimo/ui';
import { NavigationEntry } from '../navigation';
import { UserMenuComponent } from '../user-menu/user-menu.component';

/** Deux gestes de tous les jours : cacher les montants, ajouter. Le reste est sous le nom de l'utilisateur. */
@Component({
  selector: 'app-topbar',
  standalone: true,
  imports: [AppIconComponent, RouterLink, UserMenuComponent],
  templateUrl: './topbar.component.html',
  styleUrl: './topbar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TopbarComponent {
  /** Page du menu à laquelle revenir, quand on est descendu d'un niveau. */
  readonly parent = input<NavigationEntry | null>(null);
  readonly newTransaction = output<void>();

  protected readonly privacy = inject(PrivacyService);
}
