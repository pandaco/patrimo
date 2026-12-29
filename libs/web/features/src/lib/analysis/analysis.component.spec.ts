import { computed, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { MarketComparisonDto, WealthLineDto } from '@patrimo/contracts';
import {
  EnvelopeService, ExchangeRateService, ExposureService, PerformanceService, PeriodService, PreferencesService, Transaction, TransactionService, WealthOverviewService,
} from '@patrimo/data-access';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AnalysisComponent } from './analysis.component';

const comparison: MarketComparisonDto = {
  period: 'YTD', labels: ['2026-01-01', '2026-12-24'], gain: [0, 2500], benchmarkGain: [0, 6200], benchmarkName: 'MSCI World',
};

describe('AnalysisComponent', () => {
  const current = signal<MarketComparisonDto | null>(comparison);
  const error = signal<Error | undefined>(undefined);
  const lines = signal([
    { id: 'a', isin: 'ESE', assetType: 'stocks', value: 60_000 }, { id: 'b', isin: null, assetType: 'cash', value: 10_000 },
  ] as WealthLineDto[]);
  const open = vi.fn();
  const operations = signal<Transaction[]>([]);
  let fixture: ComponentFixture<AnalysisComponent>;

  beforeEach(() => {
    current.set(comparison);
    error.set(undefined);
    open.mockClear();
    operations.set([]);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: PerformanceService, useValue: {
          comparison: current, comparisonLoading: signal(false), comparisonError: error,
          fees: signal({ brokerageYtd: 40, terDragYtd: 90, totalYtd: 130, byEtf: [{ isin: 'ESE', name: 'S&P 500', ter: 0, value: 60_000 }] }),
        } },
        { provide: PeriodService, useValue: { period: signal('YTD'), set: vi.fn() } },
        { provide: WealthOverviewService, useValue: { lines, total: computed(() => 70_000) } },
        { provide: ExposureService, useValue: { geography: signal([{ key: 'United States', pct: 0.73 }]), sector: signal([]) } },
        { provide: EnvelopeService, useValue: { all: signal([]) } },
        { provide: TransactionService, useValue: { all: operations } },
        { provide: PreferencesService, useValue: { current: () => ({ monthlyTarget: 750 }) } },
        { provide: MatDialog, useValue: { open } },
        { provide: ExchangeRateService, useValue: { format: (amount: number) => `${Math.round(amount)} €` } },
      ],
    });
    fixture = TestBed.createComponent(AnalysisComponent);
    fixture.detectChanges();
  });

  const text = (selector: string) => (fixture.nativeElement as HTMLElement).querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  const answer = (id: string) => text(`[data-testid="${id}"] .answer`);
  const unfold = (id: string) => {
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(`[data-testid="${id}"] h2 button`)?.click();
    fixture.detectChanges();
  };

  it('answers the five questions at once, with only the first one unfolded', () => {
    const questions = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('h2 button'));
    expect(questions.map(question => question.getAttribute('aria-expanded'))).toEqual(['true', 'false', 'false', 'false', 'false']);
    expect(answer('exposure')).toBe('États-Unis 73 %');
    expect(answer('crash')).toBe('Comme en 2020, la perte serait de 20400 € sur 70000 €');
    expect(answer('savings')).toBe('0 € par mois en moyenne, sur 12 mois');
    expect(answer('costs')).toBe(`Au moins 130 € de frais et 0 € d’impôt sur les ventes, en ${new Date().getFullYear()}`);
  });

  it('unfolds and folds a question, whatever the others do', () => {
    expect(text('#crash-detail')).toBe('');
    unfold('crash');
    expect(text('#crash-detail')).toContain('Il resterait en tout');
    expect(text('#market-detail')).toContain('Fonds détenus');
    unfold('crash');
    expect(text('#crash-detail')).toBe('');
  });

  it('does not hide one large payment behind a monthly average', () => {
    const today = new Date();
    const paid = (monthsAgo: number, amount: number) => ({
      id: String(monthsAgo), envelope: 'pea', type: amount < 0 ? 'WITHDRAWAL' : 'DEPOSIT', amount: Math.abs(amount), fees: 0, taxes: 0,
      date: new Date(Date.UTC(today.getFullYear(), today.getMonth() - monthsAgo, 1)).toISOString().slice(0, 10),
    }) as Transaction;
    const show = (...all: Transaction[]) => { operations.set(all); fixture.detectChanges(); return answer('savings'); };
    expect(show(paid(0, 9000), paid(1, 300), paid(2, 300))).toMatch(/^9600 € en 12 mois, dont 9000 € en [a-zéû]+$/);
    expect(show(paid(0, 400), paid(1, 400), paid(2, 400))).toBe('100 € par mois en moyenne, sur 12 mois');
    expect(show(paid(0, 1000), paid(1, -900)), 'more in one month than in all').toBe('8 € par mois en moyenne, sur 12 mois');
    expect(show(paid(0, 400), paid(1, -1000))).toBe('600 € de plus retirés que versés, en 12 mois');
  });

  it('answers whether the funds beat the market, in euros', () => {
    expect(text('[data-testid="market-verdict"]')).toBe('Non : 3700 € de moins que le MSCI World depuis le 1er janv.');
    current.set({ ...comparison, benchmarkGain: [0, 2000] });
    fixture.detectChanges();
    expect(text('[data-testid="market-verdict"]')).toContain('Oui : 500 € de plus');
  });

  it('shows the gain alone when the index has no price that far back', () => {
    current.set({ ...comparison, benchmarkGain: null });
    fixture.detectChanges();
    expect(text('[data-testid="market-verdict"]')).toBe('L’indice n’a pas de cours sur toute la période.');
    expect(text('.legend')).toBe('Fonds détenus +2500 €');
  });

  it('shows the countries as shares of the whole', () => {
    unfold('exposure');
    expect(text('#exposure-detail')).toMatch(/États-Unis ?73 %.*Autres ?27 %/);
  });

  it('applies a past crash to the stocks only', () => {
    unfold('crash');
    expect(text('#crash-detail dl')).toContain('Actions aujourd’hui60000 €');
    expect(text('#crash-detail dl')).toContain('49600 €');
  });

  it('says which fund lacks its fees instead of counting them as zero', () => {
    unfold('costs');
    expect(text('[data-testid="costs"] .notice')).toContain('Frais à compléter : S&P 500');
  });

  it('explains the tax of the year line by line', () => {
    unfold('costs');
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('[data-testid="yearly-tax"]')?.click();
    expect(open.mock.calls[0][1].data.blocks[0].steps.at(-1)).toMatchObject({ label: 'Impôt à prévoir', amount: '0 €' });
  });

  it('says so when the comparison cannot be loaded', () => {
    current.set(null);
    error.set(new Error('down'));
    fixture.detectChanges();
    expect(text('[data-testid="market-comparison"] [role="alert"]')).toContain('n’a pas pu être chargée');
  });
});
