import { AlertType } from '@patrimo/contracts';

/** Page où l'on traite ce que l'alerte signale. */
export function alertRoute(type: AlertType): string {
  switch (type) {
    case 'CASH_IDLE':         return '/tools/dca';
    case 'PLAFOND_NEAR':      return '/wealth';
    case 'DIVIDEND_RECENT':   return '/transactions';
    case 'PEA_AGE_NEAR':      return '/wealth';
    case 'USD_CONCENTRATION': return '/allocation';
    case 'DCA_PENDING':       return '/transactions';
    case 'ALLOCATION_DRIFT':  return '/allocation';
    default:                  return '/tools/alerts';
  }
}
