import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { AppIconComponent, GModeBadgeComponent, KeyboardShortcutService, ToastComponent } from '@patrimo/ui';
import { NAVIGATION, parentOf, sectionOf } from './navigation';
import { SidebarComponent } from './sidebar/sidebar.component';
import { TopbarComponent } from './topbar/topbar.component';

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [RouterOutlet, RouterLink, SidebarComponent, TopbarComponent, GModeBadgeComponent, AppIconComponent, ToastComponent],
  templateUrl: './shell.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellComponent {
  private readonly router = inject(Router);
  protected readonly keyboardShortcuts = inject(KeyboardShortcutService);

  private readonly currentUrl = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map(event => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  protected readonly navigation = NAVIGATION;
  protected readonly section = computed(() => sectionOf(this.currentUrl()));
  protected readonly parent = computed(() => parentOf(this.currentUrl()));

  protected onNewTransaction(): void { this.keyboardShortcuts.openTx(); }
  protected onOpenShortcuts(): void  { this.keyboardShortcuts.openShortcuts(); }
}
