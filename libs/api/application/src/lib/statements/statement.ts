import type { PaymentOriginDto, StatementBankDto, TransactionTypeDto } from '@patrimo/contracts';

/** Une opération lue dans un fichier de banque, avant tout rapprochement. */
export interface StatementLine {
  accountKey: string;
  date: string;
  type: TransactionTypeDto;
  isin: string | null;
  instrumentName: string | null;
  quantity: number;
  price: number | null;
  fees: number;
  taxes: number;
  amount: number;
  /** Épargne salariale : origine du versement et date à partir de laquelle il est disponible. */
  origin?: PaymentOriginDto | null;
  availableOn?: string | null;
  /** Ligne écrite à l'identique une seconde fois dans le même fichier : à confirmer. */
  repeated?: boolean;
}

/** Ce que la banque dit détenir, pour signaler un écart après l'ajout. */
export interface StatementHolding {
  accountKey: string;
  isin: string | null;
  /** Nombre de parts, ou montant en euros pour le fonds euros (`isin` nul). */
  quantity: number;
  unitValue: number | null;
  date: string;
}

export interface ParsedStatement {
  accounts: { key: string; bank: StatementBankDto; label: string }[];
  lines: StatementLine[];
  holdings: StatementHolding[];
  warnings: string[];
}

export const emptyStatement = (): ParsedStatement => ({ accounts: [], lines: [], holdings: [], warnings: [] });

export const round = (value: number, digits = 6): number => Number(value.toFixed(digits));

export const euros = (value: number): string =>
  `${value.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} €`;

export function splitDelimited(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = '';
  let quoted = false;
  for (const char of line) {
    if (char === '"') quoted = !quoted;
    else if (char === delimiter && !quoted) {
      cells.push(current.trim());
      current = '';
    } else current += char;
  }
  cells.push(current.trim());
  return cells;
}

/** Lignes d'un CSV à en-tête, chacune indexée par le nom de sa colonne. */
export function readTable(text: string, delimiter: string): Record<string, string>[] {
  const [header, ...rows] = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(line => line.trim());
  const names = splitDelimited(header ?? '', delimiter);
  return rows.map(row => {
    const cells = splitDelimited(row, delimiter);
    return Object.fromEntries(names.map((name, index) => [name, cells[index] ?? '']));
  });
}
