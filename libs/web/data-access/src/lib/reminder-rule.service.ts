import { HttpClient, httpResource } from '@angular/common/http';
import { Injectable, computed, inject } from '@angular/core';
import { ALERT_TYPES, AlertRuleDto, AlertType, UpdateAlertRuleDto } from '@patrimo/contracts';
import { firstValueFrom } from 'rxjs';
import { API_BASE_URL } from './api-base-url';
import { AuthService } from './auth.service';
import { safeValue } from './safe';

export interface ReminderRule {
  type: AlertType;
  enabled: boolean;
  threshold: number;
}

/** Seuils de départ. Seul un plafond en a un vrai : son remplissage, en %. */
const DEFAULT_THRESHOLDS: Record<AlertType, number> = { MONTHLY_INVESTMENT: 0, TAX_DEADLINE: 0, CEILING_NEAR: 80 };

/** Ce que l'utilisateur veut voir dans « À faire ». Tout est actif tant qu'il n'a rien coupé. */
@Injectable({ providedIn: 'root' })
export class ReminderRuleService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);
  private readonly auth = inject(AuthService);

  private readonly resource = httpResource<AlertRuleDto[]>(
    () => (this.auth.isAuthenticated() ? `${this.baseUrl}/alerts/rules` : undefined),
    { defaultValue: [] },
  );
  private readonly saved = computed(() => safeValue(this.resource, []));

  readonly loading = this.resource.isLoading;
  readonly rules = computed<Record<AlertType, ReminderRule>>(() => {
    const ruleOf = (type: AlertType): ReminderRule => {
      const saved = this.saved().find(rule => rule.type === type);
      return { type, enabled: saved?.enabled ?? true, threshold: saved?.threshold ?? DEFAULT_THRESHOLDS[type] };
    };
    return Object.fromEntries(ALERT_TYPES.map(type => [type, ruleOf(type)])) as Record<AlertType, ReminderRule>;
  });

  async change(type: AlertType, patch: Pick<UpdateAlertRuleDto, 'enabled' | 'threshold'>): Promise<void> {
    const id = this.saved().find(rule => rule.type === type)?.id;
    await firstValueFrom(id
      ? this.http.patch<AlertRuleDto>(`${this.baseUrl}/alerts/rules/${id}`, patch)
      : this.http.post<AlertRuleDto>(`${this.baseUrl}/alerts/rules`, { ...this.rules()[type], channels: ['WEB'], ...patch }));
    this.resource.reload();
  }
}
