import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AppIconComponent } from '@patrimo/ui';
import { NAVIGATION, NavigationEntry } from '../navigation';
import { UserMenuComponent } from '../user-menu/user-menu.component';

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [AppIconComponent, RouterLink, UserMenuComponent],
  templateUrl: './sidebar.component.html',
  styleUrl: './sidebar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarComponent {
  readonly section = input<NavigationEntry['id'] | null>(null);
  protected readonly navigation = NAVIGATION;
}
