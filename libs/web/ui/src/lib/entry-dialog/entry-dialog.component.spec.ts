import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import type { WealthOverviewDto } from '@patrimo/contracts';
import { Envelope, EnvelopeService, Etf, EtfService, ToastService, Transaction, TransactionService, WealthOverviewService } from '@patrimo/data-access';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EntryDialogComponent, EntryDialogData } from './entry-dialog.component';

const today = new Date().toLocaleDateString('sv-SE');
const accounts = [
  { id: 'pea', glyph: 'pea', label: 'PEA', broker: 'Fortuneo' },
  { id: 'av', glyph: 'av', label: 'Linxea', broker: 'Linxea', declaredValue: 1000, declaredContributions: 900, updatedOn: '2026-01-01' },
] as Envelope[];
const etfs = [
  { isin: 'AAA', ticker: 'AAA', name: 'Alpha', price: 20, pea: true },
  { isin: 'ESE', ticker: 'ESE', name: 'S&P 500', price: 30, pea: true },
] as Etf[];
const operations = [
  { id: '1', envelope: 'pea', etf: 'ESE', type: 'BUY', date: '2026-05-01', qty: 12, price: 25, fees: 0.99, taxes: 0, amount: 300 },
] as Transaction[];
const overview = {
  period: 'YTD', labels: [],
  lines: [{ id: 'av:euro-fund', envelopeId: 'av', isin: null, label: 'Linxea', assetType: 'euro-fund', value: 1000, openingValue: 1000, gain: null, capital: [], unrealisedGain: null, series: [] }],
} as WealthOverviewDto;

describe('EntryDialogComponent', () => {
  const create = vi.fn();
  const update = vi.fn();
  const close = vi.fn();
  const transfer = vi.fn();
  const correct = vi.fn();
  const priceOn = vi.fn();
  let fixture: ComponentFixture<EntryDialogComponent>;

  async function open(data: EntryDialogData | null = null, noted = operations): Promise<void> {
    TestBed.configureTestingModule({
      providers: [
        { provide: MatDialogRef, useValue: { close } },
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialog, useValue: { open: vi.fn() } },
        { provide: EnvelopeService, useValue: { all: signal(accounts), update } },
        { provide: EtfService, useValue: { all: signal(etfs), update: vi.fn(), priceOn } },
        { provide: TransactionService, useValue: { all: signal(noted), create, transfer, update: correct } },
        { provide: WealthOverviewService, useValue: { overview: signal(overview) } },
        { provide: ToastService, useValue: { success: vi.fn(), error: vi.fn() } },
      ],
    });
    fixture = TestBed.createComponent(EntryDialogComponent);
    fixture.detectChanges();
    // Les champs reçoivent leur valeur initiale juste après le premier affichage.
    await settle();
  }

  beforeEach(() => {
    create.mockReset().mockResolvedValue(undefined);
    update.mockReset().mockResolvedValue(undefined);
    close.mockReset();
    transfer.mockReset().mockResolvedValue(undefined);
    correct.mockReset().mockResolvedValue(undefined);
    priceOn.mockReset().mockResolvedValue(null);
  });

  const byId = <T extends HTMLElement>(id: string) => fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as T;
  async function settle(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }
  async function click(id: string): Promise<void> {
    byId(id).click();
    await settle();
  }
  async function type(id: string, value: string): Promise<void> {
    const input = byId<HTMLInputElement>(id);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await settle();
  }

  it('opens on a purchase already filled with the last account, support and price', async () => {
    await open();
    expect(byId<HTMLSelectElement>('entry-account').value).toBe('pea');
    expect(byId<HTMLSelectElement>('entry-support').value).toBe('ESE');
    expect(byId<HTMLInputElement>('entry-price').value).toBe('30');
  });

  it('repeats the last purchase at the price and date of today', async () => {
    await open();
    await click('entry-repeat');
    expect(byId('entry-total').textContent).toContain('360,99');
    await click('entry-save');
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      envelopeId: 'pea', etfIsin: 'ESE', type: 'BUY', date: today, quantity: 12, price: 30, fees: 0.99, amount: 360,
    }));
    expect(close).toHaveBeenCalledWith('saved');
  });

  it('names the fund, not its code, when offering to repeat a purchase', async () => {
    await open();
    expect(byId('entry-repeat').textContent).toContain('12 parts de S&P 500, PEA');
  });

  it('refuses to sell more than what is held', async () => {
    await open({ choice: 'sell' });
    await type('entry-quantity', '13');
    await click('entry-save');
    expect(create).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('12');
  });

  it('moves the hand-entered balance along with a deposit', async () => {
    await open({ choice: 'cash', envelopeId: 'av' });
    await type('entry-amount', '200');
    await click('entry-save');
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ envelopeId: 'av', type: 'DEPOSIT', amount: 200 }));
    expect(update).toHaveBeenCalledWith('av', { declaredValue: 1200, declaredContributions: 1100 });
  });

  it('gives the room left under the ceiling, and warns without blocking when it is exceeded', async () => {
    await open({ choice: 'cash', envelopeId: 'pea' });
    // Aucun versement saisi : les 300,99 € d'achats comptent dans le plafond.
    expect(byId('entry-ceiling').textContent).toContain('149 699,01 €');
    await type('entry-amount', '149700');
    expect(byId('entry-ceiling').textContent).toContain('dépasse le plafond');
    await click('entry-save');
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ type: 'DEPOSIT', amount: 149700 }));
  });

  it('opens already filled for one deposit, with nothing to chain after it', async () => {
    await open({ choice: 'cash', envelopeId: 'av', amount: 225 });
    expect(byId<HTMLInputElement>('entry-amount').value).toBe('225');
    expect(fixture.nativeElement.textContent).not.toContain('Enregistrer et continuer');
    await click('entry-save');
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ type: 'DEPOSIT', amount: 225 }));
    expect(close).toHaveBeenCalledWith('saved');
  });

  it('says nothing about a ceiling on an account that has none', async () => {
    await open({ choice: 'cash', envelopeId: 'av' });
    expect(byId('entry-ceiling')).toBeNull();
  });

  it('records the rise of a euro fund as interest', async () => {
    await open({ choice: 'value', envelopeId: 'av' });
    await type('entry-value', '1025');
    await click('entry-save');
    expect(update).toHaveBeenCalledWith('av', { declaredValue: 1025 });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ type: 'INTEREST', amount: 25, etfIsin: null }));
  });

  it('stays open and explains when saving fails', async () => {
    create.mockRejectedValue(new Error('down'));
    await open();
    await click('entry-repeat');
    await click('entry-save');
    expect(close).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('a échoué');
  });

  describe('the price of a past day', () => {
    it('is fetched when the date changes, and never replaces a typed one', async () => {
      priceOn.mockResolvedValue(27.5);
      await open();
      await type('entry-date', '2026-06-15');
      expect(priceOn).toHaveBeenCalledWith('ESE', '2026-06-15');
      expect(byId<HTMLInputElement>('entry-price').value).toBe('27.5');
      await type('entry-price', '27.8');
      await type('entry-date', '2026-06-12');
      expect(byId<HTMLInputElement>('entry-price').value).toBe('27.8');
      expect(priceOn).toHaveBeenCalledOnce();
    });

    it('stays empty when it is unknown, with a word about what to do', async () => {
      await open();
      await type('entry-date', '2026-06-15');
      expect(byId<HTMLInputElement>('entry-price').value).toBe('');
      expect(byId('entry-price-help').textContent).toContain('prix payé à saisir');
    });
  });

  describe('a purchase that the cash of the account does not cover', () => {
    const funded = [{ id: '0', envelope: 'pea', etf: null, type: 'DEPOSIT', date: '2026-04-30', qty: 1, price: null, fees: 0, taxes: 0, amount: 400 } as Transaction, ...operations];

    it('notes the missing payment first, already ticked, then the purchase', async () => {
      await open({ quantity: 12, etfIsin: 'ESE' }, funded);
      // 400 € versés, 300,99 € dépensés : 99,01 € d'espèces pour 360,99 € d'achat.
      expect(byId('entry-funding').textContent).toContain('Il manque 261,98 €');
      await click('entry-save');
      expect(create.mock.calls.map(([operation]) => [operation.type, operation.amount])).toEqual([['DEPOSIT', 261.98], ['BUY', 360]]);
      expect(close).toHaveBeenCalledWith('saved-with-deposit');
    });

    it('does not note the payment twice when the purchase fails and is retried', async () => {
      await open({ quantity: 12, etfIsin: 'ESE' }, funded);
      create.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('down'));
      await click('entry-save');
      expect(close).not.toHaveBeenCalled();
      await click('entry-save');
      expect(create.mock.calls.map(([operation]) => operation.type)).toEqual(['DEPOSIT', 'BUY', 'BUY']);
    });

    it('is offered without being ticked to someone who does not note their payments', async () => {
      await open({ quantity: 12, etfIsin: 'ESE' });
      expect(byId<HTMLInputElement>('entry-funding').querySelector('input')?.checked).toBe(false);
      await click('entry-save');
      expect(create).toHaveBeenCalledOnce();
    });
  });

  it('notes both sides of a transfer in one go, and moves both hand-entered balances', async () => {
    await open({ choice: 'cash', envelopeId: 'pea' });
    const other = byId<HTMLSelectElement>('entry-other');
    expect(Array.from(other.options).map(option => option.textContent)).toEqual(['Compte bancaire', 'Linxea']);
    other.value = 'av';
    other.dispatchEvent(new Event('change'));
    await type('entry-amount', '100');
    await click('entry-save');
    expect(transfer).toHaveBeenCalledWith({ fromEnvelopeId: 'av', toEnvelopeId: 'pea', date: today, amount: 100 });
    expect(create).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith('av', { declaredValue: 900, declaredContributions: 800 });
  });

  it('adds received interest to the balance, not to what was paid in', async () => {
    await open({ choice: 'income', envelopeId: 'av' });
    await type('entry-amount', '12.5');
    await click('entry-save');
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ envelopeId: 'av', type: 'INTEREST', etfIsin: null, amount: 12.5 }));
    expect(update).toHaveBeenCalledWith('av', { declaredValue: 1012.5 });
  });

  it('attaches a dividend to the fund that paid it', async () => {
    await open({ choice: 'income', envelopeId: 'pea' });
    await click('entry-dividend');
    await type('entry-amount', '8');
    await click('entry-save');
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ type: 'DIVIDEND', etfIsin: 'ESE', amount: 8 }));
  });

  describe('editing', () => {
    it('opens on what was noted, and keeps the exact amount when only the fees change', async () => {
      const transaction = { ...operations[0], amount: 300.02, taxes: 1 };
      await open({ transaction }, [transaction]);
      expect(fixture.nativeElement.querySelector('h2').textContent).toBe('Modifier l’opération');
      expect(byId('entry-choice-value')).toBeNull();
      expect(byId('entry-repeat')).toBeNull();
      expect(byId<HTMLInputElement>('entry-price').value).toBe('25');
      expect(byId<HTMLInputElement>('entry-taxes').value).toBe('1');
      await type('entry-fees', '1.5');
      await click('entry-save');
      expect(correct).toHaveBeenCalledWith('1', expect.objectContaining({ type: 'BUY', quantity: 12, price: 25, fees: 1.5, taxes: 1, amount: 300.02 }));
      expect(create).not.toHaveBeenCalled();
      await type('entry-quantity', '10');
      await click('entry-save');
      expect(correct).toHaveBeenLastCalledWith('1', expect.objectContaining({ quantity: 10, amount: 250 }));
    });

    it('lets a sale be corrected up to what was held before it', async () => {
      const sale = { ...operations[0], id: '2', type: 'SELL', date: '2026-06-01', qty: 12, price: 26, amount: 312 } as Transaction;
      await open({ transaction: sale }, [...operations, sale]);
      expect(byId<HTMLSelectElement>('entry-support').value).toBe('ESE');
      await type('entry-quantity', '13');
      await click('entry-save');
      expect(correct).not.toHaveBeenCalled();
      await type('entry-quantity', '11');
      await click('entry-save');
      expect(correct).toHaveBeenCalledWith('2', expect.objectContaining({ type: 'SELL', quantity: 11 }));
    });

    it('leaves a hand-entered balance alone, and says so', async () => {
      const deposit = { id: '3', envelope: 'av', etf: null, type: 'DEPOSIT', date: '2026-05-15', qty: 1, price: null, fees: 0, taxes: 0, amount: 100 } as Transaction;
      await open({ transaction: deposit }, [deposit]);
      expect(byId('entry-hand-entered')).not.toBeNull();
      expect(byId('entry-other')).toBeNull();
      await type('entry-amount', '150');
      await click('entry-save');
      expect(correct).toHaveBeenCalledWith('3', expect.objectContaining({ type: 'DEPOSIT', amount: 150 }));
      expect(update).not.toHaveBeenCalled();
    });
  });
});
