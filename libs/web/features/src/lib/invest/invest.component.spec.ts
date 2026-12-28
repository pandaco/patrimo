import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { Envelope, EnvelopeService, Etf, EtfService, ExchangeRateService, PreferencesService, ToastService, Transaction, TransactionService } from '@patrimo/data-access';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { InvestComponent } from './invest.component';

const fund = (overrides: Partial<Etf>): Etf => ({ isin: 'ESE', ticker: 'ESE', name: 'S&P 500', pea: true, alloc: 'Core', qty: 0, price: 10, ter: 0.1, ...overrides } as Etf);
const accounts = [
  { id: 'livret', glyph: 'livret', label: 'Livret A', broker: 'Banque', cash: 0 },
  { id: 'cto', glyph: 'cto', label: 'Compte-titres', broker: 'Courtier', cash: 0 },
  { id: 'pea', glyph: 'pea', label: 'PEA', broker: 'Fortuneo', cash: 40 },
] as Envelope[];

describe('InvestComponent', () => {
  const targets = signal<Record<string, number> | null>(null);
  const update = vi.fn();
  const open = vi.fn();
  let fixture: ComponentFixture<InvestComponent>;

  beforeEach(() => {
    targets.set({ ESE: 60, EM: 40 });
    update.mockReset().mockResolvedValue(undefined);
    open.mockReset();
    TestBed.configureTestingModule({
      providers: [
        { provide: EnvelopeService, useValue: { all: signal(accounts) } },
        { provide: EtfService, useValue: { loading: signal(false), all: signal([
          fund({ qty: 90 }), fund({ isin: 'EM', ticker: 'EM', name: 'Émergents', qty: 10 }), fund({ isin: 'OR', ticker: 'OR', name: 'Or', pea: false }),
        ]) } },
        { provide: TransactionService, useValue: { all: signal([
          { id: '1', type: 'BUY', envelope: 'pea', etf: 'ESE', date: '2026-12-01' }, { id: '2', type: 'BUY', envelope: 'cto', etf: 'OR', date: '2026-12-20' },
        ] as Transaction[]) } },
        { provide: PreferencesService, useValue: { loading: signal(false), update, current: () => ({
          monthlyTarget: 200, allocationTargets: targets() && { etf: targets(), strategic: { stocks: 100, bonds: 0 }, tactic: { core: 60, satellite: 40, bonds: 0 } },
        }) } },
        { provide: ExchangeRateService, useValue: { format: (amount: number, digits: number) => `${amount.toFixed(digits)} €` } },
        { provide: ToastService, useValue: { success: vi.fn(), error: vi.fn() } },
        { provide: MatDialog, useValue: { open } },
      ],
    });
    fixture = TestBed.createComponent(InvestComponent);
    fixture.detectChanges();
  });

  const root = () => fixture.nativeElement as HTMLElement;
  const text = (selector: string) => root().querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const button = (label: string) => Array.from(root().querySelectorAll('button')).find(item => item.textContent?.includes(label)) as HTMLButtonElement;

  it('starts from the monthly amount and the account where these funds are bought, not the first one', () => {
    expect(fixture.componentInstance['amount']()).toBe(200);
    expect(fixture.componentInstance['accountId']()).toBe('pea');
    expect(root().querySelectorAll('[data-testid="invest-account"] option')).toHaveLength(2);
  });

  it('puts the money on the fund that lags and says what is missing on the account', () => {
    const [ese, emerging] = Array.from(root().querySelectorAll('.orders li')).map(item => item.textContent?.replace(/\s+/g, ' ') ?? '');
    expect(ese).toContain('Rien à acheter');
    expect(emerging).toContain('20 parts');
    // 200 € d'achats, 0,99 € de frais chez Fortuneo, 40 € déjà sur le compte.
    expect(text('.notice')).toContain('verse 160.99 €');
  });

  it('opens the usual entry form, already filled, to record an order', () => {
    button('J’ai acheté').click();
    expect(open.mock.calls[0][1].data).toEqual({ choice: 'buy', envelopeId: 'pea', etfIsin: 'EM', quantity: 20 });
  });

  it('saves a new split only when it adds up to 100 %', async () => {
    button('Changer la répartition').click();
    fixture.detectChanges();
    fixture.componentInstance['setShare']('EM', 30);
    fixture.detectChanges();
    expect(button('Enregistrer').disabled).toBe(true);
    fixture.componentInstance['setShare']('ESE', 70);
    fixture.detectChanges();
    button('Enregistrer').click();
    await fixture.whenStable();
    expect(update.mock.calls[0][0].allocationTargets.etf).toEqual({ ESE: 70, EM: 30 });
  });

  it('asks which funds to buy when no split exists yet', () => {
    targets.set(null);
    fixture.detectChanges();
    expect(text('[data-testid="target-editor"] h2')).toContain('Quels fonds veux-tu acheter ?');
    expect(root().querySelector('[data-testid="invest-plan"]')).toBeNull();
  });
});
