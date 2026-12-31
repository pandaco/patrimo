/**
 * Versements et plafonds légaux d'un compte. Partagé entre l'API et l'écran :
 * l'accueil, la saisie et les alertes doivent donner le même chiffre.
 *
 * Montants relevés en décembre 2026 sur service-public.gouv.fr : F2385 (PEA et PEA-PME),
 * F2365 (Livret A), F2368 (LDDS), F2367 (LEP), et sur economie.gouv.fr pour le reste.
 */

const PEA_CEILING = 150_000;
/** Commun aux versements du PEA et du PEA-PME d'une même personne. */
const PEA_FAMILY_CEILING = 225_000;

export interface RegulatedSavings {
  name: string;
  pattern: RegExp;
  ceiling: number;
  /** Taux annuel en %, au 1er août 2026. `null` : il dépend de la banque ou de l'année d'ouverture. */
  ratePct: number | null;
}

const REGULATED_SAVINGS: readonly RegulatedSavings[] = [
  // Une hausse du plafond du Livret A est annoncée pour février 2027, sans montant publié.
  { name: 'Livret A',     pattern: /\blivret\s*(a|bleu)\b/i,                 ceiling: 22_950, ratePct: 1.7 },
  { name: 'LDDS',         pattern: /\bl(dds?|ds)\b|développement durable/i,  ceiling: 12_000, ratePct: 1.7 },
  { name: 'LEP',          pattern: /\blep\b|épargne populaire/i,             ceiling: 10_000, ratePct: 2.5 },
  { name: 'Livret Jeune', pattern: /\blivret\s*jeune\b/i,                    ceiling: 1_600,  ratePct: null },
  { name: 'CEL',          pattern: /\bcel\b/i,                               ceiling: 15_300, ratePct: 1.25 },
  { name: 'PEL',          pattern: /\bpel\b/i,                               ceiling: 61_200, ratePct: null },
];

interface AccountIdentity { glyph: string; code: string; label: string }

/** Le livret réglementé dont il s'agit, reconnu à son code ou à son nom. */
export function regulatedSavings(account: AccountIdentity): RegulatedSavings | null {
  if (account.glyph !== 'livret') return null;
  return REGULATED_SAVINGS.find(({ pattern }) => pattern.test(account.code) || pattern.test(account.label)) ?? null;
}

/** Plafond légal d'un compte, `null` quand il n'y en a pas ou qu'il n'est pas connu. */
export function legalCeiling(account: AccountIdentity): number | null {
  if (account.glyph === 'pea') return PEA_CEILING;
  if (account.glyph === 'peapme') return PEA_FAMILY_CEILING;
  return regulatedSavings(account)?.ceiling ?? null;
}

export interface AccountOperation {
  type: string;
  amount: number;
  fees: number;
  taxes: number;
}

export interface AccountActivity extends AccountIdentity {
  id: string;
  value: number;
  /** Plafond saisi à la main : il l'emporte sur le plafond légal. */
  plafond: number | null;
  /** Total versé saisi à la main : il l'emporte sur les opérations. */
  declaredContributions?: number | null;
  operations: readonly AccountOperation[];
}

export interface Payments {
  /** Tout ce qui a été versé, sans déduire les retraits. */
  paidIn: number;
  withdrawn: number;
  /** `purchases` : aucun versement saisi, estimé d'après les achats. */
  source: 'declared' | 'deposits' | 'purchases';
}

export interface ContributionCeiling {
  limit: number;
  /** Ce qui compte dans le plafond. */
  used: number;
  /** Ce qu'il reste à verser, jamais négatif. */
  remaining: number;
  /** `payments` : cumul des versements (PEA) · `balance` : solde du livret. */
  basis: 'payments' | 'balance';
  /** Compte dont les versements entrent dans le même plafond (PEA et PEA-PME). */
  sharedWith: string | null;
}

export interface AccountContributions {
  payments: Payments | null;
  ceiling: ContributionCeiling | null;
  /**
   * Gagné depuis l'ouverture : ce que vaut le compte, plus les retraits, moins les versements.
   * `null` sans versements saisis : les achats seuls ne disent pas ce que le compte a reçu.
   */
  gain: number | null;
}

const sumOf = (operations: readonly AccountOperation[], ...types: string[]): number =>
  operations.reduce((sum, operation) => (types.includes(operation.type) ? sum + operation.amount : sum), 0);

export function paymentsOf(operations: readonly AccountOperation[], declared?: number | null): Payments | null {
  if (declared != null) return { paidIn: declared, withdrawn: 0, source: 'declared' };
  const paidIn = sumOf(operations, 'DEPOSIT');
  const withdrawn = sumOf(operations, 'WITHDRAWAL');
  const purchases = operations.reduce((sum, { type, amount, fees, taxes }) => {
    if (type === 'BUY') return sum + amount + fees + taxes;
    if (type === 'SELL') return sum - (amount - fees - taxes);
    return sum;
  }, 0);
  // Des achats supérieurs aux versements : ceux-ci n'ont pas tous été saisis.
  // Un euro de marge : les banques arrondissent les arbitrages au centime, pas toujours dans le même sens.
  if (purchases > 0 && purchases > paidIn - withdrawn + 1) return { paidIn: purchases, withdrawn: 0, source: 'purchases' };
  return paidIn > 0 ? { paidIn, withdrawn, source: 'deposits' } : null;
}

/** Le PEA et le PEA-PME d'une même personne ; avec deux PEA, on ne sait pas qui partage avec qui. */
function peaFamily(account: AccountActivity, accounts: readonly AccountActivity[]): AccountActivity | null {
  const others = { pea: 'peapme', peapme: 'pea' }[account.glyph];
  if (!others || accounts.filter(item => item.glyph === account.glyph).length > 1) return null;
  const found = accounts.filter(item => item.glyph === others);
  return found.length === 1 ? found[0] : null;
}

function balanceOf(account: AccountActivity): number {
  if (account.value > 0) return account.value;
  return Math.max(0, sumOf(account.operations, 'DEPOSIT', 'INTEREST') - sumOf(account.operations, 'WITHDRAWAL'));
}

function ceilingOf(
  account: AccountActivity,
  accounts: readonly AccountActivity[],
  payments: Payments | null,
): ContributionCeiling | null {
  const limit = account.plafond || legalCeiling(account);
  if (!limit) return null;
  if (account.glyph === 'livret') {
    const used = balanceOf(account);
    return { limit, used, remaining: Math.max(0, limit - used), basis: 'balance', sharedWith: null };
  }
  // Un compte garni dont on ignore les versements : une barre vide serait fausse.
  if (!payments && account.value > 0) return null;

  // Les retraits ne sont pas déduits : c'est la lecture prudente, elle n'annonce jamais trop de place.
  const own = payments?.paidIn ?? 0;
  const partner = peaFamily(account, accounts);
  const shared = partner ? paymentsOf(partner.operations, partner.declaredContributions)?.paidIn ?? 0 : 0;
  if (account.glyph === 'peapme') {
    const used = own + shared;
    return { limit, used, remaining: Math.max(0, limit - used), basis: 'payments', sharedWith: partner?.label ?? null };
  }
  const familyRoom = partner ? PEA_FAMILY_CEILING - own - shared : Infinity;
  return {
    limit,
    used: own,
    remaining: Math.max(0, Math.min(limit - own, familyRoom)),
    basis: 'payments',
    // Le PEA-PME ne se signale que lorsqu'il réduit vraiment la place restante.
    sharedWith: partner && familyRoom < limit - own ? partner.label : null,
  };
}

/** `accounts` : tous les comptes de la personne, pour le plafond commun au PEA et au PEA-PME. */
export function accountContributions(
  account: AccountActivity,
  accounts: readonly AccountActivity[],
): AccountContributions {
  const payments = paymentsOf(account.operations, account.declaredContributions);
  const measurable = payments !== null && payments.source !== 'purchases' && (account.value > 0 || payments.withdrawn > 0);
  return {
    payments,
    ceiling: ceilingOf(account, accounts, payments),
    gain: measurable ? account.value + payments.withdrawn - payments.paidIn : null,
  };
}
