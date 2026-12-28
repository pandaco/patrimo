import type { AccountContributions } from '@patrimo/contracts';
import { describe, expect, it } from 'vitest';
import { contributionRule } from './contribution-rule';

const none: AccountContributions = { payments: null, ceiling: null, gain: null };

describe('contributionRule', () => {
  it('gives each type of account its own rule', () => {
    expect(contributionRule('pea', none)).toContain('pas ta plus-value');
    expect(contributionRule('livret', none)).toContain('les intérêts s’ajoutent toujours');
    expect(contributionRule('av', none)).toContain('150 000 €');
    expect(contributionRule('cto', none)).toContain('Pas de plafond');
    expect(contributionRule('pee', none)).toContain('25 %');
  });

  it('has nothing to say about gold or crypto', () => {
    expect(contributionRule('metal', none)).toBeNull();
  });

  it('mentions the common limit only when the PEA-PME takes room from the PEA', () => {
    const ceiling = { limit: 150_000, used: 140_000, remaining: 5_000, basis: 'payments' as const, sharedWith: 'PEA-PME' };
    expect(contributionRule('pea', { ...none, ceiling })).toContain('225 000 € en tout');
    expect(contributionRule('pea', { ...none, ceiling: { ...ceiling, sharedWith: null } })).not.toContain('225 000');
  });

  it('says when the amount is only an estimate', () => {
    expect(contributionRule('metal', { ...none, payments: { paidIn: 10, withdrawn: 0, source: 'purchases' } })).toContain('estimé');
  });
});
