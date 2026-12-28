import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CreateGoalDto, GoalDto } from '@patrimo/contracts';
import { EnvelopeService, ExchangeRateService, GoalService, ToastService, WealthOverviewService } from '@patrimo/data-access';
import { BarComponent, ConfirmService, InfoComponent } from '@patrimo/ui';
import { FutureComponent } from './future.component';
import { GoalProgress, GoalStatus, goalProgress } from './goal-progress';

interface Draft {
  name: string;
  targetAmount: string;
  targetDate: string;
  monthlyContribution: string;
  envelopeIds: string[];
}

const EMPTY_DRAFT: Draft = { name: '', targetAmount: '', targetDate: '', monthlyContribution: '', envelopeIds: [] };

const STATUS_LABELS: Record<GoalStatus, string> = {
  reached: 'Atteint',
  'on-track': 'En bonne voie',
  late: 'En retard',
  estimated: 'Estimé',
  'no-pace': 'Sans rythme d\'épargne',
};

interface GoalCard {
  goal: GoalDto;
  current: number;
  progress: GoalProgress;
  scope: string;
}

/** The goals of the user, each measured against the envelopes it is attached to. */
@Component({
  selector: 'app-goals',
  standalone: true,
  imports: [BarComponent, FutureComponent, InfoComponent],
  templateUrl: './goals.component.html',
  styleUrl: './goals.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GoalsComponent {
  private readonly goalService = inject(GoalService);
  private readonly envelopeService = inject(EnvelopeService);
  private readonly overview = inject(WealthOverviewService);
  private readonly exchangeRateService = inject(ExchangeRateService);
  private readonly toasts = inject(ToastService);
  private readonly confirmation = inject(ConfirmService);

  protected readonly envelopes = this.envelopeService.all;
  protected readonly loading = this.goalService.loading;

  protected readonly draft = signal<Draft>({ ...EMPTY_DRAFT });
  protected readonly editingId = signal<string | null>(null);
  protected readonly formOpen = signal(false);
  protected readonly saving = signal(false);

  protected readonly cards = computed<GoalCard[]>(() => {
    const today = new Date();
    const values = this.overview.valueByAccount();
    const envelopes = this.envelopes();
    return this.goalService.all().map(goal => {
      const linked = envelopes.filter(envelope => goal.envelopeIds.includes(envelope.id));
      const current = linked.length > 0 ? linked.reduce((sum, envelope) => sum + (values.get(envelope.id) ?? 0), 0) : this.overview.total();
      return {
        goal,
        current,
        progress: goalProgress(goal, current, today),
        scope: linked.length > 0 ? linked.map(envelope => envelope.label).join(', ') : 'Tout le patrimoine',
      };
    });
  });

  protected readonly formatEuro = (n: number, d = 0): string => this.exchangeRateService.format(n, d);
  protected statusLabel(status: GoalStatus): string { return STATUS_LABELS[status]; }

  protected monthLabel(month: string): string {
    const [year, number] = month.split('-').map(Number);
    return new Date(Date.UTC(year, number - 1, 1)).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  }

  protected openNew(): void {
    this.editingId.set(null);
    this.draft.set({ ...EMPTY_DRAFT });
    this.formOpen.set(true);
  }

  protected openEdit(goal: GoalDto): void {
    this.editingId.set(goal.id);
    this.draft.set({
      name: goal.name,
      targetAmount: String(goal.targetAmount),
      targetDate: goal.targetDate ?? '',
      monthlyContribution: goal.monthlyContribution ? String(goal.monthlyContribution) : '',
      envelopeIds: [...goal.envelopeIds],
    });
    this.formOpen.set(true);
  }

  protected closeForm(): void {
    this.formOpen.set(false);
    this.editingId.set(null);
  }

  protected setField(field: 'name' | 'targetAmount' | 'targetDate' | 'monthlyContribution', event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.draft.update(current => ({ ...current, [field]: value }));
  }

  protected toggleEnvelope(id: string): void {
    this.draft.update(current => ({
      ...current,
      envelopeIds: current.envelopeIds.includes(id) ? current.envelopeIds.filter(x => x !== id) : [...current.envelopeIds, id],
    }));
  }

  protected readonly canSave = computed(() => {
    const draft = this.draft();
    return draft.name.trim().length > 0 && Number(draft.targetAmount) >= 1;
  });

  protected async save(): Promise<void> {
    if (!this.canSave() || this.saving()) return;
    const draft = this.draft();
    const input: CreateGoalDto = {
      name: draft.name.trim(),
      targetAmount: Number(draft.targetAmount),
      targetDate: draft.targetDate || null,
      envelopeIds: draft.envelopeIds,
      monthlyContribution: Number(draft.monthlyContribution) || 0,
    };
    this.saving.set(true);
    try {
      const id = this.editingId();
      if (id) await this.goalService.update(id, input);
      else await this.goalService.create(input);
      this.toasts.success(id ? 'Objectif mis à jour' : 'Objectif ajouté');
      this.closeForm();
    } catch (error) {
      this.toasts.error(error instanceof Error ? error.message : 'Enregistrement impossible');
    } finally {
      this.saving.set(false);
    }
  }

  protected async remove(goal: GoalDto): Promise<void> {
    if (!await this.confirmation.ask({ title: 'Supprimer cet objectif ?', text: goal.name, action: 'Supprimer' })) return;
    try {
      await this.goalService.remove(goal.id);
      this.toasts.success('Objectif supprimé');
    } catch (error) {
      this.toasts.error(error instanceof Error ? error.message : 'Suppression impossible');
    }
  }
}
