import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AccountTargetDto, EURO_FUND } from '@patrimo/contracts';
import { Etf, ExchangeRateService } from '@patrimo/data-access';
import { beforeEach, describe, expect, it } from 'vitest';
import { SplitWizardComponent, WizardAccount, WizardAnswer } from './split-wizard.component';

const fund = (overrides: Partial<Etf>): Etf => ({ isin: 'ESE', name: 'S&P 500', pea: true, qty: 1, price: 10, ...overrides } as Etf);
const accounts: WizardAccount[] = [
  { id: 'pea', glyph: 'pea', code: 'P', label: 'PEA', value: 65_000, holdings: { ESE: 48_750, EM: 16_250 } },
  { id: 'av', glyph: 'av', code: 'A', label: 'Assurance vie', value: 35_000, holdings: { [EURO_FUND]: 35_000 } },
  { id: 'cto', glyph: 'cto', code: 'C', label: 'Compte-titres', value: 20_000, holdings: { OR: 20_000 } },
];

describe('SplitWizardComponent', () => {
  let fixture: ComponentFixture<SplitWizardComponent>;
  let answers: WizardAnswer[];

  const open = (inputs: { accounts?: WizardAccount[]; saved?: AccountTargetDto[]; firstTime?: boolean } = {}) => {
    fixture = TestBed.createComponent(SplitWizardComponent);
    fixture.componentRef.setInput('accounts', inputs.accounts ?? accounts);
    fixture.componentRef.setInput('funds', [fund({}), fund({ isin: 'EM', name: 'Émergents' }), fund({ isin: 'OR', name: 'Or', pea: false })]);
    fixture.componentRef.setInput('saved', inputs.saved ?? []);
    fixture.componentRef.setInput('firstTime', inputs.firstTime ?? true);
    fixture.componentRef.setInput('initialAmount', 750);
    answers = [];
    fixture.componentInstance.completed.subscribe(answer => answers.push(answer));
    fixture.detectChanges();
  };
  beforeEach(() => TestBed.configureTestingModule({
    providers: [{ provide: ExchangeRateService, useValue: { format: (amount: number, digits: number) => `${amount.toFixed(digits)} €` } }],
  }));

  const root = () => fixture.nativeElement as HTMLElement;
  const question = () => root().querySelector('h2')?.textContent?.trim() ?? '';
  const next = () => root().querySelector('[data-testid="wizard-next"]') as HTMLButtonElement;
  const go = () => { next().click(); fixture.detectChanges(); };
  const type = (key: string, value: number) => {
    const input = root().querySelector(`[id="share-${key}"]`) as HTMLInputElement;
    input.value = String(value);
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const uncheck = (index: number) => {
    (root().querySelectorAll('input[type="checkbox"]')[index] as HTMLInputElement).click();
    fixture.detectChanges();
  };

  it('asks one question at a time, from the accounts to the amount', async () => {
    open();
    expect(question()).toBe('Sur quels comptes veux-tu investir ?');
    uncheck(2);
    go();
    expect(question()).toBe('Quelle part pour chaque compte ?');
    // Il part de ce qui est détenu ; avec deux comptes, l'autre part se complète.
    expect(fixture.componentInstance['shares']()).toEqual({ pea: 65, av: 35 });
    await fixture.whenStable();
    type('av', 30);
    expect(fixture.componentInstance['shares']()).toEqual({ pea: 70, av: 30 });
    go();
    expect(question()).toContain('Que mettre dans PEA ?');
    go();
    expect(question()).toContain('Que mettre dans Assurance vie ?');
    expect(root().textContent).toContain('Fonds euros');
    go();
    expect(question()).toBe('Combien veux-tu investir cette fois ?');
    expect(next().textContent).toContain('Voir les propositions');
    go();
    expect(answers).toEqual([{ amount: 750, accounts: [
      { accountId: 'pea', share: 70, funds: { ESE: 75, EM: 25 } },
      { accountId: 'av', share: 30, funds: { [EURO_FUND]: 100 } },
    ] }]);
  });

  it('does not go on until the shares add up to 100 %', async () => {
    open();
    go();
    await fixture.whenStable();
    type('pea', 10);
    expect(next().disabled).toBe(true);
    expect(root().querySelector('[role="status"]')?.textContent).toMatch(/Il manque|de trop/);
  });

  it('offers a PEA only the funds it can hold, and the fonds euros to a life insurance', () => {
    open();
    const names = (account: WizardAccount) => fixture.componentInstance['addable'](account).map(item => item.label);
    fixture.componentInstance['setFunds']('pea', {});
    fixture.componentInstance['setFunds']('av', {});
    expect(names(accounts[0])).toEqual(['Émergents', 'S&P 500']);
    expect(names(accounts[1])).toEqual(['Fonds euros', 'Émergents', 'Or', 'S&P 500']);
  });

  it('starts again from the saved answers', () => {
    open({ firstTime: false, saved: [
      { accountId: 'pea', share: 80, funds: { ESE: 100 } }, { accountId: 'av', share: 20, funds: { [EURO_FUND]: 100 } },
    ] });
    expect(fixture.componentInstance['selected']()).toEqual(['pea', 'av']);
    expect(fixture.componentInstance['shares']()).toEqual({ pea: 80, av: 20 });
    expect(fixture.componentInstance['fundShares']()['pea']).toEqual({ ESE: 100 });
  });

  it('does not ask what to put in an account that receives nothing', async () => {
    open({ accounts: accounts.slice(0, 2) });
    go();
    await fixture.whenStable();
    type('av', 0);
    go();
    expect(question()).toContain('Que mettre dans PEA ?');
    go();
    expect(question()).toBe('Combien veux-tu investir cette fois ?');
    go();
    expect(answers[0].accounts).toEqual([{ accountId: 'pea', share: 100, funds: { ESE: 75, EM: 25 } }]);
  });

  it('starts from what is held when every account of the split was deleted', () => {
    open({ firstTime: false, saved: [] });
    expect(fixture.componentInstance['selected']()).toEqual(['pea', 'av', 'cto']);
  });

  it('skips the questions about accounts when there is only one', () => {
    open({ accounts: [accounts[0]] });
    expect(question()).toContain('Que mettre dans PEA ?');
    go();
    go();
    expect(answers[0].accounts).toEqual([{ accountId: 'pea', share: 100, funds: { ESE: 75, EM: 25 } }]);
  });
});
