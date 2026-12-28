import type { Etf } from '@patrimo/api-domain';
import { AssetTypeDto, InstrumentAssetTypeDto } from '@patrimo/contracts';

// L'ordre compte : un ETC sur le bitcoin est une crypto avant d'être une matière première,
// et un fonds de minières d'or reste un fonds d'actions.
const RULES: { type: InstrumentAssetTypeDto; pattern: RegExp }[] = [
  { type: 'private-equity', pattern: /\bfcp[ri]\b|\bfip\b|private equity|capital[- ]investissement/ },
  { type: 'crypto',         pattern: /bitcoin|ethereum|crypto|solana/ },
  { type: 'real-estate',    pattern: /\bscpi\b|\bsci\b|\bopci\b|immobilier|real estate|\breits?\b/ },
  { type: 'euro-fund',      pattern: /fonds euros?\b/ },
  { type: 'stocks',         pattern: /\bminers?\b|\bminieres?\b/ },
  { type: 'commodities',    pattern: /\bgold\b|\bor physique\b|\bsilver\b|\bargent\b|platinum|palladium|commodit|matieres premieres/ },
  { type: 'bonds',          pattern: /oblig|\bbonds?\b|\bgovt\b|treasury|high yield|\baggregate\b/ },
];

/** Type d'actif d'un support : celui que l'utilisateur a choisi, sinon déduit du nom, de l'indice et de la poche. */
export function assetTypeOf(etf: Pick<Etf, 'name' | 'index' | 'alloc' | 'assetType'>): InstrumentAssetTypeDto {
  if (etf.assetType) return etf.assetType;
  const text = `${etf.name} ${etf.index}`.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const rule = RULES.find(({ pattern }) => pattern.test(text));
  if (rule) return rule.type;
  if (etf.alloc === 'Matières premières') return 'commodities';
  if (etf.alloc === 'Obligations') return 'bonds';
  return 'stocks';
}

/** Type d'un compte suivi par sa seule valeur, sans support enregistré. */
export function assetTypeOfEnvelope(glyph: string): AssetTypeDto {
  switch (glyph) {
    case 'av':     return 'euro-fund';
    case 'livret': return 'savings';
    case 'immo':   return 'real-estate';
    case 'crypto': return 'crypto';
    case 'metal':  return 'commodities';
    default:       return 'stocks';
  }
}
