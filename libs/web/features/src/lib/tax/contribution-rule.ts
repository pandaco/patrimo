import { AccountContributions } from '@patrimo/contracts';

/** La règle de versement propre à chaque type de compte, en une ou deux phrases pour la bulle « i ». */
const RULES: Record<string, string> = {
  pea: 'Seuls tes versements comptent, pas ta plus-value. Un retrait ne libère pas de place.',
  peapme: 'Les versements de ton PEA comptent aussi dans ce plafond.',
  livret: 'C’est le solde qui compte. Les intérêts peuvent dépasser le plafond.',
  cto: 'Pas de plafond : tu verses et tu retires quand tu veux.',
  av: 'Pas de plafond. Au-delà de 150 000 € versés en tout, l’impôt après 8 ans est plus élevé.',
  per: 'Pas de plafond. Ce que tu peux déduire est écrit sur ton avis d’impôt.',
  pee: 'Au plus 25 % de ta rémunération brute par an.',
};

export function contributionRule(glyph: string, { payments, ceiling }: AccountContributions): string | null {
  const parts = [RULES[glyph]];
  if (glyph === 'pea' && ceiling?.sharedWith) {
    parts.push(`Avec ton ${ceiling.sharedWith} : 225 000 € en tout.`);
  }
  if (payments?.source === 'purchases') parts.push('Estimé d’après tes achats.');
  return parts.filter(Boolean).join(' ') || null;
}
