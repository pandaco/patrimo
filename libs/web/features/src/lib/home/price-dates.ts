import type { WealthLineDto } from '@patrimo/contracts';
import { dayInYear } from './total-origin';

/**
 * Ce qu'il faut savoir avant de croire un chiffre : un fonds sans cotation n'a que les prix
 * saisis ou lus sur un relevé, parfois loin du début ou de la fin de la période.
 */
export function priceDateNotices(lines: readonly WealthLineDto[], openedOn: string, now = new Date()): string[] {
  const day = (date: string) => dayInYear(date, now);
  const notices = lines.flatMap(({ label, priceDates }) => {
    if (!priceDates) return [];
    const { opening, closing } = priceDates;
    if (opening === null) {
      const end = closing ? `, et dernier prix connu du ${day(closing)}` : '';
      return [`${label} : prix d’achat retenu au départ, faute de prix au ${day(openedOn)}${end}.`];
    }
    if (opening && closing) return [`${label} : calcul fait du prix du ${day(opening)} à celui du ${day(closing)}.`];
    if (opening) return [`${label} : calcul fait à partir du prix du ${day(opening)}.`];
    return closing ? [`${label} : dernier prix connu du ${day(closing)}.`] : [];
  });
  return [...new Set(notices)];
}

/** En deux mots, sous un chiffre : la date du prix le plus ancien qui n'est pas celui du jour. */
export function lastPriceDay(lines: readonly WealthLineDto[], now = new Date()): string | null {
  const [oldest] = lines.flatMap(line => line.priceDates?.closing ?? []).sort();
  return oldest ? `au prix du ${dayInYear(oldest, now)}` : null;
}
