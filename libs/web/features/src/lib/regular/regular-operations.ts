import { Transaction } from '@patrimo/data-access';

/** Ce qui peut revenir chaque mois : un achat programmé, un versement automatique, des intérêts. */
export type RegularType = 'BUY' | 'DEPOSIT' | 'INTEREST';

export interface RegularSeries {
  /** Compte, type et fonds : c'est ce que l'utilisateur accepte ou refuse, quel que soit le montant. */
  key: string;
  accountId: string;
  type: RegularType;
  isin: string | null;
  /** Jour habituel du mois. */
  day: number;
  /** Dernier montant, hors frais. */
  amount: number;
  fees: number;
  /** Nombre de parts, quand l'ordre se passe en parts entières ; sinon c'est le montant qui est fixe. */
  wholeShares: number | null;
  /** Dernier mois noté, compté depuis l'an 0. */
  lastMonth: number;
}

export interface Occurrence {
  id: string;
  series: RegularSeries;
  /** Jour ISO prévu. */
  date: string;
}

type Operation = Pick<Transaction, 'date' | 'type' | 'envelope' | 'etf' | 'qty' | 'fees' | 'amount' | 'transferId'>;

const TYPES: readonly string[] = ['BUY', 'DEPOSIT', 'INTEREST'];
/** Trois mois de suite : en dessous, c'est peut-être un hasard. */
const RUN_MONTHS = 3;
/** Au-delà de ces mois sans rien, l'habitude s'est arrêtée. */
const STOPPED_AFTER = 3;
/** Un achat en parts entières varie avec le cours : 14 parts un mois, 15 le suivant. */
const SAME_AMOUNT = 0.1;
/** Une habitude déjà reconnue peut changer de montant, sans se confondre avec un gros achat isolé. */
const NEW_AMOUNT_RATIO = 2;

const monthOf = (isoDay: string): number => Number(isoDay.slice(0, 4)) * 12 + Number(isoDay.slice(5, 7)) - 1;
const dayOf = (isoDay: string): number => Number(isoDay.slice(8, 10));
const pad = (value: number): string => String(value).padStart(2, '0');
const isoDay = (date: Date): string => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

const isSame = (type: string, amount: number, other: number) => type === 'INTEREST' || Math.abs(amount - other) <= SAME_AMOUNT * Math.max(amount, other);

function closest(operations: readonly Operation[] | undefined, amount: number, type: string): Operation | null {
  const gap = (operation: Operation) => Math.abs(Math.log(operation.amount / amount));
  const found = [...(operations ?? [])].sort((a, b) => gap(a) - gap(b))[0];
  return found && (type === 'INTEREST' || gap(found) <= Math.log(NEW_AMOUNT_RATIO) + 1e-9) ? found : null;
}

/** Les trois mois de suite les plus récents, du plus ancien au plus récent. */
function findRun(byMonth: ReadonlyMap<number, Operation[]>, currentMonth: number, type: string): Operation[] | null {
  for (let month = currentMonth; month >= currentMonth - STOPPED_AFTER; month--) {
    for (const operation of byMonth.get(month) ?? []) {
      const before = Array.from({ length: RUN_MONTHS - 1 }, (_, index) =>
        byMonth.get(month - 1 - index)?.find(other => isSame(type, operation.amount, other.amount)));
      if (before.every(other => other !== undefined)) return [...before as Operation[]].reverse().concat(operation);
    }
  }
  return null;
}

const median = (values: readonly number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

/** Ce qui revient chaque mois, d'après les opérations notées. */
export function regularSeries(operations: readonly Operation[], now = new Date()): RegularSeries[] {
  const currentMonth = monthOf(isoDay(now));
  const groups = new Map<string, Operation[]>();
  for (const operation of operations) {
    // Un virement entre deux comptes se note des deux côtés à la fois : il ne se prépare pas ici.
    if (!TYPES.includes(operation.type) || operation.transferId || !(operation.amount > 0)) continue;
    const key = [operation.envelope, operation.type, operation.etf ?? ''].join('|');
    groups.set(key, [...(groups.get(key) ?? []), operation]);
  }

  return [...groups].flatMap(([key, group]): RegularSeries[] => {
    const type = group[0].type as RegularType;
    const byMonth = new Map<number, Operation[]>();
    for (const operation of group) byMonth.set(monthOf(operation.date), [...(byMonth.get(monthOf(operation.date)) ?? []), operation]);
    const run = findRun(byMonth, currentMonth, type);
    if (!run) return [];

    const noted = [...run];
    let last = run[run.length - 1];
    for (let month = monthOf(last.date) + 1; month <= currentMonth; month++) {
      const next = closest(byMonth.get(month), last.amount, type);
      if (next) noted.push(last = next);
    }
    if (currentMonth - monthOf(last.date) > STOPPED_AFTER) return [];
    return [{
      key, accountId: last.envelope, type, isin: last.etf,
      day: median(noted.slice(-RUN_MONTHS).map(operation => dayOf(operation.date))),
      amount: last.amount, fees: last.fees,
      wholeShares: type === 'BUY' && Number.isInteger(last.qty) ? last.qty : null,
      lastMonth: monthOf(last.date),
    }];
  }).sort((a, b) => a.day - b.day || a.key.localeCompare(b.key));
}

/** Le jour prévu dans un mois ; un achat attend l'ouverture de la bourse. */
function plannedDay({ type, day }: RegularSeries, month: number): string {
  const [year, index] = [Math.floor(month / 12), month % 12];
  const date = new Date(year, index, Math.min(day, new Date(year, index + 1, 0).getDate()));
  if (type === 'BUY') while (date.getDay() % 6 === 0) date.setDate(date.getDate() + 1);
  return isoDay(date);
}

/** Ce qui aurait dû être noté depuis la dernière fois, jusqu'à aujourd'hui compris. */
export function dueOccurrences(series: RegularSeries, now = new Date()): Occurrence[] {
  const today = isoDay(now);
  const due: Occurrence[] = [];
  for (let month = series.lastMonth + 1; month <= monthOf(today); month++) {
    const date = plannedDay(series, month);
    if (date <= today) due.push({ id: occurrenceId(series, month), series, date });
  }
  return due;
}

const occurrenceId = ({ key }: RegularSeries, month: number): string => `regular|${key}|${Math.floor(month / 12)}-${pad(month % 12 + 1)}`;

/** L'opération de ce mois-ci, si elle n'est pas encore notée, qu'elle soit déjà due ou à venir. */
export function pendingThisMonth(series: RegularSeries, now = new Date()): string | null {
  const month = monthOf(isoDay(now));
  return series.lastMonth < month ? occurrenceId(series, month) : null;
}
