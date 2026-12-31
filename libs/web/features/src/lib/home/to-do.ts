import type { ContributionCeiling, WealthLineDto } from '@patrimo/contracts';
import type { AppIconName } from '@patrimo/ui';
import { envelopeTax, formatDate } from '../tax/envelope-tax';
import type { TaxPosition } from '../tax/tax-position';
import { isPea } from '../tax/withdrawal';

/** Une ligne d'« À faire » : toujours un geste, jamais une simple information. */
export interface ToDo {
  id: string;
  icon: AppIconName;
  text: string;
  detail: string;
  button: string;
  /** `confirm`, `choose` : opérations du mois · `edit` : compléter le compte · `value` : saisir une valeur · `account` : l'ouvrir · `statements` : déposer les fichiers des banques · `done` : réglé ailleurs. */
  action: 'confirm' | 'choose' | 'edit' | 'value' | 'account' | 'statements' | 'invest' | 'withdrawal' | 'done';
  accountId: string | null;
}

export interface ToDoAccount {
  id: string;
  label: string;
  broker: string;
  glyph: string;
  openedAt: string;
  declaredValue?: number | null;
  updatedOn?: string;
  position: Pick<TaxPosition, 'missing' | 'inconsistent' | 'gain'>;
  contributions: { ceiling: ContributionCeiling | null };
}

export interface ToDoOperation { envelope: string; type: string; date: string }

export interface ToDoContext {
  accounts: readonly ToDoAccount[];
  lines: readonly WealthLineDto[];
  operations: readonly ToDoOperation[];
  /** Date de la dernière valeur saisie, par fonds sans cours. */
  valuationDates: ReadonlyMap<string, string>;
  month: { target: number; placed: number; upcoming: number; left: number };
  regular: {
    /** Le jour venu, ce qu'il reste à confirmer. */
    due: readonly { id: string; title: string; shortTitle: string; date: string }[];
    /** Reconnues, sans réponse encore. */
    unanswered: readonly { key: string; title: string }[];
  };
  /** Plus-value de l'année sur les ventes imposables. */
  taxableSales: number;
  /** Ce que l'utilisateur veut voir. `ceiling` : à partir de quel remplissage, en %, `null` si coupé. */
  wanted: { month: boolean; tax: boolean; ceiling: number | null };
  euro: (amount: number) => string;
}

const DAY_MS = 86_400_000;
const EURO_FUND_DAYS = 365;
const PRIVATE_EQUITY_DAYS = 183;
/** Un PEA n'achète que des parts entières : un petit reste n'est pas un oubli. */
const NEGLIGIBLE_REST = 0.05;
const STATEMENT_DAYS = 31;
/** Banques dont Patrimo sait lire les fichiers. */
const READABLE_BANKS = /trade republic|fortuneo|linxea|amundi/i;
/** En deçà, l'impôt à économiser ne vaut pas le geste. */
const MINIMUM_TAXABLE_SALES = 100;

function ageInDays(isoDay: string, now: Date): number {
  return (now.getTime() - new Date(isoDay).getTime()) / DAY_MS;
}

function monthsAgo(isoDay: string, now: Date): string {
  return `il y a ${Math.round(ageInDays(isoDay, now) / 30.4)} mois`;
}

/** Dernière fois que la valeur d'un fonds euros a été mise à jour, faute de cours à suivre. */
function euroFundDate(account: ToDoAccount, operations: readonly ToDoOperation[]): string | null {
  const own = operations.filter(operation => operation.envelope === account.id);
  if (own.length === 0) return account.declaredValue != null ? account.updatedOn ?? null : null;
  const dates = own.map(operation => operation.date).sort();
  return own.filter(operation => operation.type === 'INTEREST').map(operation => operation.date).sort().at(-1) ?? dates[0];
}

/** Ce qui manque fausse des montants : toujours signalé, et en premier. */
function missingInformation({ accounts }: ToDoContext): ToDo[] {
  return accounts.flatMap((account): ToDo[] => {
    const { missing, inconsistent } = account.position;
    const line = { icon: 'edit' as const, action: 'edit' as const, accountId: account.id };
    if (missing === 'value') {
      return [{ ...line, id: `missing-${account.id}`, text: `${account.label} : il manque sa valeur`, detail: 'Il ne compte pas encore dans le total.', button: 'Compléter' }];
    }
    if (missing) {
      return [{ ...line, id: `missing-${account.id}`, text: `${account.label} : il manque le total versé`, detail: 'Sans lui, l’impôt ne peut pas être estimé.', button: 'Compléter' }];
    }
    return inconsistent
      ? [{ ...line, id: `inconsistent-${account.id}`, text: `${account.label} : un montant semble faux`, detail: 'Sa valeur est loin du total versé.', button: 'Vérifier' }]
      : [];
  });
}

const capitalised = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

function regularOperations({ regular: { due, unanswered } }: ToDoContext): ToDo[] {
  const line = { icon: 'repeat' as const, accountId: null };
  const toDo: ToDo[] = [];
  if (due.length > 0) {
    toDo.push({
      ...line, id: `confirm-${due.map(item => item.id).join()}`, action: 'confirm', button: 'Vérifier',
      ...(due.length === 1
        ? { text: `${due[0].title} : à confirmer`, detail: `Prévu le ${formatDate(due[0].date)}. C’est déjà rempli.` }
        : { text: `${due.length} opérations à confirmer`, detail: `${capitalised(due.map(item => item.shortTitle).join(', '))}.` }),
    });
  }
  if (unanswered.length > 0) {
    toDo.push({
      ...line, id: `choose-${unanswered.map(item => item.key).join()}`, action: 'choose', button: 'Choisir',
      ...(unanswered.length === 1
        ? { text: `${unanswered[0].title} : ça revient chaque mois`, detail: 'Patrimo peut la préparer : il ne resterait qu’à confirmer.' }
        : { text: `${unanswered.length} opérations reviennent chaque mois`, detail: 'Patrimo peut les préparer : il ne resterait qu’à confirmer.' }),
    });
  }
  return toDo;
}

function monthlyInvestment({ month: { target, placed, upcoming, left }, wanted, euro }: ToDoContext, now: Date): ToDo[] {
  if (!wanted.month || target <= 0 || left <= target * NEGLIGIBLE_REST) return [];
  const already = [
    ...(placed >= 1 ? [`${euro(placed)} déjà placés`] : []),
    ...(upcoming >= 1 ? [`${euro(upcoming)} réservés aux opérations régulières`] : []),
  ];
  return [{
    id: `invest-${now.getFullYear()}-${now.getMonth() + 1}`,
    icon: 'alloc',
    text: `${euro(left)} encore à investir ce mois-ci`,
    detail: already.length > 0 ? `${already.join(' et ')}, sur les ${euro(target)} prévus.` : `Rien n’est encore placé, sur les ${euro(target)} prévus.`,
    button: 'Voir quoi acheter',
    action: 'invest',
    accountId: null,
  }];
}

function taxDeadlines({ accounts, lines, taxableSales, wanted, euro }: ToDoContext, now: Date): ToDo[] {
  if (!wanted.tax) return [];
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  const line = { icon: 'calendar' as const };
  const toDo: ToDo[] = [];

  for (const account of accounts) {
    const milestone = envelopeTax(account, now)?.milestone;
    if (!milestone?.soon) continue;
    const days = `${milestone.daysLeft} jour${milestone.daysLeft > 1 ? 's' : ''}`;
    toDo.push({
      ...line, id: `milestone-${account.id}`,
      text: `${account.label} : encore ${days} à attendre avant un retrait`,
      detail: `Le ${formatDate(milestone.date)}, ${isPea(account.glyph) ? 'un retrait ne fermera plus le plan' : 'l’impôt sur les retraits baisse'}.`,
      button: 'Voir le compte', action: 'account', accountId: account.id,
    });
  }

  if (month >= 11) {
    const matured = accounts.find(account =>
      account.glyph === 'av' && (account.position.gain ?? 0) > 0 && envelopeTax(account, now)?.milestone?.reached);
    if (matured) {
      toDo.push({
        ...line, id: `allowance-${year}`,
        text: `${matured.label} : l’abattement ${year} se perd le 31 décembre`,
        detail: 'Chaque année, 4 600 € de plus-value (9 200 € en couple) sortent sans impôt sur le revenu.',
        button: 'Simuler un retrait', action: 'withdrawal', accountId: matured.id,
      });
    }
    // Sans ligne en moins-value, il n'y a rien à compenser.
    const taxed = accounts.find(account => account.glyph === 'cto'
      && lines.some(held => held.envelopeId === account.id && held.value > 0 && (held.unrealisedGain ?? 0) < 0));
    if (taxed && taxableSales >= MINIMUM_TAXABLE_SALES) {
      toDo.push({
        ...line, id: `losses-${year}`,
        text: `${taxed.label} : ${euro(taxableSales)} de plus-value imposable en ${year}`,
        detail: 'Une vente en moins-value avant le 31 décembre viendrait en déduction.',
        button: 'Voir le compte', action: 'account', accountId: taxed.id,
      });
    }
  }

  if (month >= 4 && month <= 6 && accounts.some(account => account.glyph === 'cto')) {
    toDo.push({
      ...line, id: `declaration-${year}`,
      text: `Revenus de ${year - 1} à déclarer`,
      detail: 'Les montants sont sur l’imprimé fiscal du courtier. Un compte tenu à l’étranger se déclare aussi (formulaire 3916).',
      button: 'C’est fait', action: 'done', accountId: null,
    });
  }
  return toDo;
}

/** Un compte plein n'appelle plus rien : la page Investir le dit au moment de verser. */
function nearCeilings({ accounts, wanted, euro }: ToDoContext): ToDo[] {
  const { ceiling: threshold } = wanted;
  if (threshold === null) return [];
  return accounts.flatMap(account => {
    const { ceiling } = account.contributions;
    if (!ceiling || ceiling.remaining < 1 || (1 - ceiling.remaining / ceiling.limit) * 100 < threshold) return [];
    return [{
      id: `ceiling-${account.id}`, icon: 'wealth' as const,
      text: `${account.label} : bientôt au plafond`,
      detail: `Encore ${euro(ceiling.remaining)} avant le plafond.`,
      button: 'Voir le compte', action: 'account' as const, accountId: account.id,
    }];
  });
}

function outdatedValues({ accounts, lines, operations, valuationDates }: ToDoContext, now: Date): ToDo[] {
  return lines.flatMap((line): ToDo[] => {
    const account = accounts.find(item => item.id === line.envelopeId);
    if (!account || line.value <= 0) return [];
    const toDo = { icon: 'refresh' as const, button: 'Mettre à jour', action: 'value' as const, accountId: account.id };
    if (line.assetType === 'euro-fund' && line.isin === null) {
      const date = euroFundDate(account, operations);
      return date && ageInDays(date, now) > EURO_FUND_DAYS
        ? [{ ...toDo, id: `euro-fund-${line.id}`, text: `${account.label} : intérêts de l’année à ajouter`, detail: `Dernière mise à jour ${monthsAgo(date, now)}.` }]
        : [];
    }
    const date = line.assetType === 'private-equity' && line.isin ? valuationDates.get(line.isin) : undefined;
    return date && ageInDays(date, now) > PRIVATE_EQUITY_DAYS
      ? [{ ...toDo, id: `private-equity-${line.id}`, text: `${line.label} : sa valeur date`, detail: `Saisie ${monthsAgo(date, now)}. L’assureur publie la valeur à jour.` }]
      : [];
  });
}

/** Un seul rappel pour tous les comptes, d'après la dernière opération de chacun. */
function outdatedStatements({ accounts, operations }: ToDoContext, now: Date): ToDo[] {
  const late = accounts.filter(account => {
    if (!READABLE_BANKS.test(`${account.label} ${account.broker}`)) return false;
    const last = operations.filter(operation => operation.envelope === account.id).map(operation => operation.date).sort().at(-1);
    return last !== undefined && ageInDays(last, now) > STATEMENT_DAYS;
  });
  if (late.length === 0) return [];
  return [{
    id: `statements-${now.getFullYear()}-${now.getMonth() + 1}`,
    icon: 'refresh',
    text: late.length === 1 ? `${late[0].label} : à mettre à jour` : `${late.length} comptes à mettre à jour`,
    detail: 'Aucune opération depuis plus d’un mois. Les fichiers de la banque suffisent.',
    button: 'Mettre à jour',
    action: 'statements',
    accountId: null,
  }];
}

/** Tout ce qui demande un geste, le plus gênant d'abord. L'écran n'en montre que les premières lignes. */
export function toDoList(context: ToDoContext, now = new Date()): ToDo[] {
  return [
    ...missingInformation(context),
    ...regularOperations(context),
    ...monthlyInvestment(context, now),
    ...taxDeadlines(context, now),
    ...nearCeilings(context),
    ...outdatedValues(context, now),
    ...outdatedStatements(context, now),
  ];
}
