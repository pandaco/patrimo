import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService, EtfService, ToastService, UserService } from '@patrimo/data-access';
import { AppIconComponent, KeyboardShortcutService } from '@patrimo/ui';

/**
 * Ce qui sert de temps en temps : rechercher, actualiser les cours, réglages, aide.
 * Sous le nom dans le menu de gauche ; sous les initiales dans la barre du haut d'un téléphone.
 */
@Component({
  selector: 'app-user-menu',
  standalone: true,
  imports: [AppIconComponent, RouterLink],
  templateUrl: './user-menu.component.html',
  styleUrl: './user-menu.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.compact]': 'compact()',
    '(document:click)': 'open.set(false)',
    '(document:keydown.escape)': 'open.set(false)',
  },
})
export class UserMenuComponent {
  readonly compact = input(false);

  private readonly auth = inject(AuthService);
  private readonly etfs = inject(EtfService);
  private readonly keyboardShortcuts = inject(KeyboardShortcutService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  protected readonly user = inject(UserService).currentUser;
  protected readonly open = signal(false);
  protected readonly menuId = computed(() => (this.compact() ? 'user-menu-compact' : 'user-menu'));
  protected readonly refreshing = signal(false);

  protected toggle(event: Event): void {
    // Sans cela, le clic remonte au document et referme aussitôt le menu.
    event.stopPropagation();
    this.open.update(open => !open);
  }

  protected search(): void {
    this.keyboardShortcuts.openSearch();
  }

  protected shortcuts(): void {
    this.keyboardShortcuts.openShortcuts();
  }

  /** Le menu reste ouvert pendant l'attente : c'est lui qui montre que ça travaille. */
  protected async refresh(event: Event): Promise<void> {
    event.stopPropagation();
    if (this.refreshing()) return;
    this.refreshing.set(true);
    try {
      await this.etfs.forceRefresh();
      this.toast.success('Cours actualisés.');
    } catch {
      this.toast.error('L’actualisation a échoué. Réessayer.');
    } finally {
      this.refreshing.set(false);
      this.open.set(false);
    }
  }

  protected async logout(): Promise<void> {
    await this.auth.logout();
    void this.router.navigateByUrl('/login');
  }
}
