import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { PerformancePeriod, WealthLineDto, WealthOverviewDto } from '@patrimo/contracts';
import {
  Envelope, EnvelopeService, EtfService, ExchangeRateService, PeriodService, Transaction, TransactionService, WealthOverviewService, valuesByAccount,
} from '@patrimo/data-access';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HomeComponent } from './home.component';

const line = (overrides: Partial<WealthLineDto>): WealthLineDto => ({
  id: 'line', envelopeId: 'pea', isin: null, label: 'Ligne', assetType: 'stocks', value: 0,
  gain: null, capitalBase: null, unrealisedGain: null, series: [], ...overrides,
});

const pea = {
  id: 'pea', glyph: 'pea', code: 'PEA', label: 'PEA Fortuneo', broker: 'Fortuneo', openedAt: '2015-01-01', value: 0,
  declaredContributions: 900,
} as Envelope;
const gold = { id: 'or', glyph: 'gold', code: 'OR', label: 'Or', broker: 'Coffre', openedAt: '2020-01-01', value: 800, declaredValue: 800 } as Envelope;

const overview: WealthOverviewDto = {
  period: 'YTD', labels: ['2026-01-01', '2026-12-24'],
  lines: [
    line({ id: 'pea:ESE', isin: 'ESE', label: 'BNP S&P 500', value: 1000, gain: 100, capitalBase: 900, unrealisedGain: 250, series: [0, 100] }),
    line({ id: 'pea:cash', assetType: 'cash', label: 'Espèces', value: 200, gain: 3, capitalBase: 0, series: [0, 3] }),
    line({ id: 'or:declared', envelopeId: 'or', assetType: 'commodities', label: 'Or', value: 800 }),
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

  it('shows what was paid in against the ceiling, and the gain since the opening', () => {
    press('Par compte');
    expect(rows()[0]).toContain('900 € / 150000 €');
    expect(rows()[1]).toBe('OOr Coffre | 800 € | — | — | —');

    (root().querySelector('tbody .name') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(text('[data-testid="holding-panel"] .period')).toBe('+103 € · +11,4 % depuis le 1er janv.');
    expect(text('[data-testid="gain-since-opening"]')).toBe('+300 € depuis l’ouverture');
    expect(text('[data-testid="contributions"]')).toContain('900 € versés sur 150000 €');
    expect(text('[data-testid="contributions"]')).toContain('Tu peux encore verser 149100 €');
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

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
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
      expect(text('[data-testid="home-loading"] [role="status"]')).toContain('Je récupère tes comptes');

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

  it('unfolds a fund in the detail: shares, average price, fees', () => {
    operations.set([{ id: '1', envelope: 'pea', etf: 'ESE', type: 'BUY', qty: 10, price: 75, amount: 750, fees: 0, taxes: 0, date: '2026-01-05' }] as Transaction[]);
    fixture.detectChanges();
    (root().querySelector('tbody .name') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(root().querySelector('[data-testid="fund-detail"]')).toBeNull();
    press('BNP S&P 500');
    // 1 000 € de valeur, 250 € de gain depuis l'achat, 10 parts.
    expect(text('[data-testid="fund-detail"]')).toContain('Parts10Prix d’achat moyen75 €Cours100 €Gain depuis l’achat+250 €');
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
