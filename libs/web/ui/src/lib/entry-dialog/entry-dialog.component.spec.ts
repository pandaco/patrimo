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
  let fixture: ComponentFixture<EntryDialogComponent>;

  async function open(data: EntryDialogData | null = null): Promise<void> {
    TestBed.configureTestingModule({
      providers: [
        { provide: MatDialogRef, useValue: { close } },
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialog, useValue: { open: vi.fn() } },
        { provide: EnvelopeService, useValue: { all: signal(accounts), update } },
        { provide: EtfService, useValue: { all: signal(etfs), update: vi.fn() } },
        { provide: TransactionService, useValue: { all: signal(operations), create } },
        { provide: WealthOverviewService, useValue: { overview: signal(overview) } },
        { provide: ToastService, useValue: { success: vi.fn() } },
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
});
