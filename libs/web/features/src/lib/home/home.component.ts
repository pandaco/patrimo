import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { AssetTypeDto, PerformancePeriod, WealthLineDto } from '@patrimo/contracts';
import {
  EnvelopeService, EtfService, ExchangeRateService, PERIOD_OPTIONS, PeriodService, PreferencesService,
  TransactionService, WealthOverviewService, contributionsByAccount,
} from '@patrimo/data-access';
import {
  AssetIconComponent, EntryDialogComponent, EnvGlyphComponent, EnvelopeDialogComponent, InfoComponent, ProgressLineComponent, formatPercentRaw,
} from '@patrimo/ui';
import { HouseholdService } from '../tax/household.service';
import { PaidInComponent } from '../tax/paid-in.component';
import { taxPosition } from '../tax/tax-position';
import { GainCurveComponent } from './gain-curve.component';
import { HoldingPanelComponent } from './holding-panel.component';
import { HomeLoadingComponent } from './home-loading.component';
import { HomeReminder, homeReminders } from './home-reminders';
import { WealthGroup, groupByAccount, groupByType, summarise } from './wealth-groups';

type Grouping = 'type' | 'account';

const GROUPING_KEY = 'patrimo:grouping';
const DIALOG = { panelClass: 'transaction-dialog-panel', maxWidth: 'min(580px, calc(100vw - 24px))', width: '100%' };

function storedGrouping(): Grouping {
  try {
    return localStorage.getItem(GROUPING_KEY) === 'account' ? 'account' : 'type';
  } catch {
    return 'type';
  }
}

/** Accueil : combien j'ai, combien j'ai gagné sur la période, et où. */
@Component({
  selector: 'app-home',
  standalone: true,
  imports: [AssetIconComponent, EnvGlyphComponent, GainCurveComponent, HoldingPanelComponent, HomeLoadingComponent, InfoComponent, PaidInComponent, ProgressLineComponent],
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'close()' },
})
export class HomeComponent {
  private readonly overviewService = inject(WealthOverviewService);
  private readonly periodService = inject(PeriodService);
  private readonly envelopes = inject(EnvelopeService);
  private readonly etfs = inject(EtfService);
  private readonly transactions = inject(TransactionService);
  private readonly preferences = inject(PreferencesService);
  private readonly exchangeRate = inject(ExchangeRateService);
  private readonly household = inject(HouseholdService).household;
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);

  protected readonly periods = PERIOD_OPTIONS;
  protected readonly period = this.periodService.period;
  protected readonly loading = this.overviewService.loading;

  private readonly overview = this.overviewService.overview;
  /** Période des montants affichés : pendant un chargement, ce sont encore ceux de la précédente. */
  protected readonly caption = computed(() => {
    const shown = this.overview()?.period ?? this.period();
    return PERIOD_OPTIONS.find(option => option.id === shown)?.caption ?? '';
  });
  /** L'actualisation a échoué alors que des montants plus anciens sont à l'écran. */
  protected readonly stale = computed(() => this.overview() !== null && !this.loading() && this.overviewService.error() !== undefined);
  protected readonly labels = computed(() => this.overview()?.labels ?? []);
  private readonly lines = computed<WealthLineDto[]>(() => this.overview()?.lines ?? []);
  protected readonly total = computed(() => summarise(this.lines()));

  protected readonly gainHelp = computed(() => {
    const unmeasured = this.total().unmeasured;
    return 'Ce que tes placements ont gagné ou perdu. Tes versements ne comptent pas comme un gain.'
      + (unmeasured >= 1 ? ` ${this.unmeasuredHelp(unmeasured)}` : '');
  });

  protected readonly state = computed<'loading' | 'error' | 'empty' | 'ready'>(() => {
    if (this.overview()) {
      if (this.envelopes.all().length > 0) return 'ready';
      // Les montants peuvent arriver avant les comptes : ne pas montrer un tableau vide.
      return this.envelopes.loading() ? 'loading' : 'empty';
    }
    return this.overviewService.error() ? 'error' : 'loading';
  });

  protected readonly grouping = signal<Grouping>(storedGrouping());

  /** Versements et fiscalité de chaque compte, sur la valeur affichée à l'écran. */
  private readonly accounts = computed(() => {
    const operations = this.transactions.all();
    const lines = this.lines();
    const valued = this.envelopes.all().map(envelope => ({
      ...envelope,
      value: lines.filter(line => line.envelopeId === envelope.id).reduce((sum, line) => sum + line.value, 0),
    }));
    const contributions = contributionsByAccount(valued, operations);
    return valued.map(envelope => ({
      ...envelope,
      contributions: contributions.get(envelope.id) ?? { payments: null, ceiling: null, gain: null },
      position: taxPosition(envelope, operations.filter(operation => operation.envelope === envelope.id), this.household()),
    }));
  });

  protected readonly rows = computed(() => {
    const grouping = this.grouping();
    const groups: WealthGroup[] = grouping === 'type'
      ? groupByType(this.lines())
      : groupByAccount(this.lines(), this.envelopes.all());
    const accounts = new Map(this.accounts().map(account => [account.id, account]));
    return groups.map(group => ({
      group,
      assetType: grouping === 'type' ? group.id as AssetTypeDto : null,
      account: accounts.get(group.id) ?? null,
    }));
  });

  private readonly selectedId = signal<string | null>(null);
  protected readonly selected = computed(() => this.rows().find(row => row.group.id === this.selectedId()) ?? null);

  protected readonly accountLabels = computed(() => new Map(this.envelopes.all().map(envelope => [envelope.id, envelope.label])));

  protected readonly reminders = computed(() => {
    if (!this.overview() || this.envelopes.loading() || this.transactions.loading()) return [];
    const valuationDates = new Map(this.etfs.all().flatMap(etf => etf.valuation ? [[etf.isin, etf.valuation.date] as const] : []));
    return homeReminders(this.accounts(), this.lines(), this.transactions.all(), valuationDates);
  });

  constructor() {
    // Première visite : l'accueil guidé, une fois les vraies préférences connues.
    effect(() => {
      if (this.state() === 'empty' && !this.preferences.loading() && !this.preferences.current().onboardingDone) {
        this.router.navigateByUrl('/welcome');
      }
    });
  }

  protected setPeriod(period: PerformancePeriod): void {
    this.periodService.set(period);
  }

  protected setGrouping(grouping: Grouping): void {
    this.grouping.set(grouping);
    this.selectedId.set(null);
    try {
      localStorage.setItem(GROUPING_KEY, grouping);
    } catch {
      // Le choix reste valable pour la session.
    }
  }

  protected toggle(id: string): void {
    this.selectedId.update(current => (current === id ? null : id));
  }

  protected close(): void {
    this.selectedId.set(null);
  }

  protected retry(): void {
    this.overviewService.reload();
  }

  protected addAccount(): void {
    this.dialog.open(EnvelopeDialogComponent, DIALOG);
  }

  protected editAccount(id: string): void {
    const envelope = this.envelopes.all().find(item => item.id === id);
    if (envelope) this.dialog.open(EnvelopeDialogComponent, { ...DIALOG, data: { envelope } });
  }

  protected updateValue(envelopeId: string): void {
    this.dialog.open(EntryDialogComponent, { ...DIALOG, data: { choice: 'value', envelopeId } });
  }

  protected follow(reminder: HomeReminder): void {
    if (!reminder.envelopeId) return;
    if (reminder.action === 'edit') this.editAccount(reminder.envelopeId);
    else if (reminder.action === 'value') this.updateValue(reminder.envelopeId);
    else {
      this.setGrouping('account');
      this.selectedId.set(reminder.envelopeId);
    }
  }

  protected readonly euro = (amount: number): string => this.exchangeRate.format(amount, 0);
  protected readonly signed = (amount: number): string => {
    const text = this.euro(Math.abs(amount));
    if (Math.abs(amount) < 0.5) return text;
    return `${amount > 0 ? '+' : '−'}${text}`;
  };
  protected readonly percent = (value: number): string => {
    const text = formatPercentRaw(Math.abs(value), 1);
    if (Math.abs(value) < 0.05) return text;
    return `${value > 0 ? '+' : '−'}${text}`;
  };
  protected readonly share = (value: number): string => (value > 0 && value < 1 ? '< 1 %' : formatPercentRaw(value, 0));
  protected unmeasuredHelp(value: number): string {
    return `Calculé sans ${this.euro(value)} dont la valeur est saisie à la main, sans historique.`;
  }
  /** Les intérêts d'un compte espèces sont un gain, même sans pourcentage. */
  protected hasGain(group: WealthGroup): boolean {
    return group.gain !== null && (group.percent !== null || Math.abs(group.gain) >= 0.5);
  }
  protected tone(amount: number | null): 'gain' | 'loss' | 'flat' {
    if (amount === null || Math.abs(amount) < 0.5) return 'flat';
    return amount > 0 ? 'gain' : 'loss';
  }
}
