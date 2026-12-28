import { AssetTypeDto } from '@patrimo/contracts';

/** Nom affiché de chaque type d'actif. */
export const ASSET_TYPE_LABELS: Record<AssetTypeDto, string> = {
  'stocks':         'Actions',
  'bonds':          'Obligations',
  'commodities':    'Or et matières premières',
  'euro-fund':      'Fonds euros',
  'private-equity': 'Private equity',
  'savings':        'Livrets',
  'cash':           'Espèces',
  'real-estate':    'Immobilier',
  'crypto':         'Crypto',
};
