import { httpResource } from '@angular/common/http';
import { Injectable, computed, inject, linkedSignal } from '@angular/core';
import { FeesYtdDto, MarketComparisonDto } from '@patrimo/contracts';
import { API_BASE_URL } from './api-base-url';
import { AuthService } from './auth.service';
import { reloadOnChange } from './data-change.service';
import { PeriodService } from './period.service';
import { safeValue } from './safe';

const NO_FEES: FeesYtdDto = { brokerageYtd: 0, terDragYtd: 0, totalYtd: 0, byEtf: [] };

/** Ce que l'accueil ne montre pas : la comparaison avec un indice et le coût des fonds. */
@Injectable({ providedIn: 'root' })
export class PerformanceService {
  private readonly baseUrl = inject(API_BASE_URL);
  private readonly auth = inject(AuthService);
  private readonly period = inject(PeriodService).period;

  private readonly comparisonResource = httpResource<MarketComparisonDto | null>(
    () => (this.auth.isAuthenticated() ? `${this.baseUrl}/performance/comparison?period=${this.period()}` : undefined),
    { defaultValue: null },
  );
  private readonly latestComparison = computed(() => safeValue(this.comparisonResource, null));

  /** Dernière comparaison reçue : changer de période n'efface pas la courbe. */
  readonly comparison = linkedSignal<MarketComparisonDto | null, MarketComparisonDto | null>({
    source: this.latestComparison,
    computation: (next, previous) => next ?? previous?.value ?? null,
  }).asReadonly();
  readonly comparisonLoading = this.comparisonResource.isLoading;
  readonly comparisonError = this.comparisonResource.error;

  private readonly feesResource = httpResource<FeesYtdDto>(
    () => (this.auth.isAuthenticated() ? `${this.baseUrl}/performance/fees` : undefined),
    { defaultValue: NO_FEES },
  );
  readonly fees = computed(() => safeValue(this.feesResource, NO_FEES));

  constructor() {
    reloadOnChange(this.comparisonResource);
    reloadOnChange(this.feesResource);
  }
}
