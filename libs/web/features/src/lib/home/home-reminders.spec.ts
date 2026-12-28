import type { WealthLineDto } from '@patrimo/contracts';
import { describe, expect, it } from 'vitest';
import { ReminderAccount, homeReminders } from './home-reminders';

const NOW = new Date('2026-06-15T10:00:00Z');
const NO_DATES = new Map<string, string>();

const account = (overrides: Partial<ReminderAccount>): ReminderAccount => ({
  id: 'av', label: 'Linxea', broker: 'Linxea', glyph: 'av', openedAt: '2010-01-01',
  position: { missing: null, inconsistent: false }, ...overrides,
});
const line = (overrides: Partial<WealthLineDto>): WealthLineDto => ({
  id: 'line', envelopeId: 'av', isin: null, label: 'Linxea', assetType: 'euro-fund', value: 1000,
  gain: null, capitalBase: null, unrealisedGain: null, series: [], ...overrides,
});
const ids = (reminders: { id: string }[]) => reminders.map(reminder => reminder.id);

describe('homeReminders', () => {
  it('stays silent when everything is up to date', () => {
    const accounts = [account({ declaredValue: 1000, updatedOn: '2026-05-01' })];
    expect(homeReminders(accounts, [line({})], [], NO_DATES, NOW)).toEqual([]);
  });

  it('asks for the interest of a euro fund after a year, not before', () => {
    const at = (updatedOn: string) => ids(homeReminders([account({ declaredValue: 1000, updatedOn })], [line({})], [], NO_DATES, NOW));
    expect(at('2025-07-01')).toEqual([]);
    expect(at('2025-05-01')).toEqual(['euro-fund-line']);
  });

  it('counts from the last interest once operations are entered', () => {
    const operations = [
      { envelope: 'av', type: 'DEPOSIT', date: '2024-01-01' },
      { envelope: 'av', type: 'INTEREST', date: '2026-01-10' },
    ];
    expect(homeReminders([account({})], [line({})], operations, NO_DATES, NOW)).toEqual([]);
    expect(ids(homeReminders([account({})], [line({})], operations.slice(0, 1), NO_DATES, NOW))).toEqual(['euro-fund-line']);
  });

  it('flags a private equity value older than six months', () => {
    const fcpr = line({ id: 'fcpr', isin: 'FCPR', label: 'FCPR Avenir', assetType: 'private-equity' });
    const at = (date: string) => homeReminders([account({})], [fcpr], [], new Map([['FCPR', date]]), NOW);
    expect(at('2026-02-01')).toEqual([]);
    expect(at('2025-10-15')[0]).toMatchObject({ text: 'FCPR Avenir : valeur saisie il y a 8 mois', action: 'value' });
  });

  it('puts what distorts an amount first and never shows more than three', () => {
    const accounts = ['a', 'b', 'c', 'd'].map(id => account({ id, label: id, position: { missing: 'contributions', inconsistent: false } }));
    const reminders = homeReminders([
      account({ declaredValue: 1000, updatedOn: '2024-01-01' }), ...accounts,
    ], [line({})], [], NO_DATES, NOW);
    expect(ids(reminders)).toEqual(['missing-a', 'missing-b', 'missing-c']);
  });
});
