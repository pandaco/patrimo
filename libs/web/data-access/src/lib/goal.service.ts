import { HttpClient, httpResource } from '@angular/common/http';
import { Injectable, computed, inject } from '@angular/core';
import { CreateGoalDto, GoalDto, UpdateGoalDto } from '@patrimo/contracts';
import { firstValueFrom } from 'rxjs';
import { API_BASE_URL } from './api-base-url';
import { AuthService } from './auth.service';
import { safeValue } from './safe';

@Injectable({ providedIn: 'root' })
export class GoalService {
  private readonly http    = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);
  private readonly auth    = inject(AuthService);

  private readonly resource = httpResource<GoalDto[]>(
    () => (this.auth.isAuthenticated() ? `${this.baseUrl}/goals` : undefined),
    { defaultValue: [] },
  );

  readonly all     = computed(() => safeValue(this.resource, [] as GoalDto[]));
  readonly loading = this.resource.isLoading;
  readonly error   = this.resource.error;

  async create(input: CreateGoalDto): Promise<GoalDto> {
    const created = await firstValueFrom(this.http.post<GoalDto>(`${this.baseUrl}/goals`, input));
    this.resource.update(list => [...(list ?? []), created]);
    return created;
  }

  async update(id: string, input: UpdateGoalDto): Promise<GoalDto> {
    const updated = await firstValueFrom(this.http.patch<GoalDto>(`${this.baseUrl}/goals/${id}`, input));
    this.resource.update(list => (list ?? []).map(goal => (goal.id === id ? updated : goal)));
    return updated;
  }

  async remove(id: string): Promise<void> {
    await firstValueFrom(this.http.delete<void>(`${this.baseUrl}/goals/${id}`));
    this.resource.update(list => (list ?? []).filter(goal => goal.id !== id));
  }
}
