export interface CurveTick {
  /** Position sur la largeur, de 0 à 100. */
  left: number;
  text: string;
}

/** Écart minimal entre deux repères, en % de la largeur : en dessous, ils se touchent sur un téléphone. */
const MINIMUM_GAP = 12;

const isMoment = (label: string) => label.includes('T');
const dayOf = (label: string) => label.slice(0, 10);
const dateOf = (label: string) => new Date(isMoment(label) ? label : `${label}T12:00:00`);
const format = (label: string, options: Intl.DateTimeFormatOptions) => dateOf(label).toLocaleDateString('fr-FR', options);

/** La courbe entre dans la journée : le jour d'ouverture, puis des minutes. */
export function isIntraday(labels: readonly string[]): boolean {
  return isMoment(labels.at(-1) ?? '');
}

/** Jours cotés de la courbe, sans le point « maintenant » qui la termine parfois un autre jour. */
function sessionDays(labels: readonly string[]): string[] {
  return [...new Set(labels.slice(0, -1).filter(isMoment).map(dayOf))];
}

export interface CurveFrame {
  /** Premier point dessiné. */
  from: number;
  low: number;
  high: number;
  /** Le zéro est hors du cadre : le plus haut et le plus bas doivent être écrits. */
  zoomed: boolean;
}

/**
 * Ce que la courbe montre. Elle part de zéro, sauf sur une seule séance : l'écart entre la clôture
 * de la veille et l'ouverture écraserait la journée, donc elle commence à l'ouverture et ne garde
 * le zéro que s'il est proche.
 */
export function curveFrame(labels: readonly string[], ...series: readonly number[][]): CurveFrame {
  const from = isIntraday(labels) && labels.length > 3 && sessionDays(labels).length === 1 ? 1 : 0;
  const values = series.flatMap(gains => gains.slice(from));
  const low = Math.min(...values);
  const high = Math.max(...values);
  const zoomed = from > 0 && Math.max(low, -high) > high - low;
  return zoomed ? { from, low, high, zoomed } : { from, low: Math.min(0, low), high: Math.max(0, high), zoomed };
}

/** Hauteur d'un gain dans le cadre, `padding` laissant la place des montants écrits en haut et en bas. */
export function curveScale({ low, high }: CurveFrame, height: number, padding: number): (gain: number) => number {
  // Une séance presque plate doit le rester : pas de loupe sur quelques centimes.
  const span = Math.max(high - low, Math.max(Math.abs(low), Math.abs(high)) * 0.1) || 1;
  const middle = (high + low) / 2;
  return gain => height / 2 - ((gain - middle) / span) * (height - 2 * padding);
}

/** Date d'un point, telle qu'on la lit au survol. */
export function pointDate(labels: readonly string[], index: number): string {
  const label = labels[index];
  if (!label) return '';
  if (!isIntraday(labels)) return format(label, { day: 'numeric', month: 'short', year: 'numeric' });
  const day = format(label, { weekday: 'short', day: 'numeric', month: 'short' });
  return isMoment(label) ? `${day}, ${label.slice(11)}` : `${day}, clôture`;
}

/** Repères sous la courbe : les heures d'une séance, ou le milieu de chaque jour. Vide sur une période longue. */
export function curveTicks(labels: readonly string[]): CurveTick[] {
  if (!isIntraday(labels)) return [];
  const last = labels.length - 1;
  const days = sessionDays(labels);
  const ticks = days.length > 1
    ? days.map(day => {
      const session = labels.flatMap((label, i) => (isMoment(label) && dayOf(label) === day ? [i] : []));
      return { left: ((session[0] + session[session.length - 1]) / 2 / last) * 100, text: format(day, { weekday: 'short', day: 'numeric' }) };
    })
    : labels.flatMap((label, i) =>
      isMoment(label) && i < last && label.endsWith(':00') ? [{ left: (i / last) * 100, text: `${Number(label.slice(11, 13))} h` }] : []);
  return ticks.reduce<CurveTick[]>((kept, tick) =>
    (tick.left - (kept.at(-1)?.left ?? -MINIMUM_GAP) >= MINIMUM_GAP ? [...kept, tick] : kept), []);
}
