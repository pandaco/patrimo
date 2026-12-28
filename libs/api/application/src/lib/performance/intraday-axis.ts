import { PerformancePeriod } from '@patrimo/contracts';
import { IntradayInterval, IntradayPoint } from '../market/yahoo-price.provider';

export interface IntradayGrain {
  interval: IntradayInterval;
  minutes: number;
  /** Jours demandés : assez pour couvrir la période, ou un long week-end sur « 1 jour ». */
  days: number;
}

/** Sur ces périodes, un point par jour ne montrerait qu'un trait : environ cent points à la place. */
export const INTRADAY_GRAINS: Partial<Record<PerformancePeriod, IntradayGrain>> = {
  '1D': { interval: '5m',  minutes: 5,  days: 7 },
  '3D': { interval: '15m', minutes: 15, days: 5 },
  '1W': { interval: '30m', minutes: 30, days: 9 },
};

/** Minute du calendrier local, `YYYY-MM-DDTHH:mm` : elle se compare et se trie avec un jour seul. */
export function localMoment(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * Cours par minute de fin d'intervalle, calés sur la même grille pour tous les fonds.
 * L'intervalle en cours s'arrête à maintenant : aucun point n'est dans le futur.
 */
export function closesByMoment(points: IntradayPoint[], minutes: number, now: Date): Map<string, number> {
  const step = minutes * 60_000;
  return new Map(points.map(({ time, close }) => {
    const end = Math.floor(new Date(time).getTime() / step) * step + step;
    return [localMoment(new Date(Math.min(end, now.getTime()))), close];
  }));
}

function dayBefore(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

/**
 * Axe d'une période courte : le jour d'ouverture, puis les seuls moments cotés, puis maintenant.
 * Les nuits et les week-ends n'y prennent pas de place. « 1 jour » suit la dernière séance : le
 * matin ou un jour férié, la courbe montre la précédente au lieu d'un trait plat.
 * `null` sans aucun cours dans la journée.
 */
export function intradayLabels(
  period: PerformancePeriod, firstDay: string, closes: Iterable<Map<string, number>>, now: Date,
): string[] | null {
  const moments = [...new Set([...closes].flatMap(byMoment => [...byMoment.keys()]))].sort();
  const lastSession = moments.at(-1)?.slice(0, 10);
  if (!lastSession) return null;
  const opening = period === '1D' ? dayBefore(lastSession) : firstDay;
  const kept = moments.filter(moment => moment.slice(0, 10) > opening);
  if (kept.length === 0) return null;
  const end = localMoment(now);
  return [opening, ...kept, ...(kept[kept.length - 1] < end ? [end] : [])];
}
