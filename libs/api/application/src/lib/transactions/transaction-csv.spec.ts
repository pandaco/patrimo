import { parseAmount, parseDate, parseTransactionCsv } from './transaction-csv';

describe('parseTransactionCsv', () => {
  it('reads a French spreadsheet export with semicolons and decimal commas', () => {
    const { rows, errors } = parseTransactionCsv(
      'Date;Type;Enveloppe;ISIN;Quantité;Prix;Frais;Taxes;Montant\n05/03/2026;Achat;PEA;FR0011550185;3;31,25;0,95;0;94,70\n',
    );
    expect(errors).toEqual([]);
    expect(rows[0]).toMatchObject({ type: 'BUY', quantity: 3, price: 31.25, fees: 0.95, amount: 94.7 });
    expect(rows[0].date.toISOString().slice(0, 10)).toBe('2026-03-05');
  });

  it('still reads the 8-column comma export', () => {
    const { rows } = parseTransactionCsv('2026-01-02,DEPOSIT,AV,,1,,0,500');
    expect(rows[0]).toMatchObject({ type: 'DEPOSIT', taxes: 0, amount: 500, price: null });
  });

  it('reports the reason and line of every rejected row', () => {
    const { rows, errors } = parseTransactionCsv(
      '31/02/2026;Achat;PEA;X;1;1;0;0;1\n2026-01-01;Cadeau;PEA;;1;;0;0;1\n2026-01-01;Vente;PEA;;1;1;0;0;1',
    );
    expect(rows).toEqual([]);
    expect(errors.map(e => [e.line, e.reason])).toEqual([
      [1, 'date illisible'],
      [2, 'type inconnu « Cadeau »'],
      [3, 'instrument manquant'],
    ]);
  });
});

describe('parseAmount / parseDate', () => {
  it('reads thousands separators and the euro sign', () => {
    expect(parseAmount('1 234,56 €')).toBe(1234.56);
    expect(parseAmount('1.234,56')).toBe(1234.56);
  });

  it('rejects an impossible date', () => {
    expect(parseDate('2026-13-01')).toBeNull();
  });
});
