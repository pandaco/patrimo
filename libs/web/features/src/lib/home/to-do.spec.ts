import type { WealthLineDto } from '@patrimo/contracts';
import { describe, expect, it } from 'vitest';
import { ToDoAccount, ToDoContext, toDoList } from './to-do';

const SUMMER = new Date(2026, 6, 15);
const DECEMBER = new Date(2026, 11, 1);

const account = (overrides: Partial<ToDoAccount>): ToDoAccount => ({
  id: 'av', label: 'Linxea', broker: 'Linxea', glyph: 'av', openedAt: '2010-01-01',
  position: { missing: null, inconsistent: false, gain: 0 }, contributions: { ceiling: null }, ...overrides,
});
const line = (overrides: Partial<WealthLineDto>): WealthLineDto => ({
  id: 'line', envelopeId: 'av', isin: null, label: 'Linxea', assetType: 'euro-fund', value: 1000,
  openingValue: 0, gain: null, capital: [], unrealisedGain: null, series: [], ...overrides,
});
const ceiling = (used: number, limit = 150_000) => ({ ceiling: { limit, used, remaining: limit - used, basis: 'payments' as const, sharedWith: null } });

const month = (target: number, placed: number, upcoming = 0) => ({ target, placed, upcoming, left: Math.max(0, target - placed - upcoming) });

function list(overrides: Partial<ToDoContext>, now = SUMMER) {
  return toDoList({
    accounts: [], lines: [], operations: [], valuationDates: new Map(), month: month(0, 0), regular: { due: [], unanswered: [] }, taxableSales: 0,
    wanted: { month: true, tax: true, ceiling: 80 }, euro: amount => `${amount} €`, ...overrides,
  }, now);
}
const ids = (overrides: Partial<ToDoContext>, now = SUMMER) => list(overrides, now).map(toDo => toDo.id);

describe('toDoList', () => {
  it('stays silent when everything is up to date', () => {
    expect(list({ accounts: [account({ declaredValue: 1000, updatedOn: '2026-05-01' })], lines: [line({})] })).toEqual([]);
  });

  describe('what is left to invest this month', () => {
    it('says how much, and what is already placed', () => {
      expect(list({ month: month(750, 580) })[0]).toMatchObject({
        text: '170 € encore à investir ce mois-ci', detail: '580 € déjà placés, sur les 750 € prévus.', action: 'invest',
      });
      expect(list({ month: month(750, 0) })[0].detail).toContain('Rien n’est encore placé');
    });

    it('counts the regular operations still to come, whose money already has a use', () => {
      expect(list({ month: month(750, 100, 476) })[0]).toMatchObject({
        text: '174 € encore à investir ce mois-ci', detail: '100 € déjà placés et 476 € réservés aux opérations régulières, sur les 750 € prévus.',
      });
    });

    it('forgets the few euros that a whole share cannot use', () => {
      expect(ids({ month: month(750, 720) })).toEqual([]);
    });

    it('comes back with each new month, even after « Plus tard »', () => {
      expect(ids({ month: month(750, 0) })).toEqual(['invest-2026-7']);
      expect(ids({ month: month(750, 0) }, DECEMBER)).toEqual(['invest-2026-12']);
    });
  });

  describe('operations that come back every month', () => {
    const due = [
      { id: 'a', title: 'Achat de MSCI ACWI', shortTitle: 'MSCI ACWI', date: '2027-01-04' },
      { id: 'b', title: 'Intérêts', shortTitle: 'intérêts CTO', date: '2027-01-01' },
    ];

    it('gathers in one line the ones to confirm', () => {
      expect(list({ regular: { due: due.slice(0, 1), unanswered: [] } })[0]).toMatchObject({
        action: 'confirm', text: 'Achat de MSCI ACWI : à confirmer', detail: 'Prévu le 4 janvier 2027. C’est déjà rempli.',
      });
      expect(list({ regular: { due, unanswered: [] } })).toEqual([expect.objectContaining({
        id: 'confirm-a,b', text: '2 opérations à confirmer', detail: 'MSCI ACWI, intérêts CTO.',
      })]);
    });

    it('asks once whether to prepare the ones it has just recognised, before what is left to invest', () => {
      const unanswered = [{ key: 'x', title: 'Versement' }];
      const [ask, invest] = list({ regular: { due: [], unanswered }, month: month(750, 0) });
      expect(ask).toMatchObject({ action: 'choose', text: 'Versement : ça revient chaque mois' });
      expect(invest.action).toBe('invest');
      expect(list({ regular: { due: [], unanswered: [...unanswered, { key: 'y', title: 'Intérêts' }] } })[0].text).toBe('2 opérations reviennent chaque mois');
    });
  });

  describe('tax deadlines', () => {
    it('says how long to wait before a withdrawal costs less', () => {
      const [pea] = list({ accounts: [account({ id: 'pea', label: 'PEA', glyph: 'pea', openedAt: '2021-08-01' })] });
      expect(pea).toMatchObject({ id: 'milestone-pea', detail: 'Le 1er août 2026, un retrait ne fermera plus le plan.' });
      expect(pea.text).toMatch(/^PEA : encore \d+ jours à attendre avant un retrait$/);
    });

    it('speaks of the allowance at the end of the year, only when it would serve', () => {
      const position = { missing: null, inconsistent: false, gain: 300 };
      expect(ids({ accounts: [account({ position })] }, DECEMBER)).toEqual(['allowance-2026']);
      expect(ids({ accounts: [account({ position })] })).toEqual([]);
      expect(ids({ accounts: [account({ position, openedAt: '2022-01-01' })] }, DECEMBER)).toEqual([]);
      expect(ids({ accounts: [account({})] }, DECEMBER)).toEqual([]);
    });

    it('speaks of losses only when there is a taxed sale to offset and a line that lost', () => {
      const cto = account({ id: 'cto', label: 'Compte-titres', glyph: 'cto', openedAt: '2024-01-01' });
      const lost = line({ envelopeId: 'cto', isin: 'OR', assetType: 'commodities', unrealisedGain: -40 });
      expect(ids({ accounts: [cto], lines: [lost], taxableSales: 320 }, DECEMBER)).toEqual(['losses-2026']);
      expect(ids({ accounts: [cto], lines: [lost], taxableSales: 28 }, DECEMBER)).toEqual([]);
      expect(ids({ accounts: [cto], lines: [line({ ...lost, unrealisedGain: 40 })], taxableSales: 320 }, DECEMBER)).toEqual([]);
    });

    it('asks for the tax return in spring', () => {
      const cto = account({ id: 'cto', glyph: 'cto' });
      expect(list({ accounts: [cto] }, new Date(2026, 4, 2))[0]).toMatchObject({ text: 'Revenus de 2025 à déclarer', action: 'done' });
      expect(ids({ accounts: [cto] })).toEqual([]);
    });
  });

  it('warns before a ceiling, not once the account is full', () => {
    const at = (used: number) => ids({ accounts: [account({ id: 'pea', glyph: 'pea', openedAt: '2010-01-01', contributions: ceiling(used) })] });
    expect(at(100_000)).toEqual([]);
    expect(at(130_000)).toEqual(['ceiling-pea']);
    expect(at(150_000)).toEqual([]);
  });

  describe('values without a price', () => {
    it('asks for the interest of a euro fund after a year, not before', () => {
      const at = (updatedOn: string) => ids({ accounts: [account({ declaredValue: 1000, updatedOn })], lines: [line({})] });
      expect(at('2025-08-01')).toEqual([]);
      expect(at('2025-05-01')).toEqual(['euro-fund-line']);
    });

    it('counts from the last interest once operations are entered', () => {
      const operations = [
        { envelope: 'av', type: 'DEPOSIT', date: '2024-01-01' },
        { envelope: 'av', type: 'INTEREST', date: '2026-01-10' },
      ];
      // Une autre banque : le rappel des fichiers n'a rien à voir ici.
      const insurer = account({ label: 'Assurance', broker: 'Assureur' });
      expect(ids({ accounts: [insurer], lines: [line({})], operations })).toEqual([]);
      expect(ids({ accounts: [insurer], lines: [line({})], operations: operations.slice(0, 1) })).toEqual(['euro-fund-line']);
    });

    it('flags a private equity value older than six months', () => {
      const fund = line({ id: 'fcpr', isin: 'FCPR', label: 'FCPR Avenir', assetType: 'private-equity' });
      const at = (date: string) => list({ accounts: [account({})], lines: [fund], valuationDates: new Map([['FCPR', date]]) });
      expect(at('2026-03-01')).toEqual([]);
      expect(at('2025-11-15')[0]).toMatchObject({ text: 'FCPR Avenir : sa valeur date', action: 'value' });
      expect(at('2025-11-15')[0].detail).toContain('il y a 8 mois');
    });
  });

  it('puts what distorts an amount first', () => {
    const missing = account({ id: 'b', label: 'B', position: { missing: 'contributions', inconsistent: false, gain: null } });
    expect(ids({ accounts: [account({ declaredValue: 1000, updatedOn: '2024-01-01' }), missing], lines: [line({})], month: month(750, 0) }))
      .toEqual(['missing-b', 'invest-2026-7', 'euro-fund-line']);
  });

  it('leaves out what was unticked in the settings, never what is missing', () => {
    const accounts = [account({ position: { missing: 'value', inconsistent: false, gain: null }, contributions: ceiling(149_000) })];
    expect(ids({ accounts, month: month(750, 0), wanted: { month: false, tax: false, ceiling: null } })).toEqual(['missing-av']);
  });

  it('asks once for the bank files when an account has had nothing for a month', () => {
    const accounts = [account({ id: 'pea', label: 'PEA Fortuneo', glyph: 'pea' }), account({ id: 'av', label: 'Linxea' })];
    const operations = [{ envelope: 'pea', type: 'BUY', date: '2026-05-01' }, { envelope: 'av', type: 'DEPOSIT', date: '2026-07-01' }];

    expect(list({ accounts, operations })).toEqual([expect.objectContaining({ id: 'statements-2026-7', text: 'PEA Fortuneo : à mettre à jour' })]);
  });
});
