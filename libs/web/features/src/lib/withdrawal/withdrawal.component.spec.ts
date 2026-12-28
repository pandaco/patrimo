import { signal } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { Envelope, EnvelopeService, ExchangeRateService, Transaction, TransactionService, WealthOverviewService } from '@patrimo/data-access';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WithdrawalComponent } from './withdrawal.component';

const accounts = [
  { id: 'cto', glyph: 'cto', label: 'Compte-titres', openedAt: '2020-01-01' },
  { id: 'pea', glyph: 'pea', label: 'PEA', openedAt: '2025-06-26' },
  { id: 'av', glyph: 'av', label: 'Assurance vie', openedAt: '2015-03-01', declaredContributions: 40_000 },
  { id: 'empty', glyph: 'av', label: 'Contrat vide', openedAt: '2025-03-01' },
] as Envelope[];

describe('WithdrawalComponent', () => {
  const query = signal(convertToParamMap({}));
  let fixture: ComponentFixture<WithdrawalComponent>;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T12:00:00Z') });
    localStorage.removeItem('patrimo.taxHousehold');
    query.set(convertToParamMap({}));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useFactory: () => ({ queryParamMap: toObservable(query), snapshot: { queryParamMap: query() } }) },
        { provide: EnvelopeService, useValue: { loading: signal(false), all: signal(accounts) } },
        { provide: TransactionService, useValue: { loading: signal(false), all: signal([
          { id: '1', type: 'DEPOSIT', envelope: 'pea', amount: 80_000, fees: 0, taxes: 0, date: '2025-06-26' },
        ] as Transaction[]) } },
        { provide: WealthOverviewService, useValue: {
          overview: signal({}), error: signal(undefined), valueByAccount: signal(new Map([['cto', 5000], ['pea', 100_000], ['av', 60_000]])),
        } },
        { provide: ExchangeRateService, useValue: { format: (amount: number, digits: number) => `${amount.toFixed(digits)} €` } },
      ],
    });
    fixture = TestBed.createComponent(WithdrawalComponent);
    fixture.detectChanges();
  });
  afterEach(() => vi.useRealTimers());

  const root = () => fixture.nativeElement as HTMLElement;
  const text = (testId: string) => root().querySelector(`[data-testid="${testId}"]`)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const choose = (id: string, amount: number) => {
    fixture.componentInstance['accountId'].set(id);
    fixture.componentInstance['amount'].set(amount);
    fixture.detectChanges();
  };

  it('offers the PEA and life insurance only, the largest first', () => {
    const options = Array.from(root().querySelectorAll('[data-testid="withdrawal-account"] option')).map(option => option.textContent);
    expect(options).toEqual(['PEA', 'Assurance vie', 'Contrat vide']);
  });

  it('warns that a withdrawal closes a young PEA, then shows the pro rata after five years', () => {
    expect(text('withdrawal-result')).toContain('un retrait ferme ton PEA');
    // Tout sort : 20 000 € de gains à 31,4 %.
    expect(text('withdrawal-net')).toBe('93720.00 €');

    fixture.componentInstance['growth'].set(0);
    fixture.componentInstance['showLater'](true);
    fixture.detectChanges();
    // 20 % de gains dans 2 000 €, à 18,6 %.
    expect(text('withdrawal-net')).toBe('1925.60 €');
    expect(text('withdrawal-steps')).toMatch(/20,00\s% × 2000 €/);
    expect(text('withdrawal-steps')).toMatch(/18,6\s% × 400\.00 €/);
    expect(text('withdrawal-steps')).toContain('aucun après 5 ans');
  });

  it('comes back to today when the account changes', () => {
    fixture.componentInstance['showLater'](true);
    choose('empty', 2000);
    expect(fixture.componentInstance['later']()).toBe(false);
  });

  it('uses the yearly allowance of an old life insurance, and shows what spreading saves', () => {
    choose('av', 40_000);
    expect(text('withdrawal-net')).toBe('39345.00 €');
    expect(text('withdrawal-limit')).toBe('13800 €');
    const rows = Array.from(root().querySelectorAll('tbody tr')).map(row => row.textContent?.replace(/\s+/g, ' ').trim());
    expect(rows).toEqual(['1 an40000 €655 €39345 €', '2 ans20000 €310 €39690 €', '3 ans13333 €0 €40000 €']);

    fixture.componentInstance['setHousehold']('couple');
    fixture.detectChanges();
    expect(text('withdrawal-limit')).toBe('27600 €');
  });

  it('opens on the account of the address, and says when its amounts are missing', () => {
    query.set(convertToParamMap({ account: 'empty' }));
    fixture.detectChanges();
    expect(fixture.componentInstance['accountId']()).toBe('empty');
    expect(root().textContent).toContain('Il manque la valeur de ce compte');
  });
});
