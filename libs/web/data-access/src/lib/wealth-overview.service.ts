import { httpResource } from '@angular/common/http';
import { Injectable, computed, inject, linkedSignal } from '@angular/core';
import { WealthLineDto, WealthOverviewDto } from '@patrimo/contracts';
import { API_BASE_URL } from './api-base-url';
import { AuthService } from './auth.service';
import { reloadOnChange } from './data-change.service';
import { PeriodService } from './period.service';
import { safeValue } from './safe';

/** Tout ce que l'accueil affiche : une ligne par support détenu, additionnables entre elles. */
export function valuesByAccount(lines: readonly WealthLineDto[]): Map<string, number> {
  const values = new Map<string, number>();
  for (const line of lines) values.set(line.envelopeId, (values.get(line.envelopeId) ?? 0) + line.value);
  return values;
}

@Injectable({ providedIn: 'root' })
export class WealthOverviewService {
  private readonly baseUrl = inject(API_BASE_URL);
  private readonly auth = inject(AuthService);
  private readonly period = inject(PeriodService).period;

  private readonly resource = httpResource<WealthOverviewDto | null>(
    () => (this.auth.isAuthenticated()
      ? `${this.baseUrl}/performance/overview?period=${this.period()}`
      : undefined),
    { defaultValue: null },
  );

  private readonly latest = computed(() => safeValue(this.resource, null));

  /** Dernière réponse reçue : changer de période n'efface pas l'écran. `null` au premier chargement. */
  readonly overview = linkedSignal<{ next: WealthOverviewDto | null; signedIn: boolean }, WealthOverviewDto | null>({
    source: () => ({ next: this.latest(), signedIn: this.auth.isAuthenticated() }),
    // Déconnecté, plus rien ne doit rester en mémoire à l'écran.
    computation: ({ next, signedIn }, previous) => (signedIn ? next ?? previous?.value ?? null : null),
  }).asReadonly();

  readonly lines = computed<readonly WealthLineDto[]>(() => this.overview()?.lines ?? []);
  /** Le patrimoine affiché partout : chaque écran le lit ici, aucun ne le recalcule. */
  readonly total = computed(() => this.lines().reduce((sum, line) => sum + line.value, 0));
  readonly valueByAccount = computed(() => valuesByAccount(this.lines()));

  readonly loading = this.resource.isLoading;
  readonly error = this.resource.error;

  constructor() {
    reloadOnChange(this.resource);
  }

  reload(): void {
    this.resource.reload();
  }
}
