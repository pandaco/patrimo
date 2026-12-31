import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import type { EtfDto } from '@patrimo/contracts';
import { EtfService, ToastService } from '@patrimo/data-access';
import { describe, expect, it, vi } from 'vitest';
import { EtfDialogComponent, EtfDialogData } from './etf-dialog.component';

const quoted = { symbol: 'ESE.PA', name: 'BNP Paribas Easy S&P 500', exchange: 'Paris', currency: 'EUR', price: 34.1, ter: null };
const saved = {
  isin: 'FR0011550185', ticker: 'ESE', name: 'S&P 500', ter: 0.12, currency: 'EUR', distrib: 'Capitalisant', pea: true,
  alloc: 'Satellite', assetType: 'stocks', valuation: null,
} as unknown as EtfDto;

describe('EtfDialogComponent', () => {
  const lookup = vi.fn();
  const metadata = vi.fn();
  const create = vi.fn();
  const update = vi.fn();
  const close = vi.fn();
  let fixture: ComponentFixture<EtfDialogComponent>;

  async function open(data: EtfDialogData | null = null): Promise<void> {
    lookup.mockReset().mockResolvedValue([{ ...quoted, symbol: 'ESE.MI', currency: 'USD' }, quoted]);
    metadata.mockReset().mockResolvedValue({ ter: 0.12, repli: 'Synthétique', distrib: 'Capitalisant', issuer: 'BNP' });
    create.mockReset().mockResolvedValue(saved);
    update.mockReset().mockResolvedValue(saved);
    close.mockReset();
    TestBed.configureTestingModule({
      providers: [
        { provide: MatDialogRef, useValue: { close } },
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: EtfService, useValue: { lookup, metadata, create, update } },
        { provide: ToastService, useValue: { success: vi.fn() } },
      ],
    });
    fixture = TestBed.createComponent(EtfDialogComponent);
    fixture.detectChanges();
    await settle();
  }

  const byId = <T extends HTMLElement>(id: string) => fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as T;
  async function settle(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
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
  const problem = () => fixture.nativeElement.querySelector('[role="alert"]')?.textContent;

  it('fills everything from the ISIN alone', async () => {
    await open({ pea: true });
    await type('fund-query', 'fr0011550185');
    await click('fund-search');
    // Coté en euros de préférence, et le code n'est pas redemandé.
    expect(byId('fund-found').textContent).toContain('ESE.PA · Paris');
    expect(byId('fund-isin')).toBeNull();
    expect(byId<HTMLInputElement>('fund-fees').value).toBe('0.12');
    await click('fund-save');
    expect(create).toHaveBeenCalledWith({
      isin: 'FR0011550185', ticker: 'ESE.PA', name: quoted.name, ter: 0.12, currency: 'EUR', distrib: 'Capitalisant',
      pea: true, alloc: 'Core', repli: 'Synthétique', issuer: 'BNP',
    });
    expect(close).toHaveBeenCalledWith(saved);
  });

  it('asks for the ISIN after a search by name, and accepts unknown fees', async () => {
    await open();
    metadata.mockRejectedValue(new Error('unknown'));
    await type('fund-query', 'S&P 500');
    await click('fund-search');
    (fixture.nativeElement.querySelectorAll('[data-testid="fund-results"] button')[1] as HTMLElement).click();
    await settle();
    await click('fund-save');
    expect(problem()).toContain('code ISIN');
    await type('fund-isin', 'FR0011550185');
    await click('fund-save');
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ isin: 'FR0011550185', ter: 0, pea: false }));
  });

  it('adds a fund that has no price, with the value of the statement', async () => {
    await open();
    await click('fund-unquoted');
    await type('fund-name', 'Private Equity');
    await type('fund-isin', 'FR0013301546');
    await click('fund-save');
    expect(problem()).toContain('valeur d’une part');
    await type('fund-manual-price', '104.5');
    await click('fund-save');
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ ticker: 'FR0013301546', name: 'Private Equity', manualPrice: 104.5 }));
  });

  it('takes the name of a fund known by its code but without a price', async () => {
    await open();
    lookup.mockResolvedValue([{ symbol: '', name: 'FCPE Actions', exchange: '', currency: null, price: null, ter: null, unquoted: true }]);
    await type('fund-query', 'FR0013301546');
    await click('fund-search');
    await type('fund-manual-price', '12.5');
    await click('fund-save');
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ isin: 'FR0013301546', ticker: 'FR0013301546', name: 'FCPE Actions', manualPrice: 12.5 }));
  });

  it('keeps what is not on screen when editing', async () => {
    await open({ etf: saved });
    await type('fund-fees', '0.15');
    await click('fund-save');
    expect(update).toHaveBeenCalledWith('FR0011550185', expect.objectContaining({ ter: 0.15, alloc: 'Satellite', assetType: 'stocks' }));
    expect(update.mock.calls[0][1]).not.toHaveProperty('manualPrice');
  });

  it('explains a refusal in plain French', async () => {
    await open();
    await type('fund-query', 'FR0011550185');
    await click('fund-search');
    create.mockRejectedValue(new HttpErrorResponse({ status: 409 }));
    await click('fund-save');
    expect(problem()).toBe('Ce fonds est déjà dans la liste.');
  });
});
