import { Type, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialogRef } from '@angular/material/dialog';
import type { UpdateUserPreferencesDto } from '@patrimo/contracts';
import { Envelope, EnvelopeService, Etf, EtfService, ExchangeRateService, PreferencesService, ToastService, Transaction, TransactionService } from '@patrimo/data-access';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MonthPlanService } from '../shared/month-plan.service';
import { RegularChoiceDialogComponent } from './regular-choice-dialog.component';
import { RegularConfirmDialogComponent } from './regular-confirm-dialog.component';
import { RegularOperationsService } from './regular-operations.service';

const operation = (date: string, amount: number, overrides: Partial<Transaction>) =>
  ({ id: date + amount, date, amount, fees: 0, taxes: 0, qty: 1, price: null, etf: null, transferId: null, ...overrides }) as Transaction;
const everyMonth = (day: string, amount: number, overrides: Partial<Transaction>) =>
  ['2026-10', '2026-11', '2026-12'].map(month => operation(`${month}-${day}`, amount, overrides));

const ACWI = 'cto|BUY|ACWI';
const ESE = 'pea|BUY|ESE';
const INTEREST = 'cto|INTEREST|';
const PAYMENT = 'av|DEPOSIT|';

describe('regular operations', () => {
  const noted = signal<Transaction[]>([]);
  const choices = signal<Record<string, boolean>>({});
  const create = vi.fn();
  const close = vi.fn();
  const save = vi.fn();
  let fixture: ComponentFixture<unknown>;

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-11T10:00:00') });
    noted.set([
      ...everyMonth('02', 80, { envelope: 'cto', type: 'BUY', etf: 'ACWI', qty: 0.4, price: 200 }),
      ...everyMonth('08', 476, { envelope: 'pea', type: 'BUY', etf: 'ESE', qty: 14, price: 34, fees: 1 }),
      ...everyMonth('01', 4, { envelope: 'cto', type: 'INTEREST' }),
      ...everyMonth('15', 200, { envelope: 'av', type: 'DEPOSIT' }),
      operation('2026-09-01', 5000, { envelope: 'cto', type: 'DEPOSIT' }), operation('2026-09-01', 1531, { envelope: 'pea', type: 'DEPOSIT' }),
    ]);
    choices.set({});
    close.mockReset();
    create.mockReset().mockResolvedValue(undefined);
    save.mockReset().mockImplementation(async ({ regularOperations }: UpdateUserPreferencesDto) => choices.set(regularOperations ?? {}));
    TestBed.configureTestingModule({
      providers: [
        { provide: MatDialogRef, useValue: { close } },
        { provide: EnvelopeService, useValue: { update: vi.fn(), all: signal([
          { id: 'cto', glyph: 'cto', label: 'CTO' }, { id: 'pea', glyph: 'pea', label: 'PEA' }, { id: 'av', glyph: 'av', label: 'Linxea' },
        ] as Envelope[]) } },
        { provide: EtfService, useValue: { all: signal([{ isin: 'ACWI', name: 'MSCI ACWI' }, { isin: 'ESE', name: 'S&P 500' }] as Etf[]),
          priceOn: async (isin: string) => (isin === 'ACWI' ? 250 : 35) } },
        { provide: TransactionService, useValue: { all: noted, create } },
        { provide: PreferencesService, useValue: { update: save, current: () => ({ monthlyTarget: 1000, allocationTargets: null, regularOperations: choices() }) } },
        { provide: ExchangeRateService, useValue: { format: (amount: number, digits: number) => `${amount.toFixed(digits)} €` } },
        { provide: ToastService, useValue: { success: vi.fn(), error: vi.fn() } },
      ],
    });
  });
  afterEach(() => vi.useRealTimers());

  async function open<T>(component: Type<T>): Promise<void> {
    fixture = TestBed.createComponent(component);
    await settle();
  }
  async function settle(): Promise<void> {
    fixture.detectChanges();
    // Les enregistrements s'enchaînent hors d'Angular : leur laisser le temps d'aboutir.
    await new Promise(resolve => setTimeout(resolve));
    fixture.detectChanges();
    await fixture.whenStable();
  }
  const root = () => fixture.nativeElement as HTMLElement;
  const rows = () => Array.from(root().querySelectorAll('li'));
  const row = (title: string) => rows().find(item => item.textContent?.includes(title)) as HTMLElement;
  const field = (title: string, name: string) => row(title).querySelector(`[data-testid="regular-${name}"]`) as HTMLInputElement;
  async function press(id: string): Promise<void> {
    (root().querySelector(`[data-testid="${id}"]`) as HTMLElement).click();
    await settle();
  }
  async function type(input: HTMLInputElement, value: string): Promise<void> {
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await settle();
  }
  const written = () => create.mock.calls.map(([item]) => [item.envelopeId, item.type, item.date, item.amount]);

  it('asks once about all of them, and remembers a no as well as a yes', async () => {
    await open(RegularChoiceDialogComponent);
    expect(rows().map(item => item.textContent?.trim())).toEqual([
      'IntérêtsCTO, vers le 1er, montant à saisir', 'Achat de MSCI ACWICTO, vers le 2, 80.00 €', 'Achat de S&P 500PEA, vers le 8, 14 parts', 'VersementLinxea, vers le 15, 200.00 €',
    ]);
    row('Versement').querySelector('input')?.click();
    await settle();
    await press('regular-choice-save');
    expect(choices()).toEqual({ [INTEREST]: true, [ACWI]: true, [ESE]: true, [PAYMENT]: false });
    expect(TestBed.inject(RegularOperationsService).unanswered()).toEqual([]);
  });

  it('prepares what is due, and only asks for the amount of the interest', async () => {
    choices.set({ [INTEREST]: true, [ACWI]: true, [ESE]: true, [PAYMENT]: true });
    await open(RegularConfirmDialogComponent);
    // Le versement est prévu le 15 : pas encore.
    expect(rows()).toHaveLength(3);
    // Le 2 janvier 2027 est un samedi : l'achat passe au lundi.
    expect(field('ACWI', 'date').value).toBe('2027-01-04');
    expect(field('ACWI', 'price').value).toBe('250');
    expect(field('S&P 500', 'quantity').value).toBe('14');

    await type(field('Intérêts', 'amount'), '3.2');
    await press('regular-confirm-save');
    // L'argent d'abord, puis les achats. Le PEA n'avait que 100 € : 391 € de versement en plus.
    expect(written()).toEqual([
      ['pea', 'DEPOSIT', '2027-01-08', 391], ['cto', 'INTEREST', '2027-01-01', 3.2],
      ['cto', 'BUY', '2027-01-04', 80], ['pea', 'BUY', '2027-01-08', 490],
    ]);
    expect(create.mock.calls[2][0]).toMatchObject({ quantity: 0.32, price: 250 });
    expect(close).toHaveBeenCalledOnce();
  });

  it('lets interest that is not known yet wait, without holding the rest back', async () => {
    choices.set({ [INTEREST]: true, [ACWI]: true });
    await open(RegularConfirmDialogComponent);
    await press('regular-confirm-save');
    expect(written()).toEqual([['cto', 'BUY', '2027-01-04', 80]]);
    noted.update(all => [...all, operation('2027-01-04', 80, { envelope: 'cto', type: 'BUY', etf: 'ACWI' })]);
    expect(TestBed.inject(RegularOperationsService).due().map(item => item.series.key)).toEqual([INTEREST]);

    await open(RegularConfirmDialogComponent);
    await press('regular-confirm-save');
    expect(root().querySelector('[role="alert"]')?.textContent).toContain('montant des intérêts');
  });

  it('leaves out for this month only what did not happen', async () => {
    choices.set({ [ACWI]: true });
    await open(RegularConfirmDialogComponent);
    row('ACWI').querySelector('input')?.click();
    await settle();
    await press('regular-confirm-save');
    expect(create).not.toHaveBeenCalled();
    const service = TestBed.inject(RegularOperationsService);
    expect(service.due()).toEqual([]);
    expect(service.isPrepared(service.all().find(series => series.key === ACWI) as never)).toBe(true);
  });

  it('keeps on screen what is not noted yet when saving fails half-way', async () => {
    choices.set({ [ACWI]: true, [ESE]: true });
    await open(RegularConfirmDialogComponent);
    (root().querySelector('[data-testid="regular-funding"] input') as HTMLElement).click();
    await settle();
    create.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('down'));
    await press('regular-confirm-save');
    expect(close).not.toHaveBeenCalled();
    expect(rows()).toHaveLength(1);
    await press('regular-confirm-save');
    expect(written().map(([account]) => account)).toEqual(['cto', 'pea', 'pea']);
  });

  it('sets aside in the month plan the money that already has a use', () => {
    const month = TestBed.inject(MonthPlanService);
    expect([month.placed(), month.upcoming(), month.left()]).toEqual([0, 0, 1000]);
    choices.set({ [INTEREST]: true, [ACWI]: true, [ESE]: true, [PAYMENT]: true });
    expect([month.upcoming(), month.left()]).toEqual([757, 243]);
    // Une fois l'achat noté, il passe de « à venir » à « placé ».
    noted.update(all => [...all, operation('2027-01-04', 80, { envelope: 'cto', type: 'BUY', etf: 'ACWI' })]);
    expect([month.placed(), month.upcoming(), month.left()]).toEqual([80, 677, 243]);
  });
});
