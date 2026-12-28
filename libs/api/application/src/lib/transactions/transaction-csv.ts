import { TransactionType } from '@patrimo/api-domain';

const TYPES: Record<string, TransactionType> = {
  BUY: 'BUY', ACHAT: 'BUY',
  SELL: 'SELL', VENTE: 'SELL',
  DEPOSIT: 'DEPOSIT', VERSEMENT: 'DEPOSIT', 'DÉPÔT': 'DEPOSIT', DEPOT: 'DEPOSIT',
  WITHDRAWAL: 'WITHDRAWAL', RETRAIT: 'WITHDRAWAL', RACHAT: 'WITHDRAWAL',
  DIVIDEND: 'DIVIDEND', DIVIDENDE: 'DIVIDEND',
  INTEREST: 'INTEREST', 'INTÉRÊTS': 'INTEREST', INTERETS: 'INTEREST', 'INTÉRÊT': 'INTEREST', INTERET: 'INTEREST',
};

export interface CsvRow {
  /** Numéro de ligne dans le fichier, à partir de 1. */
  line: number;
  date: Date;
  type: TransactionType;
  envelope: string;
  instrument: string;
  quantity: number;
  price: number | null;
  fees: number;
  taxes: number;
  amount: number;
}

export interface CsvError {
  line: number;
  reason: string;
}

function splitLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (const char of line) {
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

/** Accepte « 1 234,56 € » comme « 1234.56 ». Renvoie NaN si illisible. */
export function parseAmount(raw: string): number {
  let value = raw.replace(/[\s€]/g, '');
  if (value === '') return 0;
  if (value.includes(',')) value = value.replace(/\./g, '').replace(',', '.');
  return Number(value);
}

/** Accepte AAAA-MM-JJ et JJ/MM/AAAA ; `null` pour une date impossible. */
export function parseDate(raw: string): Date | null {
  const french = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(raw);
  const iso = french ? `${french[3]}-${french[2]}-${french[1]}` : raw;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const date = new Date(iso);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? date : null;
}

/**
 * Colonnes : Date, Type, Enveloppe, ISIN ou ticker, Quantité, Prix, Frais,
 * Taxes, Montant. L'ancien format à 8 colonnes (sans Taxes) reste lu.
 * Le séparateur `;` (Excel français) est détecté sur la première ligne.
 */
export function parseTransactionCsv(csv: string): { rows: CsvRow[]; errors: CsvError[] } {
  const lines = csv.replace(/^\uFEFF/, '').split('\n').map(line => line.trim());
  const delimiter = lines.find(Boolean)?.includes(';') ? ';' : ',';
  const rows: CsvRow[] = [];
  const errors: CsvError[] = [];

  lines.forEach((text, index) => {
    const line = index + 1;
    if (!text || text.startsWith('#') || /^date\b/i.test(text)) return;

    const cells = splitLine(text, delimiter);
    if (cells.length < 8) {
      errors.push({ line, reason: 'colonnes manquantes' });
      return;
    }
    const hasTaxes = cells.length >= 9;
    const [rawDate, rawType, envelope, instrument, rawQuantity, rawPrice, rawFees] = cells;
    const date = parseDate(rawDate);
    const type = TYPES[rawType.toUpperCase()];
    const quantity = parseAmount(rawQuantity);
    const price = rawPrice === '' ? null : parseAmount(rawPrice);
    const fees = parseAmount(rawFees);
    const taxes = hasTaxes ? parseAmount(cells[7]) : 0;
    const amount = parseAmount(cells[hasTaxes ? 8 : 7]);
    const isTrade = type === 'BUY' || type === 'SELL';

    const reason =
      !date ? 'date illisible'
      : !type ? `type inconnu « ${rawType} »`
      : [quantity, price ?? 0, fees, taxes, amount].some(n => !Number.isFinite(n) || n < 0) ? 'nombre illisible ou négatif'
      : amount <= 0 ? 'montant nul'
      : isTrade && quantity <= 0 ? 'quantité nulle'
      : isTrade && !instrument ? 'instrument manquant'
      : null;

    if (reason || !date || !type) {
      errors.push({ line, reason: reason ?? 'ligne illisible' });
      return;
    }
    rows.push({ line, date, type, envelope, instrument, quantity, price, fees, taxes, amount });
  });

  return { rows, errors };
}
