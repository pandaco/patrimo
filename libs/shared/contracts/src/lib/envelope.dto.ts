/**
 * Canonical envelope glyph vocabulary. The UI (icons, family grouping,
 * bourse/livret totals) matches on these exact values, so the API rejects
 * anything else.
 */
export const ENVELOPE_GLYPHS = [
  'pea',
  'peapme',
  'cto',
  'av',
  'per',
  'pee',
  'livret',
  'crypto',
  'immo',
  'metal',
] as const;

export type EnvelopeGlyphDto = (typeof ENVELOPE_GLYPHS)[number];

export interface EnvelopeDto {
  id: string;
  code: string;
  glyph: string;
  label: string;
  broker: string;
  value: number;
  invested: number;
  cash: number;
  contributed: number;
  /** ISO date (YYYY-MM-DD). */
  openedAt: string;
  plafond: number | null;
  /** Total versé saisi à la main (`null` : déduit des opérations). */
  declaredContributions: number | null;
  /** Valeur saisie à la main, utilisée tant qu'aucun achat n'est enregistré. */
  declaredValue: number | null;
  /** Plan d'épargne salariale : prix d'achat des parts repris du gestionnaire, et sa date. */
  fiscalBasis?: number | null;
  fiscalBasisDate?: string | null;
  /** ISO day the account was last edited: a declared value is at least that old. */
  updatedOn: string;
}

export interface CreateEnvelopeDto {
  code: string;
  glyph: string;
  label: string;
  broker: string;
  /** ISO date (YYYY-MM-DD). */
  openedAt: string;
  plafond?: number | null;
  declaredContributions?: number | null;
  declaredValue?: number | null;
  fiscalBasis?: number | null;
  fiscalBasisDate?: string | null;
}

export type UpdateEnvelopeDto = Partial<CreateEnvelopeDto>;
