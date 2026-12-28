import { Injectable, computed, inject } from '@angular/core';
import { EnvelopeService, EtfService, PreferencesService, TransactionService } from '@patrimo/data-access';
import { PostponedService } from '../shared/postponed.service';
import { Occurrence, RegularSeries, dueOccurrences, pendingThisMonth, regularSeries } from './regular-operations';

/** Plus long que les mois où une opération manquée est encore proposée. */
const SKIPPED_DAYS = 200;

/** Les opérations qui reviennent chaque mois, et ce que l'utilisateur a décidé pour chacune. */
@Injectable({ providedIn: 'root' })
export class RegularOperationsService {
  private readonly envelopes = inject(EnvelopeService);
  private readonly etfs = inject(EtfService);
  private readonly transactions = inject(TransactionService);
  private readonly preferences = inject(PreferencesService);
  private readonly postponed = inject(PostponedService);

  private readonly choices = computed(() => this.preferences.current().regularOperations ?? {});
  readonly all = computed(() => {
    const accounts = new Set(this.envelopes.all().map(account => account.id));
    return regularSeries(this.transactions.all()).filter(series => accounts.has(series.accountId));
  });
  /** Reconnues, mais sans réponse encore. */
  readonly unanswered = computed(() => this.all().filter(series => this.choices()[series.key] === undefined));
  private readonly accepted = computed(() => this.all().filter(series => this.isPrepared(series)));
  readonly due = computed(() => this.accepted().flatMap(series => dueOccurrences(series)).filter(item => !this.postponed.isPostponed(item.id)));

  /** Préparées, mais pas encore notées ce mois-ci. */
  readonly upcoming = computed(() => this.accepted().filter(series => {
    const id = pendingThisMonth(series);
    return id !== null && !this.postponed.isPostponed(id);
  }));

  isPrepared(series: RegularSeries): boolean {
    return this.choices()[series.key] === true;
  }

  async choose(answers: Readonly<Record<string, boolean>>): Promise<void> {
    await this.preferences.update({ regularOperations: { ...this.choices(), ...answers } });
  }

  /** Elle n'a pas eu lieu ce mois-là : ne plus la proposer, sans arrêter les suivantes. */
  skip(occurrence: Occurrence): void {
    this.postponed.postpone(occurrence.id, SKIPPED_DAYS);
  }

  fundName({ isin }: RegularSeries): string {
    return this.etfs.all().find(etf => etf.isin === isin)?.name ?? isin ?? '';
  }
  accountLabel({ accountId }: RegularSeries): string {
    return this.envelopes.all().find(account => account.id === accountId)?.label ?? '';
  }
  /** « Achat de MSCI ACWI », « Versement », « Intérêts ». */
  title(series: RegularSeries): string {
    if (series.type === 'BUY') return `Achat de ${this.fundName(series)}`;
    return series.type === 'DEPOSIT' ? 'Versement' : 'Intérêts';
  }
  /** Le plus court qui suffise dans une liste : le fonds, ou « intérêts CTO ». */
  shortTitle(series: RegularSeries): string {
    return series.type === 'BUY' ? this.fundName(series) : `${series.type === 'DEPOSIT' ? 'versement' : 'intérêts'} ${this.accountLabel(series)}`;
  }
}
