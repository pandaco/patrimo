import { ASSET_TYPES, AssetTypeDto, WealthLineDto } from '@patrimo/contracts';
import { ASSET_TYPE_LABELS } from '@patrimo/ui';

export interface WealthSummary {
  value: number;
  /** Valeur au début de la période. */
  opening: number;
  /** Versé moins retiré pendant la période : ce qui reste une fois l'ouverture et la plus-value ôtées. */
  contributed: number;
  /** Gain de la période hors versements ; `null` quand rien n'a d'historique. */
  gain: number | null;
  /** Gain en % de l'argent placé en moyenne ; `null` quand il n'y en a pas de représentatif. */
  percent: number | null;
  /** Part de la valeur sans historique : elle compte dans le total, pas dans le gain. */
  unmeasured: number;
  /** Gain cumulé, un point par date. Vide sans historique. */
  series: number[];
}

export interface WealthGroup extends WealthSummary {
  id: string;
  label: string;
  /** Part du total, de 0 à 100. */
  share: number;
  lines: WealthLineDto[];
}

/** En deçà d'un centime, une ligne soldée n'a plus rien à montrer. */
const CENT = 0.01;

/**
 * En deçà d'un dixième du maximum placé, la moyenne ne représente plus rien : 100 € placés
 * toute l'année puis 10 000 € la dernière semaine donneraient un pourcentage démesuré.
 */
const MINIMUM_PRESENCE = 0.1;

/**
 * L'argent placé en moyenne, sur les jours où il y en avait. Un versement compte donc pour
 * le temps qu'il a passé à travailler (ADR 010). `null` quand cette moyenne ne veut rien dire.
 */
export function averageCapital(lines: readonly WealthLineDto[]): number | null {
  const length = Math.max(0, ...lines.map(line => line.capital.length));
  const placed = Array.from({ length }, (_, i) => lines.reduce((sum, line) => sum + (line.capital[i] ?? 0), 0));
  const working = placed.slice(1).filter(amount => amount > CENT);
  // Tout vendu dès le premier jour : seul le montant d'ouverture a travaillé.
  const days = working.length > 0 ? working : placed.slice(0, 1).filter(amount => amount > CENT);
  if (days.length === 0) return null;
  const average = days.reduce((sum, amount) => sum + amount, 0) / days.length;
  return average >= Math.max(...days) * MINIMUM_PRESENCE ? average : null;
}

/** Un regroupement est toujours la somme de ses lignes : le total ne peut pas contredire le détail. */
export function summarise(lines: readonly WealthLineDto[]): WealthSummary {
  const measured = lines.filter(line => line.gain !== null);
  const gain = measured.length > 0 ? measured.reduce((sum, line) => sum + (line.gain ?? 0), 0) : null;
  const capital = averageCapital(measured);
  const length = Math.max(0, ...lines.map(line => line.series.length));
  const value = totalOf(lines);
  const opening = lines.reduce((sum, line) => sum + line.openingValue, 0);
  return {
    value,
    opening,
    contributed: value - opening - (gain ?? 0),
    gain,
    percent: gain !== null && capital !== null ? (gain / capital) * 100 : null,
    unmeasured: lines.filter(line => line.gain === null).reduce((sum, line) => sum + line.value, 0),
    series: Array.from({ length }, (_, i) => lines.reduce((sum, line) => sum + (line.series[i] ?? 0), 0)),
  };
}

function groupOf(id: string, label: string, lines: WealthLineDto[], total: number): WealthGroup {
  const summary = summarise(lines);
  return { id, label, lines, ...summary, share: total > 0 ? (summary.value / total) * 100 : 0 };
}

const byValue = (a: WealthGroup, b: WealthGroup) => b.value - a.value;
const totalOf = (lines: readonly WealthLineDto[]) => lines.reduce((sum, line) => sum + line.value, 0);

/** Un type d'actif n'apparaît que s'il est détenu, ou s'il a rapporté pendant la période. */
export function groupByType(lines: readonly WealthLineDto[]): (WealthGroup & { id: AssetTypeDto })[] {
  const total = totalOf(lines);
  return ASSET_TYPES
    .map(type => ({ ...groupOf(type, ASSET_TYPE_LABELS[type], lines.filter(line => line.assetType === type), total), id: type }))
    .filter(group => group.value > CENT || Math.abs(group.gain ?? 0) > CENT)
    .sort(byValue);
}

/** Les comptes d'une même banque additionnés. Une banque sans rien détenu ni rapporté n'apparaît pas. */
export function groupByBank(
  lines: readonly WealthLineDto[],
  accounts: readonly { id: string; broker: string }[],
): WealthGroup[] {
  const total = totalOf(lines);
  const banks = new Map<string, Set<string>>();
  for (const { id, broker } of accounts) {
    const name = broker.trim() || 'Sans établissement';
    banks.set(name, (banks.get(name) ?? new Set()).add(id));
  }
  return [...banks]
    .map(([name, ids]) => groupOf(name, name, lines.filter(line => ids.has(line.envelopeId)), total))
    .filter(group => group.value > CENT || Math.abs(group.gain ?? 0) > CENT)
    .sort(byValue);
}

/** Tous les comptes, même vides : c'est là qu'on voit ce qu'il reste à compléter. */
export function groupByAccount(
  lines: readonly WealthLineDto[],
  accounts: readonly { id: string; label: string }[],
): WealthGroup[] {
  const total = totalOf(lines);
  return accounts
    .map(account => groupOf(account.id, account.label, lines.filter(line => line.envelopeId === account.id), total))
    .sort(byValue);
}
