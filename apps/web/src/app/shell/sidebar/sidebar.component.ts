import { ChangeDetectionStrategy, Component, HostListener, inject, input, output, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService, UserService } from '@patrimo/data-access';
import { AppIconComponent } from '@patrimo/ui';
import { NAVIGATION, NavigationEntry } from '../navigation';

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [RouterLink, AppIconComponent],
  templateUrl: './sidebar.component.html',
  styleUrl: './sidebar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarComponent {
  readonly section = input<NavigationEntry['id'] | null>(null);
  readonly openShortcuts = output<void>();

  private readonly auth   = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly navigation = NAVIGATION;
  protected readonly user = inject(UserService).currentUser;
  protected readonly menuOpen = signal(false);

  protected toggleMenu(event: Event): void {
    event.stopPropagation();
    this.menuOpen.set(!this.menuOpen());
  }

  @HostListener('document:click')
  @HostListener('document:keydown.escape')
  closeMenu(): void {
    this.menuOpen.set(false);
  }

  protected async logout(): Promise<void> {
    await this.auth.logout();
    this.router.navigateByUrl('/login');
  }
}
