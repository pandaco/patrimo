import { ExposureDto } from '@patrimo/contracts';

/** Les sources n'écrivent pas les secteurs de la même façon : `technology`, `Technology`, `Information Technology`. */
const SECTORS: Record<string, string> = {
  technology: 'Technologie', 'information technology': 'Technologie',
  'financial services': 'Finance', financials: 'Finance', financial: 'Finance',
  'consumer cyclical': 'Consommation et loisirs', 'consumer discretionary': 'Consommation et loisirs',
  'consumer defensive': 'Alimentation et quotidien', 'consumer staples': 'Alimentation et quotidien',
  'communication services': 'Communication et médias', telecommunication: 'Communication et médias', telecommunications: 'Communication et médias',
  industrials: 'Industrie', healthcare: 'Santé', 'health care': 'Santé', energy: 'Énergie',
  'basic materials': 'Matériaux', materials: 'Matériaux', utilities: 'Eau, gaz, électricité',
  realestate: 'Immobilier', 'real estate': 'Immobilier',
};

const COUNTRIES: Record<string, string> = {
  'united states': 'États-Unis', usa: 'États-Unis', china: 'Chine', 'united kingdom': 'Royaume-Uni', taiwan: 'Taïwan',
  france: 'France', india: 'Inde', switzerland: 'Suisse', 'south korea': 'Corée du Sud', korea: 'Corée du Sud',
  germany: 'Allemagne', brazil: 'Brésil', japan: 'Japon', canada: 'Canada', australia: 'Australie',
  netherlands: 'Pays-Bas', sweden: 'Suède', denmark: 'Danemark', norway: 'Norvège', finland: 'Finlande',
  spain: 'Espagne', italy: 'Italie', belgium: 'Belgique', ireland: 'Irlande', austria: 'Autriche', portugal: 'Portugal',
  'hong kong': 'Hong Kong', singapore: 'Singapour', 'south africa': 'Afrique du Sud', mexico: 'Mexique',
  'saudi arabia': 'Arabie saoudite', 'united arab emirates': 'Émirats arabes unis', indonesia: 'Indonésie',
  thailand: 'Thaïlande', malaysia: 'Malaisie', turkey: 'Turquie', poland: 'Pologne', israel: 'Israël',
};

export type ExposureKind = 'country' | 'sector';
export interface ExposureRow { label: string; share: number }

const isOther = (label: string) => /^(others?|autres?|unknown|n\/a)$/i.test(label);

/**
 * Les parts reçues vont de 0 à 1, celles rendues de 0 à 100. Les plus grosses parts, en français, un nom par pays ou secteur. Ce qui manque
 * (or, petites parts, fonds sans détail) est regroupé pour que le total fasse 100.
 */
export function exposureRows(exposure: readonly ExposureDto[], kind: ExposureKind, limit = 6): ExposureRow[] {
  const names = kind === 'country' ? COUNTRIES : SECTORS;
  const shares = new Map<string, number>();
  for (const { key, pct } of exposure) {
    const known = names[key.trim().toLowerCase().replace(/_/g, ' ')] ?? key.trim();
    if (!isOther(known)) shares.set(known, (shares.get(known) ?? 0) + pct * 100);
  }
  const rows = [...shares].map(([label, share]) => ({ label, share })).sort((a, b) => b.share - a.share).slice(0, limit);
  const rest = 100 - rows.reduce((sum, row) => sum + row.share, 0);
  return rows.length > 0 && rest >= 0.5 ? [...rows, { label: 'Autres', share: rest }] : rows;
}
