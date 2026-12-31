import { parseAmount, parseDate } from '../transactions/transaction-csv';
import { emptyStatement, ParsedStatement, readTable, round, StatementLine } from './statement';

const KEY = 'fortuneo';
const SECURITIES_HEADER = 'libellé;Opération;Place;Date';
const CASH_HEADER = 'Date opération;Date valeur;libellé';

const content = (text: string): string => text.replace(/^\uFEFF/, '');

export const isFortuneo = (text: string): boolean =>
  content(text).startsWith(SECURITIES_HEADER) || content(text).startsWith(CASH_HEADER);

const day = (raw: string): string | null => parseDate(raw)?.toISOString().slice(0, 10) ?? null;
const absolute = (raw: string): number => Math.abs(parseAmount(raw));

/**
 * Deux fichiers : « Titres » pour les achats et ventes, « Espèces » pour les
 * versements. Les achats et ventes du second reprennent ceux du premier.
 */
export function parseFortuneo(text: string): ParsedStatement {
  const result = emptyStatement();
  result.accounts = [{ key: KEY, bank: 'fortuneo', label: 'Fortuneo' }];
  const securities = content(text).startsWith(SECURITIES_HEADER);
  const unread: string[] = [];

  for (const row of readTable(content(text), ';')) {
    const label = row['libellé'];
    const base = { accountKey: KEY, fees: 0, taxes: 0 };

    if (securities) {
      const operation = row['Opération'].toLowerCase();
      const type = operation.startsWith('achat') ? 'BUY' : operation.startsWith('vente') ? 'SELL' : null;
      const date = day(row['Date']);
      if (!type || !date) {
        unread.push(`${row['Opération']} du ${row['Date']}`);
        continue;
      }
      result.lines.push({
        ...base, date, type, isin: null, instrumentName: label,
        quantity: round(absolute(row['Qté'])),
        price: absolute(row["Prix d'éxé"]),
        fees: absolute(row['Courtage/Prélèvement']),
        amount: absolute(row['Montant brut']),
      });
      continue;
    }

    if (/^(achat|vente) /i.test(label)) continue;
    const debit = absolute(row['Débit']);
    const credit = absolute(row['Crédit']);
    const date = day(row['Date opération']);
    const type: StatementLine['type'] | null =
      /dividende|coupon/i.test(label) ? 'DIVIDEND'
      : /int[ée]r[êe]t/i.test(label) ? 'INTEREST'
      : /versement|virement|retrait/i.test(label) ? (credit > 0 ? 'DEPOSIT' : 'WITHDRAWAL')
      : null;
    if (!type || !date) {
      unread.push(`${label} du ${row['Date opération']}`);
      continue;
    }
    result.lines.push({ ...base, date, type, isin: null, instrumentName: null, quantity: 0, price: null, amount: credit || debit });
  }

  if (unread.length > 0) {
    result.warnings.push(`Fortuneo : ligne(s) non reconnue(s), à saisir à la main : ${unread.join(', ')}.`);
  }
  return result;
}
