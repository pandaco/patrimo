import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { LoaderComponent } from '@patrimo/ui';

/** Au-delà, l'attente mérite une explication. */
const SLOW_AFTER_MS = 4000;

/** Premier chargement de l'accueil : la forme de la page, et une phrase qui dit ce qui se passe. */
@Component({
  selector: 'app-home-loading',
  standalone: true,
  imports: [LoaderComponent],
  template: `
    <section class="hero" aria-busy="true">
      <span class="total" aria-hidden="true"></span>
      <ui-loader [text]="slow()
        ? 'Encore quelques secondes, les cours mettent du temps à arriver…'
        : 'Récupération des comptes et des derniers cours…'" />
    </section>
    <section class="card" aria-hidden="true">
      @for (row of rows; track row) {
        <div class="row-ghost">
          <span class="skeleton tile"></span><span class="skeleton word"></span>
          <span class="skeleton amount"></span><span class="skeleton amount"></span>
        </div>
      }
    </section>
  `,
  styles: `
    :host { display: grid; gap: 14px; }
    .hero {
      display: grid; align-content: start; gap: 22px; min-height: 340px; padding: 34px 24px;
      border-radius: var(--r-lg); background: var(--brand-ink); color: #fff;
    }
    .total {
      width: 210px; height: 42px; border-radius: 10px; background: rgba(255, 255, 255, 0.2);
      animation: breathe 1.4s ease-in-out infinite;
    }
    @keyframes breathe { 50% { opacity: 0.45; } }
    .card { padding: 8px 20px; }
    .row-ghost { display: flex; align-items: center; gap: 12px; min-height: 62px; }
    .row-ghost + .row-ghost { border-top: 1px solid var(--rule-soft); }
    .tile { flex: none; width: 38px; height: 38px; border-radius: 10px; }
    .word { width: min(170px, 34%); height: 15px; margin-right: auto; }
    .amount { width: min(82px, 18%); height: 15px; }
    @media (max-width: 600px) { .hero { min-height: 270px; padding: 24px 16px; } }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomeLoadingComponent {
  protected readonly rows = [1, 2, 3, 4, 5];
  protected readonly slow = signal(false);

  constructor() {
    const timer = setTimeout(() => this.slow.set(true), SLOW_AFTER_MS);
    inject(DestroyRef).onDestroy(() => clearTimeout(timer));
  }
}
