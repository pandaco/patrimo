import { ASSET_TYPES, AssetTypeDto, WealthLineDto } from '@patrimo/contracts';
import { ASSET_TYPE_LABELS } from '@patrimo/ui';

export interface WealthSummary {
  value: number;
  /** Gain de la période hors versements ; `null` quand rien n'a d'historique. */
  gain: number | null;
  /** Gain en % de l'argent qui a travaillé ; `null` sans base. */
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

/** Un regroupement est toujours la somme de ses lignes : le total ne peut pas contredire le détail. */
export function summarise(lines: readonly WealthLineDto[]): WealthSummary {
  const measured = lines.filter(line => line.gain !== null);
  const gain = measured.length > 0 ? measured.reduce((sum, line) => sum + (line.gain ?? 0), 0) : null;
  const base = measured.reduce((sum, line) => sum + (line.capitalBase ?? 0), 0);
  const length = Math.max(0, ...lines.map(line => line.series.length));
  return {
    value: lines.reduce((sum, line) => sum + line.value, 0),
    gain,
    percent: gain !== null && base > CENT ? (gain / base) * 100 : null,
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
