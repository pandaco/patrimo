import { parseFortuneo } from './fortuneo';
import { isLinxea, parseLinxea } from './linxea';
import { parseTradeRepublic } from './trade-republic';

// Fichiers inventés, à la forme des exports réels.
const HEADER = '"datetime","date","account_type","category","type","asset_class","name","symbol","shares","price","amount","fee","tax"';
const row = (...cells: string[]) => cells.map(cell => `"${cell}"`).join(',');

describe('parseTradeRepublic', () => {
  const file = [
    HEADER,
    row('x', '2026-01-02', 'DEFAULT', 'TRADING', 'BUY', 'FUND', 'World', 'IE00AAAAAAA1', '0.2500000000', '40.000000', '-10.00', '', ''),
    row('x', '2026-01-03', 'DEFAULT', 'CASH', 'INTEREST_PAYMENT', '', '', '', '', '', '2.000000', '', '-0.60'),
    row('x', '2026-01-04', 'DEFAULT', 'CASH', 'CARD_TRANSACTION', '', '', '', '', '', '-12.000000', '', ''),
    row('x', '2026-01-05', 'PEA', 'CASH', 'TRANSFER_OUT', '', '', '', '', '', '-1.000000', '', ''),
  ].join('\n');

  it('reads trades, keeps the net interest and leaves card payments out', () => {
    const { lines, accounts, warnings } = parseTradeRepublic(file);

    expect(lines.map(line => [line.accountKey, line.type, line.amount])).toEqual([
      ['trade-republic', 'BUY', 10],
      ['trade-republic', 'INTEREST', 1.4],
      ['trade-republic:pea', 'WITHDRAWAL', 1],
    ]);
    expect(lines[0]).toMatchObject({ isin: 'IE00AAAAAAA1', quantity: 0.25, price: 40 });
    expect(accounts).toHaveLength(2);
    expect(warnings[0]).toContain('1 paiement(s) par carte non repris, 12,00 €');
  });
});

describe('parseFortuneo', () => {
  it('reads trades from the securities file', () => {
    const file = [
      "libellé;Opération;Place;Date;Qté;Prix d'éxé;Montant brut;Courtage/Prélèvement;Montant net;Devise;",
      'Fonds Test;Achat Comptant;Paris;05/01/2026;10.0;20.5;-205.0;-1.5;-206.5;EUR;',
    ].join('\r\n');

    expect(parseFortuneo(file).lines).toEqual([
      expect.objectContaining({ date: '2026-01-05', type: 'BUY', instrumentName: 'Fonds Test', quantity: 10, price: 20.5, fees: 1.5, amount: 205 }),
    ]);
  });

  it('takes only payments from the cash file, whose trades repeat the securities file', () => {
    const file = [
      'Date opération;Date valeur;libellé;Débit;Crédit;',
      '02/01/2026;02/01/2026;versement;; 300;',
      '05/01/2026;06/01/2026;achat 10 fonds test;-206,5;',
    ].join('\n');

    expect(parseFortuneo(file).lines.map(line => [line.type, line.amount])).toEqual([['DEPOSIT', 300]]);
  });
});

describe('parseLinxea', () => {
  const text = [
    'Votre contrat LINXEA',
    'Objet : Relevé de Situation',
    'Fonds Euro Nouvelle Génération 30/01/2026 150,00 € 75,00 %',
    'Fonds Test (FR0000000001) 100,00 € 20/01/2026 0,50000 50,00 € 25,00 %',
    'DÉTAIL DES OPÉRATIONS',
    'Versement libre programmé Date de valeur : 10/01/2026 Montant brut : 1 100,00 €',
    'Un fonds au nom trop long pour une ligne',
    '1 000,00 € 100,00 € 10,00000 10/01/2026',
    '(Hedged) (LU0000000002)',
    'Fonds Euro Nouvelle Génération 100,00 € 10/01/2026',
    'Frais de gestion sur UC Date de valeur : 20/01/2026 Montant brut : -5,00 €',
    'Fonds Test (FR0000000001) -5,00 € 100,00 € -0,05000 19/01/2026',
  ].join('\n');

  it('recognises the statement and reads payments, units and fees', () => {
    expect(isLinxea(text)).toBe(true);
    const { lines } = parseLinxea(text);

    expect(lines).toEqual([
      expect.objectContaining({ type: 'DEPOSIT', date: '2026-01-10', amount: 1100 }),
      expect.objectContaining({ type: 'BUY', isin: 'LU0000000002', quantity: 10, price: 100, amount: 1000, fees: 0 }),
      expect.objectContaining({ type: 'SELL', isin: 'FR0000000001', date: '2026-01-19', quantity: 0.05, amount: 5, fees: 5 }),
    ]);
  });

  it('keeps what the insurer says is held', () => {
    expect(parseLinxea(text).holdings).toEqual([
      expect.objectContaining({ isin: null, quantity: 150 }),
      expect.objectContaining({ isin: 'FR0000000001', quantity: 0.5, unitValue: 100 }),
    ]);
  });
});
