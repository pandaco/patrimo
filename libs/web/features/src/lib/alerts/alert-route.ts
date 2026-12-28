/** Page où l'on traite ce que l'alerte signale. */
export function alertRoute(type: string): string {
  switch (type) {
    case 'CASH_IDLE':
    case 'DCA_PENDING':
    case 'ALLOCATION_DRIFT':  return '/invest';
    case 'USD_CONCENTRATION': return '/analysis';
    case 'DIVIDEND_RECENT':   return '/transactions';
    default:                  return '/dashboard';
  }
}
