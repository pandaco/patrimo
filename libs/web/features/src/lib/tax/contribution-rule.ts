import { AccountContributions } from '@patrimo/contracts';

/** La règle de versement propre à chaque type de compte, en une ou deux phrases pour la bulle « i ». */
const RULES: Record<string, string> = {
  pea: 'Seuls les versements comptent, pas la plus-value. Un retrait ne libère pas de place.',
  peapme: 'Les versements du PEA comptent aussi dans ce plafond.',
  livret: 'C’est le solde qui compte. Les intérêts peuvent dépasser le plafond.',
  cto: 'Pas de plafond : versements et retraits libres, à tout moment.',
  av: 'Pas de plafond. Au-delà de 150 000 € versés en tout, l’impôt après 8 ans est plus élevé.',
  per: 'Pas de plafond. Le montant déductible est écrit sur l’avis d’impôt.',
  pee: 'Au plus 25 % de la rémunération brute par an.',
};

export function contributionRule(glyph: string, { payments, ceiling }: AccountContributions): string | null {
  const parts = [RULES[glyph]];
  if (glyph === 'pea' && ceiling?.sharedWith) {
    parts.push(`Avec le ${ceiling.sharedWith} : 225 000 € en tout.`);
  }
  if (payments?.source === 'purchases') parts.push('Estimé d’après les achats.');
  return parts.filter(Boolean).join(' ') || null;
}
