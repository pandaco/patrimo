import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '@patrimo/data-access';
import { LoaderComponent } from '@patrimo/ui';

@Component({
  selector: 'app-auth-callback',
  standalone: true,
  imports: [LoaderComponent],
  template: `<ui-loader text="Connexion en cours…" />`,
  styles: `:host { display: grid; place-items: center; min-height: 100vh; color: var(--brand-ink); }`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuthCallbackComponent implements OnInit {
  private readonly auth   = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route  = inject(ActivatedRoute);

  async ngOnInit(): Promise<void> {
    await this.auth.loadCurrentUser();
    const redirect = this.route.snapshot.queryParamMap.get('redirect') ?? '/dashboard';
    const target = this.auth.isAuthenticated() ? redirect : '/login';
    this.router.navigateByUrl(target, { replaceUrl: true });
  }
}
