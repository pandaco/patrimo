import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { PerformancePeriod, UserPreferencesDto, WealthLineDto, WealthOverviewDto } from '@patrimo/contracts';
import {
  Envelope, EnvelopeService, EtfService, ExchangeRateService, PeriodService, PreferencesService, ReminderRuleService, ToastService, Transaction, TransactionService, WealthOverviewService, valuesByAccount,
} from '@patrimo/data-access';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Calculation } from '../shared/calculation/calculation';
import { HomeComponent } from './home.component';

const line = (overrides: Partial<WealthLineDto>): WealthLineDto => ({
  id: 'line', envelopeId: 'pea', isin: null, label: 'Ligne', assetType: 'stocks', value: 0,
  openingValue: 0, gain: null, capital: [], unrealisedGain: null, series: [], ...overrides,
});

const pea = {
  id: 'pea', glyph: 'pea', code: 'PEA', label: 'PEA Fortuneo', broker: 'Fortuneo', openedAt: '2015-01-01', value: 0,
  declaredContributions: 900,
} as Envelope;
const gold = { id: 'or', glyph: 'gold', code: 'OR', label: 'Or', broker: 'Coffre', openedAt: '2020-01-01', value: 800, declaredValue: 800 } as Envelope;

const overview: WealthOverviewDto = {
  period: 'YTD', labels: ['2026-01-01', '2026-12-24'],
  lines: [
    line({ id: 'pea:ESE', isin: 'ESE', label: 'BNP S&P 500', value: 1000, openingValue: 700, gain: 100, capital: [900, 900], unrealisedGain: 250, series: [0, 100] }),
    line({ id: 'pea:cash', assetType: 'cash', label: 'Espèces', value: 200, openingValue: 50, gain: 3, series: [0, 3] }),
    line({ id: 'or:declared', envelopeId: 'or', assetType: 'commodities', label: 'Or', value: 800, openingValue: 800 }),
  ],
};

describe('HomeComponent', () => {
  const held = signal<WealthOverviewDto | null>(overview);
  const envelopes = signal<Envelope[]>([pea, gold]);
  const operations = signal<Transaction[]>([]);
  const failure = signal<Error | undefined>(undefined);
  const loading = signal(false);
  const envelopesLoading = signal(false);
  const period = signal<PerformancePeriod>('YTD');
  const preferences = signal<Partial<UserPreferencesDto>>({ monthlyTarget: 0 });
  const rules = signal({
    MONTHLY_INVESTMENT: { enabled: true, threshold: 0 }, TAX_DEADLINE: { enabled: true, threshold: 0 }, CEILING_NEAR: { enabled: true, threshold: 80 },
  });
  const open = vi.fn();
  let fixture: ComponentFixture<HomeComponent>;

  beforeEach(() => {
    localStorage.clear();
    held.set(overview);
    envelopes.set([pea, gold]);
    operations.set([]);
    failure.set(undefined);
    loading.set(false);
    envelopesLoading.set(false);
    period.set('YTD');
    preferences.set({ monthlyTarget: 0 });
    open.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'dashboard', component: HomeComponent }]),
        { provide: WealthOverviewService, useValue: {
          overview: held, loading, error: failure, reload: vi.fn(),
          lines: computed(() => held()?.lines ?? []), valueByAccount: computed(() => valuesByAccount(held()?.lines ?? [])),
        } },
        { provide: PeriodService, useValue: { period, set: (next: PerformancePeriod) => period.set(next) } },
        { provide: EnvelopeService, useValue: { all: envelopes, loading: envelopesLoading } },
        { provide: EtfService, useValue: { all: signal([{ isin: 'ESE', ticker: 'ESE', name: 'BNP S&P 500', ter: 0.12 }]) } },
        { provide: TransactionService, useValue: { all: operations, loading: signal(false) } },
        { provide: ExchangeRateService, useValue: { format: (amount: number) => `${Math.round(amount)} €` } },
        { provide: PreferencesService, useValue: { loading: signal(false), current: preferences } },
        { provide: ReminderRuleService, useValue: { loading: signal(false), rules } },
        { provide: ToastService, useValue: { success: vi.fn() } },
        { provide: MatDialog, useValue: { open } },
      ],
    });
    fixture = TestBed.createComponent(HomeComponent);
    fixture.detectChanges();
  });

  const root = () => fixture.nativeElement as HTMLElement;
  const text = (selector: string) => root().querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const rows = () => Array.from(root().querySelectorAll('tbody tr')).map(row =>
    Array.from(row.children).map(cell => cell.textContent?.replace(/\s+/g, ' ').trim()).join(' | '));
  function press(label: string): void {
    const button = Array.from(root().querySelectorAll('button')).find(item => item.textContent?.trim() === label);
    expect(button, label).toBeDefined();
    button?.click();
    fixture.detectChanges();
  }

  it('shows the total, the gain of the period and its percentage', () => {
    expect(text('[data-testid="home-total"]')).toBe('2000 €');
    // 103 € gagnés sur 900 € placés : les espèces et l'or ne diluent pas le pourcentage.
    expect(text('[data-testid="home-gain"]')).toBe('+103 € · +11,4 %');
  });

  it('explains the total: the start, what was paid in, the gain', () => {
    // 1 550 € au départ, 103 € gagnés : 347 € ont été versés.
    expect(text('[data-testid="home-origin"]')).toMatch(/^1550 € au 1er janvier.*\+ 347 € versés ?\+ 103 € de plus-value$/);
    expect(text('.hero h2')).toBe('Plus-value');
  });

  it('names a loss for what it is', () => {
    held.set({ ...overview, lines: [line({ isin: 'ESE', value: 900, openingValue: 1000, gain: -100, capital: [1000, 1000], series: [0, -100] })] });
    fixture.detectChanges();
    expect(text('.hero h2')).toBe('Moins-value');
    expect(text('[data-testid="home-origin"]')).toContain('− 100 € de moins-value');
  });

  describe('« À faire »', () => {
    const lines = () => Array.from(root().querySelectorAll('[data-testid="to-do"] li b')).map(item => item.textContent);

    it('shows nothing when there is nothing to do', () => {
      expect(root().querySelector('[data-testid="to-do"]')).toBeNull();
    });

    it('leads to the page or the window where the gesture is made', () => {
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      preferences.set({ monthlyTarget: 750 });
      envelopes.set([{ ...pea, declaredContributions: null }, gold]);
      fixture.detectChanges();
      expect(lines()).toEqual(['PEA Fortuneo : il manque le total versé', '750 € encore à investir ce mois-ci']);
      press('Voir quoi acheter');
      expect(navigate).toHaveBeenCalledWith(['/invest']);
      press('Compléter');
      expect(open).toHaveBeenCalledOnce();
    });

    it('puts a line aside with « Plus tard », and makes room for the next one', () => {
      preferences.set({ monthlyTarget: 750 });
      envelopes.set(['a', 'b', 'c'].map(id => ({ ...pea, id, label: id, declaredContributions: null })));
      held.set({ ...overview, lines: ['a', 'b', 'c'].map(id => line({ id, envelopeId: id, isin: 'ESE', value: 100 })) });
      fixture.detectChanges();
      expect(lines()).toEqual(['a : il manque le total versé', 'b : il manque le total versé', 'c : il manque le total versé']);
      press('Plus tard');
      expect(lines()).toEqual(['b : il manque le total versé', 'c : il manque le total versé', '750 € encore à investir ce mois-ci']);
    });
  });

  it('lists the types held, with cash interest but no percentage for cash', () => {
    const [stocks, commodities, cash] = rows();
    expect(stocks).toBe('Actions | 1000 € | +100 € +11,1 % | 50 %');
    expect(commodities).toBe('Or et matières premières | 800 € | — | 40 %');
    expect(cash).toBe('Espèces | 200 € | +3 € | 10 %');
  });

  it('groups by account with the amount left after tax, and remembers the choice', () => {
    press('Par compte');
    expect(rows()[0]).toContain('PEA Fortuneo');
    expect(text('thead')).toContain('Après impôt');
    expect(localStorage.getItem('patrimo:grouping')).toBe('account');
  });

  it('adds up the accounts of each bank over the period', () => {
    envelopes.set([{ ...pea, broker: 'Fortuneo' }, { ...gold, broker: 'Fortuneo' }]);
    fixture.detectChanges();
    press('Par établissement');
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toContain('Fortuneo');
    expect(rows()[0]).toContain('2000 € | +103 €');
    expect(localStorage.getItem('patrimo:grouping')).toBe('bank');
  });

  it('dates the price of a fund that has none for today', () => {
    held.update(current => current && { ...current, lines: current.lines.map(line =>
      line.isin ? { ...line, priceDates: { closing: '2025-06-10' } } : line) });
    fixture.detectChanges();
    expect(text('[data-testid="home-price-date"]')).toContain('dernier prix connu du 10 juin 2025');
    expect(rows()[0]).toContain('au prix du 10 juin 2025');
  });

  it('shows what was paid in against the ceiling, and the gain since the opening', () => {
    press('Par compte');
    expect(rows()[0]).toContain('900 € / 150000 €');
    expect(rows()[1]).toBe('OOr Coffre | 800 € | — | — | —');

    (root().querySelector('tbody .name') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(text('[data-testid="holding-panel"] .period')).toBe('+103 € · +11,4 % depuis le 1er janv.');
    expect(text('[data-testid="gain-since-opening"]')).toBe('+300 € depuis l’ouverture');
    expect(text('[data-testid="contributions"]')).toContain('900 € versés sur 150000 €');
    expect(text('[data-testid="contributions"]')).toContain('Encore 149100 € avant le plafond');
    // Le gain depuis l'ouverture remplace celui depuis l'achat : un seul chiffre pour « jusqu'à présent ».
    expect(root().querySelector('[data-testid="holding-panel"] .since')).toBeNull();
  });

  it('says what was withdrawn, so that the amount paid in does not look lost', () => {
    envelopes.set([{ ...pea, glyph: 'cto', code: 'CTO', label: 'Compte-titres', declaredContributions: null }]);
    operations.set([
      { id: '1', envelope: 'pea', type: 'DEPOSIT', amount: 5000, fees: 0, taxes: 0, date: '2026-01-01' },
      { id: '2', envelope: 'pea', type: 'WITHDRAWAL', amount: 4000, fees: 0, taxes: 0, date: '2026-06-01' },
    ] as Transaction[]);
    fixture.detectChanges();
    press('Par compte');
    expect(rows()[0]).toContain('5000 € 4000 € retirés');
  });

  it('does not repeat the gain when the period already covers the whole life of the account', () => {
    envelopes.set([{ ...pea, declaredContributions: 1097 }]);
    fixture.detectChanges();
    press('Par compte');
    (root().querySelector('tbody .name') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(root().querySelector('[data-testid="gain-since-opening"]')).toBeNull();
  });

  it('opens the detail beside the list, then closes it with Escape', () => {
    (root().querySelector('tbody .name') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(text('[data-testid="holding-panel"]')).toContain('BNP S&P 500');
    expect(text('[data-testid="holding-panel"] .since')).toContain('+250 €');

    const escape = (handled: boolean) => {
      const event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
      if (handled) event.preventDefault();
      document.dispatchEvent(event);
      fixture.detectChanges();
    };
    escape(true);
    expect(root().querySelector('[data-testid="holding-panel"]'), 'a window closed with the same key').not.toBeNull();
    escape(false);
    expect(root().querySelector('[data-testid="holding-panel"]')).toBeNull();
  });

  it('captions the amounts with their own period while another one loads', () => {
    press('1M');
    expect(period()).toBe('1M');
    expect(text('.hero .caption')).toBe('depuis le 1er janv.');
  });

  it('says so when a refresh failed, and keeps the last known amounts', () => {
    failure.set(new Error('down'));
    fixture.detectChanges();
    expect(text('.stale')).toContain('derniers connus');
    expect(text('[data-testid="home-total"]')).toBe('2000 €');
  });

  it('shows that it is loading, then explains when it takes long', () => {
    vi.useFakeTimers();
    try {
      held.set(null);
      loading.set(true);
      fixture.detectChanges();
      expect(text('[data-testid="home-loading"] [role="status"]')).toContain('Récupération des comptes');

      vi.advanceTimersByTime(4000);
      fixture.detectChanges();
      expect(text('[data-testid="home-loading"] [role="status"]')).toContain('Encore quelques secondes');

      held.set(overview);
      loading.set(false);
      fixture.detectChanges();
      expect(root().querySelector('[data-testid="home-loading"]')).toBeNull();
      expect(text('[data-testid="home-total"]')).toBe('2000 €');
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps waiting while the accounts are missing, without asking for a first one', () => {
    envelopes.set([]);
    envelopesLoading.set(true);
    fixture.detectChanges();
    expect(root().querySelector('[data-testid="home-loading"]')).not.toBeNull();
    expect(root().querySelector('[data-testid="home-empty"]')).toBeNull();
  });

  it('asks for a first account when there is none', () => {
    held.set({ ...overview, lines: [] });
    envelopes.set([]);
    fixture.detectChanges();
    (root().querySelector('[data-testid="home-add-account"]') as HTMLButtonElement).click();
    expect(open).toHaveBeenCalledOnce();
  });

  describe('explains its figures on click', () => {
    const click = (selector: string) => (root().querySelector(selector) as HTMLButtonElement).click();
    const shown = () => {
      const { title, subtitle, blocks } = open.mock.calls.at(-1)?.[1].data as Calculation;
      return [title, subtitle, ...blocks[0].steps.map(step => `${step.label} ${step.amount}`)];
    };

    it('the gain of the period, for everything then for one account, without opening its detail', () => {
      click('[data-testid="home-gain"]');
      expect(shown()).toEqual(['D’où vient la plus-value ?', 'Tout le patrimoine, depuis le 1er janv.',
        'Valeur aujourd’hui 2000 €', 'Valeur au 1er janvier − 1550 €', 'Versements − 347 €', 'Plus-value + 103 €']);
      press('Par compte');
      click('tbody td button');
      expect(shown()).toContain('PEA Fortuneo, depuis le 1er janv.');
      expect(root().querySelector('[data-testid="holding-panel"]')).toBeNull();
    });

    it('the gain since the opening, and the tax', () => {
      press('Par compte');
      click('tbody .name');
      fixture.detectChanges();
      click('[data-testid="gain-since-opening"] button');
      expect(shown()).toEqual(['D’où vient la plus-value ?', 'PEA Fortuneo, depuis l’ouverture',
        'Valeur aujourd’hui 1200 €', 'Versements − 900 €', 'Plus-value + 300 €']);
      click('[data-testid="holding-panel-tax"]');
      expect(shown().slice(0, 2)).toEqual(['En cas de retrait total aujourd’hui', 'PEA Fortuneo']);
      expect(shown().at(-2)).toMatch(/^Impôt à déduire 5\d €$/);
      expect(shown().at(-1)).toMatch(/^Reste après impôt 11\d\d €$/);
    });

    it('the gain since the purchase, from the shares held', () => {
      operations.set([{ id: '1', envelope: 'pea', etf: 'ESE', type: 'BUY', qty: 10, price: 75, amount: 750, fees: 0, taxes: 0, date: '2026-01-05' }] as Transaction[]);
      fixture.detectChanges();
      click('tbody .name');
      fixture.detectChanges();
      click('.since button');
      expect(shown()).toEqual(['D’où vient la plus-value ?', 'BNP S&P 500, depuis l’achat',
        'Valeur aujourd’hui 1000 €', 'Prix payé − 750 €', 'Plus-value + 250 €']);
    });
  });

  it('unfolds a fund in the detail: shares, average price, fees', () => {
    operations.set([{ id: '1', envelope: 'pea', etf: 'ESE', type: 'BUY', qty: 10, price: 75, amount: 750, fees: 0, taxes: 0, date: '2026-01-05' }] as Transaction[]);
    fixture.detectChanges();
    (root().querySelector('tbody .name') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(root().querySelector('[data-testid="fund-detail"]')).toBeNull();
    press('BNP S&P 500');
    // 1 000 € de valeur, 250 € de plus-value depuis l'achat, 10 parts.
    expect(text('[data-testid="fund-detail"]')).toContain('Parts10Prix d’achat moyen75 €Cours100 €Plus-value depuis l’achat+250 €');
    expect(text('[data-testid="fund-detail"]')).toContain('Frais par an0,12 %');
  });

  it.each([
    ['?account=or', 'Or'],
    ['?fund=ESE', 'PEA Fortuneo'],
  ])('opens the right account from %s, then clears the address', async (query, title) => {
    const harness = await RouterTestingHarness.create(`/dashboard${query}`);
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(harness.routeNativeElement?.querySelector('#holding-title')?.textContent).toBe(title);
    expect(harness.routeNativeElement?.querySelector('[data-testid="fund-detail"]') !== null).toBe(query.includes('fund'));
    expect(TestBed.inject(Router).url).toBe('/dashboard');
  });
});
