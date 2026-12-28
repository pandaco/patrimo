import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { MarketComparisonDto, WealthLineDto } from '@patrimo/contracts';
import {
  EnvelopeService, ExchangeRateService, ExposureService, PerformanceService, PeriodService, PreferencesService, TransactionService, WealthOverviewService,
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
  let fixture: ComponentFixture<AnalysisComponent>;

  beforeEach(() => {
    current.set(comparison);
    error.set(undefined);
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
        { provide: TransactionService, useValue: { all: signal([]) } },
        { provide: PreferencesService, useValue: { current: () => ({ monthlyTarget: 750 }) } },
        { provide: ExchangeRateService, useValue: { format: (amount: number) => `${Math.round(amount)} €` } },
      ],
    });
    fixture = TestBed.createComponent(AnalysisComponent);
    fixture.detectChanges();
  });

  const text = (selector: string) => (fixture.nativeElement as HTMLElement).querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  it('answers whether the funds beat the market, in euros', () => {
    expect(text('[data-testid="market-verdict"]')).toBe('Non : 3700 € de moins que le MSCI World depuis le 1er janv.');
    current.set({ ...comparison, benchmarkGain: [0, 2000] });
    fixture.detectChanges();
    expect(text('[data-testid="market-verdict"]')).toContain('Oui : 500 € de plus');
  });

  it('shows the gain alone when the index has no price that far back', () => {
    current.set({ ...comparison, benchmarkGain: null });
    fixture.detectChanges();
    expect(text('[data-testid="market-verdict"]')).toBe('');
    expect(text('[data-testid="market-comparison"]')).toContain('Pas de cours de l’indice');
  });

  it('shows the countries as shares of the whole', () => {
    expect(text('[data-testid="exposure"]')).toMatch(/États-Unis ?73 %.*Autres ?27 %/);
  });

  it('applies a past crash to the stocks only', () => {
    expect(text('[data-testid="crash"] .answer')).toBe('Comme en 2020, tu perdrais 20400 €');
    expect(text('[data-testid="crash"] dl')).toContain('49600 €');
  });

  it('says which fund lacks its fees instead of counting them as zero', () => {
    expect(text('[data-testid="yearly"] .notice')).toContain('Frais à compléter : S&P 500');
  });

  it('says so when the comparison cannot be loaded', () => {
    current.set(null);
    error.set(new Error('down'));
    fixture.detectChanges();
    expect(text('[data-testid="market-comparison"] [role="alert"]')).toContain('n’a pas pu être chargée');
  });
});
