/** What the « À faire » list may remind of. Missing information is not here: it is always shown. */
export const ALERT_TYPES = ['MONTHLY_INVESTMENT', 'TAX_DEADLINE', 'CEILING_NEAR'] as const;

export type AlertType = (typeof ALERT_TYPES)[number];

export interface AlertRuleDto {
  id: string;
  type: AlertType;
  threshold: number;
  channels: string[];
  enabled: boolean;
}

export interface CreateAlertRuleDto {
  type: AlertType;
  threshold: number;
  channels: string[];
  enabled?: boolean;
}

export interface UpdateAlertRuleDto {
  threshold?: number;
  channels?: string[];
  enabled?: boolean;
}
