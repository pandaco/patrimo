import { AccountContributions } from '@patrimo/contracts';

/** La règle de versement propre à chaque type de compte, en une ou deux phrases pour la bulle « i ». */
const RULES: Record<string, string> = {
  pea: 'Seuls tes versements comptent dans le plafond, pas ta plus-value. Les retraits ne sont pas déduits.',
  peapme: 'Le plafond compte aussi les versements de ton PEA. Ta plus-value ne compte pas.',
  livret: 'C’est le solde qui compte. Une fois le plafond atteint, tu ne peux plus verser, mais les intérêts s’ajoutent toujours.',
  cto: 'Pas de plafond : tu verses et tu retires quand tu veux.',
  av: 'Pas de plafond. Au-delà de 150 000 € versés, tous contrats confondus, l’impôt sur la plus-value après 8 ans passe de 7,5 % à 12,8 %.',
  per: 'Pas de plafond de versement. Le montant que tu peux déduire de tes impôts figure sur ton avis d’impôt.',
  pee: 'Tes versements d’une année ne peuvent pas dépasser 25 % de ta rémunération annuelle brute.',
};

export function contributionRule(glyph: string, { payments, ceiling }: AccountContributions): string | null {
  const parts = [RULES[glyph]];
  if (glyph === 'pea' && ceiling?.sharedWith) {
    parts.push(`Avec ton ${ceiling.sharedWith}, la limite est de 225 000 € en tout.`);
  }
  if (payments?.source === 'purchases') parts.push('Montant estimé d’après tes achats : tes versements ne sont pas saisis.');
  return parts.filter(Boolean).join(' ') || null;
}
