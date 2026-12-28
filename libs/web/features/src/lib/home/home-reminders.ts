import { WealthLineDto } from '@patrimo/contracts';
import { TaxReminder, taxReminders } from '../tax/envelope-tax';
import { TaxPosition } from '../tax/tax-position';

export interface HomeReminder {
  id: string;
  text: string;
  /** Précision affichée dans la bulle « i ». */
  detail: string | null;
  /** `edit` : compléter le compte · `value` : saisir une valeur · `account` : ouvrir le compte. */
  action: 'edit' | 'value' | 'account';
  envelopeId: string | null;
}

export interface ReminderAccount {
  id: string;
  label: string;
  broker: string;
  glyph: string;
  openedAt: string;
  declaredValue?: number | null;
  updatedOn?: string;
  position: Pick<TaxPosition, 'missing' | 'inconsistent'>;
}

export interface ReminderOperation { envelope: string; type: string; date: string }

const MAX_REMINDERS = 3;
const DAY_MS = 86_400_000;
const EURO_FUND_DAYS = 365;
const PRIVATE_EQUITY_DAYS = 183;

function ageInDays(isoDay: string, now: Date): number {
  return (now.getTime() - new Date(isoDay).getTime()) / DAY_MS;
}

function monthsAgo(isoDay: string, now: Date): string {
  return `il y a ${Math.round(ageInDays(isoDay, now) / 30.4)} mois`;
}

/** Dernière fois que la valeur d'un fonds euros a été mise à jour, faute de cours à suivre. */
function euroFundDate(account: ReminderAccount, operations: readonly ReminderOperation[]): string | null {
  const own = operations.filter(operation => operation.envelope === account.id);
  if (own.length === 0) return account.declaredValue != null ? account.updatedOn ?? null : null;
  const dates = own.map(operation => operation.date).sort();
  return own.filter(operation => operation.type === 'INTEREST').map(operation => operation.date).sort().at(-1) ?? dates[0];
}

/** Trois rappels au plus : ce qui fausse un montant d'abord, puis les dates fiscales, puis la saison. */
export function homeReminders(
  accounts: readonly ReminderAccount[],
  lines: readonly WealthLineDto[],
  operations: readonly ReminderOperation[],
  valuationDates: ReadonlyMap<string, string>,
  now = new Date(),
): HomeReminder[] {
  const reminders: HomeReminder[] = [];

  for (const account of accounts) {
    const { missing, inconsistent } = account.position;
    if (missing) {
      reminders.push({
        id: `missing-${account.id}`,
        text: missing === 'value' ? `${account.label} : indique sa valeur` : `${account.label} : indique le total versé`,
        detail: missing === 'value' ? null : 'Sans ce total, l’impôt ne peut pas être estimé.',
        action: 'edit',
        envelopeId: account.id,
      });
    } else if (inconsistent) {
      reminders.push({
        id: `inconsistent-${account.id}`,
        text: `${account.label} : vérifie les montants`,
        detail: 'La valeur est loin de ce que tu as versé : l’un des deux est sans doute incomplet.',
        action: 'edit',
        envelopeId: account.id,
      });
    }
  }

  const tax = taxReminders([...accounts], now);
  const toReminder = ({ id, title, body }: TaxReminder): HomeReminder => ({
    id,
    text: title,
    detail: body,
    action: 'account',
    envelopeId: accounts.find(account => id === `milestone-${account.id}`)?.id ?? null,
  });
  reminders.push(...tax.filter(reminder => reminder.level === 'warn').map(toReminder));

  for (const line of lines) {
    if (line.value <= 0) continue;
    const account = accounts.find(item => item.id === line.envelopeId);
    if (!account) continue;
    if (line.assetType === 'euro-fund' && line.isin === null) {
      const date = euroFundDate(account, operations);
      if (date && ageInDays(date, now) > EURO_FUND_DAYS) {
        reminders.push({
          id: `euro-fund-${line.id}`,
          text: `${account.label} : ajoute les intérêts de l’année`,
          detail: `Dernière mise à jour ${monthsAgo(date, now)}. Le gain apparaît quand tu saisis les intérêts.`,
          action: 'value',
          envelopeId: account.id,
        });
      }
    }
    if (line.assetType === 'private-equity' && line.isin) {
      const date = valuationDates.get(line.isin);
      if (date && ageInDays(date, now) > PRIVATE_EQUITY_DAYS) {
        reminders.push({
          id: `private-equity-${line.id}`,
          text: `${line.label} : valeur saisie ${monthsAgo(date, now)}`,
          detail: 'Reporte la dernière valeur publiée par ton assureur.',
          action: 'value',
          envelopeId: account.id,
        });
      }
    }
  }

  reminders.push(...tax.filter(reminder => reminder.level !== 'warn').map(toReminder));
  return reminders.slice(0, MAX_REMINDERS);
}
