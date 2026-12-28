// Yahoo Finance uses ticker symbols with an exchange suffix (.PA, .L, .AS …)
// rather than ISINs. Hardcode the mapping for the ETFs we seed; for any user-
// added ETF we fall back to `<ticker>.PA` (Paris Euronext is where most of
// the French retail ETFs are listed) — the caller silently degrades to a
// `null` quote when the symbol is rejected.
const YAHOO_OVERRIDES: Record<string, string> = {
  'FR0011550185': 'ESE.PA',
  'LU1681043599': 'CW8.PA',
  'FR0013412020': 'PAEEM.PA',
  'FR0013412038': 'PCEU.PA',
  'FR0010315770': 'WLD.PA',
  'FR0010261198': 'MEU.PA',
  'LU1681045370': 'AEEM.PA',
  'IE00BJZ2DD79': 'RS2K.L',
  'IE00B4L5Y983': 'IWDA.AS',
  'FR0013412285': 'PE500.PA',
  'FR0013346681': 'OBLI.PA',
  'IE00B44Z5B48': 'SPYY.DE',
  'LU0908500753': 'MEUD.PA',
  'FR0013416716': 'GOLD-EUR.PA',
};

// Yahoo ne garde qu'un jour de cours pour certaines cotations de Paris. L'historique vient
// alors d'une autre place, même fonds et même devise ; le prix du jour reste celui de Paris.
const YAHOO_HISTORY_OVERRIDES: Record<string, string> = {
  'FR0013416716': 'GLDA.DE',
};

export function toYahooHistorySymbol(isin: string, ticker: string): string {
  return YAHOO_HISTORY_OVERRIDES[isin] ?? toYahooSymbol(isin, ticker);
}

export function toYahooSymbol(isin: string, ticker: string): string {
  const override = YAHOO_OVERRIDES[isin];
  if (override) return override;
  // A ticker that already carries an exchange suffix (`SXR8.DE`, `IWDA.AS`)
  // is a complete Yahoo symbol — only suffix-less tickers default to Paris.
  return ticker.includes('.') ? ticker : `${ticker}.PA`;
}
