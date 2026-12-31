import { PdfCell, parseAmundi } from './amundi';

const X = [36, 83, 143, 219, 280, 312, 397, 440, 484, 523];

/** Une ligne du tableau, avec des données inventées. */
function row(y: number, date: string, label: string, quantity: string, amount: string, available = '01/06/2030'): PdfCell[] {
  return [date, label, 'ACME', 'PEG', '', 'FONDS ACME', '10,00', quantity, amount, available]
    .map((text, column) => ({ page: 1, x: X[column], y, text }))
    .filter(cell => cell.text);
}

describe('parseAmundi', () => {
  it('should record a payment with its origin and its availability date', () => {
    const { lines } = parseAmundi(row(600, '31/05/2025', 'participation - Abondement', '2,0000', '20,00 €'));
    expect(lines).toEqual([
      expect.objectContaining({ type: 'DEPOSIT', amount: 20, origin: 'employer-match', availableOn: '2030-06-01' }),
      expect.objectContaining({ type: 'BUY', quantity: 2, instrumentName: 'FONDS ACME', origin: 'employer-match' }),
    ]);
  });

  it('should move no cash for a switch, and pay out a redemption', () => {
    const { lines } = parseAmundi([
      ...row(600, '31/05/2025', 'intéressement', '2,0000', '20,00 €'),
      ...row(550, '01/06/2025', 'Arbitrage/Transfert', '-1,0000', '-10,00 €'),
      ...row(500, '02/06/2025', 'Remboursement', '-1,0000', '-10,00 €'),
    ]);
    expect(lines.map(line => line.type)).toEqual(['DEPOSIT', 'BUY', 'SELL', 'SELL', 'WITHDRAWAL']);
  });

  it('should count a participation written twice only once', () => {
    const twice = [
      ...row(600, '31/05/2025', 'participation', '2,0000', '20,00 €'),
      ...row(550, '31/05/2025', 'participation', '2,0000', '20,00 €'),
    ];
    expect(parseAmundi(twice).lines).toHaveLength(2);
  });

  it('should flag any other line written twice', () => {
    const { lines } = parseAmundi([
      ...row(600, '31/05/2025', 'intéressement', '2,0000', '20,00 €'),
      ...row(550, '31/05/2025', 'intéressement', '2,0000', '20,00 €'),
    ]);
    expect(lines.map(line => line.repeated)).toEqual([false, false, true, true]);
  });

  it('should leave out units bought before the statement starts', () => {
    const { lines, warnings } = parseAmundi(row(600, '11/03/2021', 'Remboursement', '-1,0000', '-10,00 €'));
    expect(lines).toEqual([]);
    expect(warnings).toHaveLength(1);
  });
});
