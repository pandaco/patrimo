import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { AllocationTargetsDto, EURO_FUND, WealthLineDto } from '@patrimo/contracts';
import { Envelope, EnvelopeService, Etf, EtfService, ExchangeRateService, PreferencesService, ToastService, Transaction, TransactionService, WealthOverviewService, valuesByAccount } from '@patrimo/data-access';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { InvestComponent } from './invest.component';

const fund = (overrides: Partial<Etf>): Etf => ({ isin: 'ESE', ticker: 'ESE', name: 'S&P 500', pea: true, alloc: 'Core', qty: 0, price: 10, ter: 0.1, ...overrides } as Etf);
const envelopes = [
  { id: 'livret', glyph: 'livret', code: 'L', label: 'Livret A', broker: 'Banque', cash: 0 },
  { id: 'cto', glyph: 'cto', code: 'C', label: 'Compte-titres', broker: 'Courtier', cash: 0 },
  { id: 'pea', glyph: 'pea', code: 'P', label: 'PEA', broker: 'Fortuneo', cash: 40 },
  { id: 'av', glyph: 'av', code: 'A', label: 'Assurance vie', broker: 'Linxea', cash: 500 },
] as Envelope[];
const line = (envelopeId: string, isin: string | null, value: number) => ({ id: `${envelopeId}:${isin}`, envelopeId, isin, value } as WealthLineDto);
const former: AllocationTargetsDto = { strategic: { stocks: 100, bonds: 0 }, tactic: { core: 60, satellite: 40, bonds: 0 }, etf: { ESE: 60, EM: 40 } };
const perAccount: AllocationTargetsDto = { ...former, accounts: [
  { accountId: 'pea', share: 70, funds: { ESE: 60, EM: 40 } }, { accountId: 'av', share: 30, funds: { [EURO_FUND]: 100 } },
] };

const past = [
  { id: '1', type: 'BUY', envelope: 'pea', etf: 'ESE', date: '2025-12-01', amount: 900, fees: 0, taxes: 0 },
  { id: '2', type: 'BUY', envelope: 'cto', etf: 'OR', date: '2025-12-20', amount: 10, fees: 0, taxes: 0 },
] as Transaction[];

describe('InvestComponent', () => {
  const targets = signal<AllocationTargetsDto | null>(null);
  const lines = signal<WealthLineDto[]>([]);
  const operations = signal<Transaction[]>([]);
  const update = vi.fn();
  const open = vi.fn();
  let closed: Subject<string | undefined>;
  let fixture: ComponentFixture<InvestComponent>;

  beforeEach(() => {
    localStorage.clear();
    targets.set(perAccount);
    operations.set(past);
    lines.set([line('pea', 'ESE', 900), line('pea', 'EM', 100), line('av', null, 500)]);
    update.mockReset().mockResolvedValue(undefined);
    closed = new Subject();
    open.mockReset().mockReturnValue({ afterClosed: () => closed });
    TestBed.configureTestingModule({
      providers: [
        { provide: EnvelopeService, useValue: { loading: signal(false), all: signal(envelopes) } },
        { provide: EtfService, useValue: { loading: signal(false), all: signal([
          fund({}), fund({ isin: 'EM', ticker: 'EM', name: 'Émergents' }), fund({ isin: 'OR', ticker: 'OR', name: 'Or', pea: false }),
        ]) } },
        { provide: TransactionService, useValue: { loading: signal(false), all: operations } },
        { provide: WealthOverviewService, useValue: {
          overview: signal({}), error: signal(undefined), lines, valueByAccount: () => valuesByAccount(lines()),
        } },
        { provide: PreferencesService, useValue: { loading: signal(false), update, current: () => ({ monthlyTarget: 200, allocationTargets: targets() }) } },
        { provide: ExchangeRateService, useValue: { format: (amount: number, digits: number) => `${amount.toFixed(digits)} €` } },
        { provide: ToastService, useValue: { success: vi.fn(), error: vi.fn() } },
        { provide: MatDialog, useValue: { open } },
      ],
    });
    fixture = TestBed.createComponent(InvestComponent);
    fixture.detectChanges();
  });

  const root = () => fixture.nativeElement as HTMLElement;
  const all = (selector: string) => Array.from(root().querySelectorAll(selector)).map(item => item.textContent?.replace(/\s+/g, ' ').trim() ?? '');
  const button = (label: string) => Array.from(root().querySelectorAll('button')).find(item => item.textContent?.includes(label)) as HTMLButtonElement;
  const press = (label: string) => { button(label).click(); fixture.detectChanges(); };

  it('offers two proposals: catch up on the split, or cut this payment', () => {
    const [catchUp, split] = all('.choices button');
    // 1 700 € en tout : le PEA doit peser 1 190 €, l'assurance vie 510 €.
    expect(catchUp).toContain('PEA190 €');
    expect(catchUp).toContain('Assurance vie10 €');
    expect(split).toContain('PEA140 €');
    expect(split).toContain('Assurance vie60 €');
    expect(button('Rattraper').getAttribute('aria-pressed')).toBe('true');
  });

  it('says what to pay in, then what to buy in each account', () => {
    const [pea, lifeInsurance] = all('[data-testid="invest-plan"]');
    // 40 € sont déjà sur le PEA.
    expect(pea).toContain('Verser sur le compte40.00 € y sont déjà150');
    expect(pea).toContain('Émergents');
    expect(pea).toContain('19 parts');
    expect(lifeInsurance).toContain('L’argent va sur le fonds euros');
    expect(lifeInsurance).toContain('10.00 €');
  });

  it('counts the fees in what is left on the account', () => {
    // 190 € : 19 parts à 10 €. Les frais ne tiennent plus dedans, ils s'ajoutent au versement.
    const [pea] = fixture.componentInstance['steps']();
    expect(pea.left).toBe(0);
    expect(pea.deposit).toBeCloseTo(pea.spent + pea.fees - 40);
  });

  describe('with operations already noted this month', () => {
    const today = new Date().toLocaleDateString('sv-SE');
    const noted = (envelope: string, type: string, amount: number) =>
      ({ id: `${envelope}${type}`, type, envelope, etf: null, date: today, amount, fees: 0, taxes: 0 }) as unknown as Transaction;
    const amount = () => (root().querySelector('[data-testid="invest-amount"]') as HTMLInputElement).value;
    const show = async (...added: Transaction[]) => {
      operations.set([...past, ...added]);
      fixture.detectChanges();
      await fixture.whenStable();
    };

    it('asks only for the rest of the month', async () => {
      await show(noted('pea', 'DEPOSIT', 100), noted('pea', 'BUY', 100), noted('av', 'DEPOSIT', 40), noted('cto', 'BUY', 500));
      expect(amount()).toBe('60');
      expect(all('[data-testid="invest-month"]')[0]).toBe('Sur les 200 € prévus ce mois-ci : 140 € déjà placés.');
    });

    it('says when the month is done, and still takes another amount', async () => {
      await show(noted('av', 'DEPOSIT', 300));
      expect(amount()).toBe('');
      expect(all('[data-testid="invest-month"]')[0]).toContain('C’est fait pour ce mois-ci');
      expect(all('[data-testid="invest-plan"]')).toEqual([]);
      press('Préparer le mois prochain');
      expect(fixture.componentInstance['amount']()).toBe(200);
      expect(all('[data-testid="invest-plan"]')).not.toEqual([]);
    });

    it('keeps the amount while its own operations are being noted', async () => {
      press('Versement fait');
      closed.next('saved');
      await show(noted('pea', 'BUY', 150));
      expect(amount()).toBe('200');
    });
  });

  it('follows the chosen proposal', () => {
    press('Partager');
    expect(all('[data-testid="invest-plan"] h2')).toEqual(['PEA 140 €', 'Assurance vie 60 €']);
  });

  it('opens the usual entry form, already filled, and keeps the proposal once something is noted', () => {
    press('Versement fait');
    expect(open.mock.calls[0][1].data).toMatchObject({ choice: 'cash', envelopeId: 'pea' });
    // Le versement est enregistré : la valeur du compte change avant que la fenêtre se ferme.
    lines.set([line('pea', 'ESE', 900), line('pea', 'EM', 100), line('pea', null, 150), line('av', null, 500)]);
    closed.next('saved');
    fixture.detectChanges();
    expect(all('[data-testid="invest-plan"] h2')).toEqual(['PEA 190 €', 'Assurance vie 10 €']);
    expect(all('.noted')).toEqual(['Noté']);

    press('Achat fait');
    expect(open.mock.calls[1][1].data).toEqual({ choice: 'buy', envelopeId: 'pea', etfIsin: 'EM', quantity: 19 });
  });

  it('starts over with fresh values when the amount changes', () => {
    press('Versement fait');
    closed.next('saved');
    fixture.componentInstance['setAmount'](300);
    fixture.detectChanges();
    expect(all('.noted')).toEqual([]);
  });

  it('keeps a former split, by fund only, on the account where these funds are bought', () => {
    targets.set(former);
    fixture.detectChanges();
    expect(all('.choices button')).toEqual([]);
    expect(all('[data-testid="invest-plan"] h2')).toEqual(['PEA 200 €']);
  });

  it('asks the questions when no split exists yet, and saves the answers', async () => {
    targets.set(null);
    fixture.detectChanges();
    expect(root().querySelector('[data-testid="split-wizard"]')).not.toBeNull();
    expect(root().querySelector('[data-testid="invest-plan"]')).toBeNull();

    await fixture.componentInstance['save']({ amount: 900, accounts: [{ accountId: 'pea', share: 100, funds: { ESE: 100 } }] });
    expect(update.mock.calls[0][0].allocationTargets).toMatchObject({ etf: { ESE: 100 }, accounts: [{ accountId: 'pea', share: 100 }] });
    expect(fixture.componentInstance['amount']()).toBe(900);
  });

  it('marks the payment as noted too when the purchase came with it', () => {
    button('Achat fait').click();
    closed.next('saved-with-deposit');
    fixture.detectChanges();
    expect(root().querySelector('[data-testid="invest-deposit"] .noted')).not.toBeNull();
  });

  it('warns about a monthly purchase that goes against the split, until the user keeps it', () => {
    const months = Array.from({ length: 3 }, (_, index) => {
      const date = new Date();
      date.setDate(1);
      date.setMonth(date.getMonth() - index);
      return { id: `m${index}`, type: 'BUY', envelope: 'pea', etf: 'ESE', date: date.toLocaleDateString('sv-SE'), qty: 10, amount: 100, fees: 0, taxes: 0 } as Transaction;
    });
    expect(root().querySelector('[data-testid="invest-against-split"]')).toBeNull();
    operations.set(months);
    fixture.detectChanges();
    const [notice] = all('[data-testid="invest-against-split"]');
    expect(notice).toContain('S&P 500 pèse 90 % du compte PEA, pour 60 % visés.');
    expect(notice).toContain('Le plus en retard : Émergents, 10 % pour 40 %.');
    press('Garder ainsi');
    expect(root().querySelector('[data-testid="invest-against-split"]')).toBeNull();
  });
});
