import { emptyStatement, euros, ParsedStatement, readTable, round, StatementLine } from './statement';

export const isTradeRepublic = (text: string): boolean => /^\uFEFF?"datetime","date","account_type"/.test(text);

const CASH_TYPES: Record<string, StatementLine['type']> = {
  TRANSFER_INBOUND: 'DEPOSIT',
  TRANSFER_INSTANT_INBOUND: 'DEPOSIT',
  TRANSFER_IN: 'DEPOSIT',
  CUSTOMER_INBOUND: 'DEPOSIT',
  TRANSFER_OUTBOUND: 'WITHDRAWAL',
  TRANSFER_INSTANT_OUTBOUND: 'WITHDRAWAL',
  TRANSFER_OUT: 'WITHDRAWAL',
  CUSTOMER_OUTBOUND_REQUEST: 'WITHDRAWAL',
  INTEREST_PAYMENT: 'INTEREST',
  PEA_MARKETING: 'INTEREST',
  DIVIDEND: 'DIVIDEND',
  DISTRIBUTION: 'DIVIDEND',
};

/**
 * Export des opérations Trade Republic. Les paiements par carte sont laissés de
 * côté, à la demande de l'utilisateur, et leur total est signalé.
 */
export function parseTradeRepublic(text: string): ParsedStatement {
  const result = emptyStatement();
  const accounts = new Map<string, string>();
  const unknown = new Map<string, number>();
  let cardCount = 0;
  let cardTotal = 0;

  for (const row of readTable(text, ',')) {
    const number = (name: string) => Number(row[name] || 0);
    const type = row['type'];
    if (type.startsWith('CARD')) {
      cardCount++;
      cardTotal += number('amount');
      continue;
    }
    // Échange de titres sans argent : les deux lignes s'annulent.
    if (type === 'FREE_RECEIPT') continue;

    const pea = row['account_type'] === 'PEA';
    const accountKey = pea ? 'trade-republic:pea' : 'trade-republic';
    const trade = type === 'BUY' || type === 'SELL' ? type : null;
    const cash = CASH_TYPES[type];
    if (!trade && !cash) {
      unknown.set(type, (unknown.get(type) ?? 0) + 1);
      continue;
    }
    accounts.set(accountKey, pea ? 'Trade Republic, PEA' : 'Trade Republic');

    const gross = Math.abs(number('amount'));
    const taxes = Math.abs(number('tax'));
    const dividend = cash === 'DIVIDEND';
    const income = cash === 'INTEREST' || dividend;
    // Intérêts et dividendes : le montant du fichier est brut, la taxe signée ; seul le net arrive sur le compte.
    const amount = round(trade || !income ? gross : number('amount') + number('tax'), 2);
    // Une régularisation de taxe seule n'est pas une opération que Patrimo sait écrire.
    if (amount <= 0) {
      result.warnings.push(`Trade Republic : régularisation de ${euros(amount)} le ${row['date']} non reprise.`);
      continue;
    }
    result.lines.push({
      accountKey,
      date: row['date'],
      type: trade ?? cash,
      isin: trade || dividend ? row['symbol'] || null : null,
      instrumentName: trade || dividend ? row['name'] || null : null,
      quantity: trade ? round(Math.abs(number('shares'))) : 0,
      price: trade ? number('price') : null,
      fees: Math.abs(number('fee')),
      taxes,
      amount,
    });
  }

  result.accounts = [...accounts].map(([key, label]) => ({ key, bank: 'trade-republic', label }));
  if (cardCount > 0) {
    result.warnings.push(
      `Trade Republic : ${cardCount} paiement(s) par carte non repris, ${euros(Math.abs(cardTotal))}. ` +
        'Le solde d’espèces du compte peut s’écarter d’autant de celui de la banque.',
    );
  }
  for (const [type, count] of unknown) {
    result.warnings.push(`Trade Republic : ${count} ligne(s) de type « ${type} » non reconnue(s), à saisir à la main.`);
  }
  return result;
}
