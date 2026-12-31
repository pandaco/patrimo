import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { AssetTypeDto } from '@patrimo/contracts';
import {
  EnvelopeService, EtfService, PERIOD_OPTIONS, PeriodService, PreferencesService, ReminderRuleService,
  ToastService, TransactionService, WealthOverviewService, contributionsByAccount,
} from '@patrimo/data-access';
import {
  AssetIconComponent, EntryDialogComponent, EnvGlyphComponent, EnvelopeDialogComponent, EtfDialogComponent, InfoComponent, ProgressLineComponent,
} from '@patrimo/ui';
import { RegularChoiceDialogComponent } from '../regular/regular-choice-dialog.component';
import { RegularConfirmDialogComponent } from '../regular/regular-confirm-dialog.component';
import { RegularOperationsService } from '../regular/regular-operations.service';
import { ExplainedComponent } from '../shared/calculation/explained.component';
import { MoneyService } from '../shared/money.service';
import { MonthPlanService } from '../shared/month-plan.service';
import { PeriodPickerComponent } from '../shared/period-picker.component';
import { PostponedService } from '../shared/postponed.service';
import { startOfYearISO } from '../shared/realized-gain';
import { HouseholdService } from '../tax/household.service';
import { PaidInComponent } from '../tax/paid-in.component';
import { computeTaxEstimate } from '../tax/tax-estimate';
import { taxPosition } from '../tax/tax-position';
import { ExplanationService } from './explanation.service';
import { GainCurveComponent } from './gain-curve.component';
import { HoldingPanelComponent } from './holding-panel.component';
import { HomeLoadingComponent } from './home-loading.component';
import { ToDo, toDoList } from './to-do';
import { ToDoListComponent } from './to-do-list.component';
import { totalOrigin } from './total-origin';
import { lastPriceDay, priceDateNotices } from './price-dates';
import { WealthGroup, groupByAccount, groupByBank, groupByType, summarise } from './wealth-groups';

type Grouping = 'type' | 'account' | 'bank';

const GROUPING_KEY = 'patrimo:grouping';
/** Au-delà, « À faire » deviendrait une liste qu'on ne lit plus. */
const MAX_TO_DO = 3;
const LATER_DAYS = 7;
/** Une déclaration faite ne doit pas revenir de toute la saison. */
const DONE_DAYS = 120;
const DIALOG = { panelClass: 'transaction-dialog-panel', maxWidth: 'min(580px, calc(100vw - 24px))', width: '100%' };

function storedGrouping(): Grouping {
  try {
    const stored = localStorage.getItem(GROUPING_KEY);
    return stored === 'account' || stored === 'bank' ? stored : 'type';
  } catch {
    return 'type';
  }
}

/** Accueil : le total, d'où il vient, ce que ça a rapporté sur la période, et ce qu'il reste à faire. */
@Component({
  selector: 'app-home',
  standalone: true,
  imports: [AssetIconComponent, EnvGlyphComponent, ExplainedComponent, GainCurveComponent, HoldingPanelComponent, HomeLoadingComponent, InfoComponent, PaidInComponent, PeriodPickerComponent, ProgressLineComponent, ToDoListComponent],
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Échap déjà reçu par une fenêtre, le calcul d'un chiffre par exemple : la fiche reste ouverte derrière.
  host: { '(document:keydown.escape)': '$event.defaultPrevented || close()' },
})
export class HomeComponent {
  private readonly overviewService = inject(WealthOverviewService);
  private readonly periodService = inject(PeriodService);
  private readonly envelopes = inject(EnvelopeService);
  private readonly etfs = inject(EtfService);
  private readonly transactions = inject(TransactionService);
  private readonly preferences = inject(PreferencesService);
  private readonly reminderRules = inject(ReminderRuleService);
  private readonly month = inject(MonthPlanService);
  private readonly regular = inject(RegularOperationsService);
  private readonly postponed = inject(PostponedService);
  private readonly toast = inject(ToastService);
  private readonly money = inject(MoneyService);
  protected readonly explain = inject(ExplanationService);
  private readonly household = inject(HouseholdService).household;
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly query = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });

  private readonly period = this.periodService.period;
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
  protected readonly lines = this.overviewService.lines;
  protected readonly total = computed(() => summarise(this.lines()));
  /** Les fonds dont le prix ne colle pas à la période : dit sous le total. */
  protected readonly priceNotices = computed(() => priceDateNotices(this.lines(), this.labels()[0] ?? ''));
  protected readonly lastPriceDay = lastPriceDay;

  /** Ce qu'il y avait, ce qui a été versé, ce que ça a rapporté : l'addition qui mène au total. */
  protected readonly origin = computed(() => {
    const [openedOn] = this.labels();
    return openedOn ? totalOrigin(this.total(), openedOn) : [];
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
    const values = this.overviewService.valueByAccount();
    const valued = this.envelopes.all().map(envelope => ({ ...envelope, value: values.get(envelope.id) ?? 0 }));
    const contributions = contributionsByAccount(valued, operations);
    return valued.map(envelope => ({
      ...envelope,
      contributions: contributions.get(envelope.id) ?? { payments: null, ceiling: null, gain: null },
      position: taxPosition(envelope, operations.filter(operation => operation.envelope === envelope.id), this.household()),
    }));
  });

  protected readonly rows = computed(() => {
    const grouping = this.grouping();
    const groups: WealthGroup[] = grouping === 'type' ? groupByType(this.lines())
      : grouping === 'bank' ? groupByBank(this.lines(), this.envelopes.all())
      : groupByAccount(this.lines(), this.envelopes.all());
    const accounts = new Map(this.accounts().map(account => [account.id, account]));
    return groups.map(group => ({
      group,
      assetType: grouping === 'type' ? group.id as AssetTypeDto : null,
      account: grouping === 'account' ? accounts.get(group.id) ?? null : null,
      /** Les comptes d'un établissement, sous son nom. */
      bankAccounts: grouping === 'bank'
        ? [...new Set(group.lines.map(line => accounts.get(line.envelopeId)?.label))].join(', ')
        : null,
    }));
  });

  private readonly selectedId = signal<string | null>(null);
  /** Fonds à montrer déplié dans le détail, quand on arrive depuis la recherche. */
  protected readonly openedFund = signal<string | null>(null);
  protected readonly selected = computed(() => this.rows().find(row => row.group.id === this.selectedId()) ?? null);

  protected readonly accountLabels = computed(() => new Map(this.envelopes.all().map(envelope => [envelope.id, envelope.label])));

  /** Rien tant que tout n'est pas chargé : une ligne qui apparaît puis s'efface fait douter du reste. */
  protected readonly toDo = computed<ToDo[]>(() => {
    const waiting = [this.envelopes, this.transactions, this.preferences, this.reminderRules].some(service => service.loading());
    if (!this.overview() || waiting) return [];
    const operations = this.transactions.all();
    const rules = this.reminderRules.rules();
    return toDoList({
      accounts: this.accounts(),
      lines: this.lines(),
      operations,
      valuationDates: new Map(this.etfs.all().flatMap(etf => etf.valuation ? [[etf.isin, etf.valuation.date] as const] : [])),
      month: { target: this.month.target(), placed: this.month.placed(), upcoming: this.month.upcoming(), left: this.month.left() },
      regular: {
        due: this.regular.due().map(({ id, series, date }) => ({ id, date, title: this.regular.title(series), shortTitle: this.regular.shortTitle(series) })),
        unanswered: this.regular.unanswered().map(series => ({ key: series.key, title: this.regular.title(series) })),
      },
      taxableSales: computeTaxEstimate(operations, this.envelopes.all(), startOfYearISO()).taxableRealizedYtd,
      wanted: {
        month: rules.MONTHLY_INVESTMENT.enabled, tax: rules.TAX_DEADLINE.enabled,
        ceiling: rules.CEILING_NEAR.enabled ? rules.CEILING_NEAR.threshold : null,
      },
      euro: this.euro,
    }).filter(item => !this.postponed.isPostponed(item.id)).slice(0, MAX_TO_DO);
  });

  constructor() {
    // `?account=` et `?fund=` ouvrent un détail, depuis la recherche ou un ancien favori.
    effect(() => {
      const account = this.query().get('account');
      const fund = this.query().get('fund');
      if ((!account && !fund) || this.state() !== 'ready') return;
      untracked(() => {
        const id = account ?? this.lines().find(line => line.isin === fund)?.envelopeId ?? null;
        this.grouping.set('account');
        this.selectedId.set(id);
        this.openedFund.set(fund);
        // L'adresse redevient neutre : le même lien peut resservir.
        void this.router.navigate([], { queryParams: { account: null, fund: null }, queryParamsHandling: 'merge', replaceUrl: true });
      });
    });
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
    this.openedFund.set(null);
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

  protected editFund(isin: string): void {
    const etf = this.etfs.all().find(item => item.isin === isin);
    if (etf) this.dialog.open(EtfDialogComponent, { ...DIALOG, data: { etf } });
  }

  protected updateValue(envelopeId: string): void {
    this.dialog.open(EntryDialogComponent, { ...DIALOG, data: { choice: 'value', envelopeId } });
  }

  protected follow({ id, action, accountId, date }: ToDo): void {
    switch (action) {
      case 'confirm': this.dialog.open(RegularConfirmDialogComponent, DIALOG); break;
      case 'choose': this.dialog.open(RegularChoiceDialogComponent, DIALOG); break;
      case 'statements': void this.router.navigate(['/transactions'], { queryParams: { update: 1 } }); break;
      case 'invest': void this.router.navigate(['/invest']); break;
      case 'withdrawal': void this.router.navigate(['/withdrawal'], { queryParams: { account: accountId } }); break;
      case 'done': this.postponed.postpone(id, DONE_DAYS); break;
      case 'edit': this.editAccount(accountId ?? ''); break;
      case 'value': this.updateValue(accountId ?? ''); break;
      case 'interest':
        this.dialog.open(EntryDialogComponent, { ...DIALOG, data: { choice: 'income', envelopeId: accountId, date } });
        break;
      case 'account':
        this.setGrouping('account');
        this.selectedId.set(accountId);
    }
  }

  protected later(item: ToDo): void {
    this.postponed.postpone(item.id, LATER_DAYS);
    this.toast.success('Rappel dans une semaine.');
  }

  protected readonly euro = this.money.euro;
  protected readonly signed = this.money.signed;
  protected readonly percent = this.money.percent;
  protected readonly share = this.money.share;
  protected readonly tone = this.money.tone;

  protected unmeasuredHelp(value: number): string {
    return `Sans ${this.euro(value)} dont l’évolution n’est pas connue, faute d’historique.`;
  }
  /** Les intérêts d'un compte espèces sont un gain, même sans pourcentage. */
  protected hasGain(group: WealthGroup): boolean {
    return group.gain !== null && (group.percent !== null || Math.abs(group.gain) >= 0.5);
  }
}
