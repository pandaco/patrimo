import { ChangeDetectionStrategy, Component, ElementRef, Injector, OnInit, afterNextRender, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AccountTargetDto, EURO_FUND } from '@patrimo/contracts';
import { Etf } from '@patrimo/data-access';
import { EnvGlyphComponent, InfoComponent } from '@patrimo/ui';
import { MoneyService } from '../shared/money.service';
import { isLifeInsurance, isPea } from '../tax/withdrawal';
import { ShareEditorComponent, ShareRow } from './share-editor.component';
import { isComplete, roundShares } from './targets';

export interface WizardAccount {
  id: string;
  label: string;
  glyph: string;
  code: string;
  value: number;
  /** Valeur détenue par ISIN, ou `EURO_FUND`. */
  holdings: Readonly<Record<string, number>>;
}

export interface WizardAnswer {
  accounts: AccountTargetDto[];
  amount: number;
}

type Step = { kind: 'accounts' } | { kind: 'shares' } | { kind: 'funds'; account: WizardAccount } | { kind: 'amount' };

/** Une question à la fois : quels comptes, quelle part pour chacun, quels fonds dans chacun, puis combien. */
@Component({
  selector: 'app-split-wizard',
  standalone: true,
  imports: [FormsModule, EnvGlyphComponent, InfoComponent, ShareEditorComponent],
  templateUrl: './split-wizard.component.html',
  styleUrl: './split-wizard.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SplitWizardComponent implements OnInit {
  readonly accounts = input.required<readonly WizardAccount[]>();
  readonly funds = input.required<readonly Etf[]>();
  /** La répartition enregistrée, d'où partent les réponses. */
  readonly saved = input.required<readonly AccountTargetDto[]>();
  /** Aucune part par compte n'a encore été choisie : partir de ce qui est détenu. */
  readonly firstTime = input.required<boolean>();
  readonly initialAmount = input.required<number>();
  readonly saving = input(false);
  readonly cancellable = input(false);
  readonly completed = output<WizardAnswer>();
  readonly cancelled = output<void>();

  private readonly injector = inject(Injector);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  protected readonly money = inject(MoneyService);

  protected readonly selected = signal<readonly string[]>([]);
  protected readonly shares = signal<Record<string, number>>({});
  protected readonly fundShares = signal<Record<string, Record<string, number>>>({});
  protected readonly amount = signal<number | null>(null);

  ngOnInit(): void {
    const held = this.accounts().filter(account => account.value > 0);
    // Les comptes d'une répartition peuvent avoir été supprimés depuis.
    const chosen = this.firstTime() || this.saved().length === 0
      ? (held.length > 0 ? held : this.accounts().slice(0, 1)).map(account => account.id)
      : this.saved().map(account => account.accountId);
    this.select(chosen);
    this.fundShares.set(Object.fromEntries(this.accounts().map(account => [account.id, this.startingFunds(account)])));
    this.amount.set(this.initialAmount());
  }

  private startingFunds(account: WizardAccount): Record<string, number> {
    const saved = this.saved().find(item => item.accountId === account.id)?.funds;
    if (saved && Object.keys(saved).length > 0) return { ...saved };
    const held = roundShares(account.holdings);
    if (Object.keys(held).length > 0) return held;
    return isLifeInsurance(account.glyph) ? { [EURO_FUND]: 100 } : {};
  }

  // --- Étapes
  private readonly position = signal(0);
  protected readonly chosen = computed(() => this.accounts().filter(account => this.selected().includes(account.id)));
  /** Un compte à 0 % ne reçoit rien : ses fonds ne sont pas demandés. */
  private readonly receiving = computed(() => this.chosen().length > 1 ? this.chosen().filter(account => this.shares()[account.id] > 0) : this.chosen());
  protected readonly steps = computed<Step[]>(() => [
    // Avec un seul compte, il n'y a rien à choisir ni à partager.
    ...(this.accounts().length > 1 ? [{ kind: 'accounts' } as const] : []),
    ...(this.chosen().length > 1 ? [{ kind: 'shares' } as const] : []),
    ...this.receiving().map(account => ({ kind: 'funds', account } as const)),
    { kind: 'amount' },
  ]);
  protected readonly index = computed(() => Math.min(this.position(), this.steps().length - 1));
  protected readonly step = computed(() => this.steps()[this.index()]);
  protected readonly last = computed(() => this.index() === this.steps().length - 1);

  protected readonly ready = computed(() => {
    const step = this.step();
    switch (step.kind) {
      case 'accounts': return this.selected().length > 0;
      case 'shares': return isComplete(this.shares());
      case 'funds': return isComplete(this.fundShares()[step.account.id] ?? {});
      case 'amount': return (this.amount() ?? 0) > 0;
    }
  });

  protected next(): void {
    if (!this.ready() || this.saving()) return;
    if (this.last()) this.complete();
    else this.go(this.index() + 1);
  }
  protected back(): void {
    this.go(this.index() - 1);
  }
  private go(index: number): void {
    this.position.set(index);
    // Un lecteur d'écran annonce la nouvelle question.
    afterNextRender(() => this.heading()?.nativeElement.focus(), { injector: this.injector });
  }
  private complete(): void {
    const several = this.chosen().length > 1;
    this.completed.emit({
      amount: this.amount() ?? 0,
      accounts: this.receiving().map(account => ({
        accountId: account.id, share: several ? this.shares()[account.id] : 100, funds: this.fundShares()[account.id] ?? {},
      })),
    });
  }

  // --- Comptes
  protected toggle(id: string): void {
    const selected = this.selected();
    this.select(selected.includes(id) ? selected.filter(item => item !== id) : [...selected, id]);
  }
  /** Les parts repartent de la répartition enregistrée si les comptes sont les mêmes, sinon de ce qui est détenu. */
  private select(ids: readonly string[]): void {
    this.selected.set(ids);
    const saved = this.firstTime() ? [] : this.saved();
    if (saved.length === ids.length && saved.every(account => ids.includes(account.accountId))) {
      this.shares.set(Object.fromEntries(saved.map(account => [account.accountId, account.share])));
      return;
    }
    const values = Object.fromEntries(this.chosen().map(account => [account.id, account.value]));
    const held = roundShares(values);
    const shares = Object.keys(held).length > 0 ? held : roundShares(Object.fromEntries(ids.map(id => [id, 1])));
    this.shares.set(Object.fromEntries(ids.map(id => [id, shares[id] ?? 0])));
  }
  protected readonly accountRows = computed<ShareRow[]>(() =>
    this.chosen().map(account => ({ key: account.id, label: account.label, held: account.value })));

  // --- Fonds d'un compte
  protected fundRows(account: WizardAccount): ShareRow[] {
    return Object.keys(this.fundShares()[account.id] ?? {}).map(key => ({
      key, label: this.fundName(key), held: account.holdings[key] ?? 0,
    }));
  }
  protected addable(account: WizardAccount): { key: string; label: string }[] {
    const present = this.fundShares()[account.id] ?? {};
    return [
      ...(isLifeInsurance(account.glyph) ? [{ key: EURO_FUND, label: this.fundName(EURO_FUND) }] : []),
      ...this.funds()
        .filter(fund => fund.price > 0 || fund.qty > 0 || !fund.valuation)
        .filter(fund => !isPea(account.glyph) || fund.pea)
        .map(fund => ({ key: fund.isin, label: fund.name }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    ].filter(fund => present[fund.key] === undefined);
  }
  protected setFunds(accountId: string, shares: Record<string, number>): void {
    this.fundShares.update(all => ({ ...all, [accountId]: shares }));
  }
  /** Un fonds ajouté reçoit ce qui manque pour faire 100 %. */
  protected addFund(accountId: string, key: string): void {
    if (!key) return;
    const shares = this.fundShares()[accountId] ?? {};
    const missing = 100 - Object.values(shares).reduce((sum, share) => sum + share, 0);
    this.setFunds(accountId, { ...shares, [key]: Math.max(0, Math.round(missing * 100) / 100) });
  }
  protected removeFund(accountId: string, key: string): void {
    this.setFunds(accountId, Object.fromEntries(Object.entries(this.fundShares()[accountId] ?? {}).filter(([other]) => other !== key)));
  }

  private fundName(key: string): string {
    return key === EURO_FUND ? 'Fonds euros' : this.funds().find(fund => fund.isin === key)?.name ?? key;
  }
}
