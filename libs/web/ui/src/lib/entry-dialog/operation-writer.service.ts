import { Injectable, inject } from '@angular/core';
import { CreateTransactionDto } from '@patrimo/contracts';
import { Envelope, EnvelopeService, ToastService, TransactionService } from '@patrimo/data-access';
import { shiftedBalances } from './entry';

export interface Payment {
  account: Envelope;
  /** L'autre compte d'un virement ; `null` quand l'argent vient de la banque, ou y retourne. */
  other: Envelope | null;
  direction: 'DEPOSIT' | 'WITHDRAWAL';
  amount: number;
  date: string;
}

export interface Trade {
  accountId: string;
  isin: string;
  type: 'BUY' | 'SELL';
  date: string;
  quantity: number;
  price: number;
  fees: number;
  taxes: number;
  /** Montant hors frais ; quantité × prix par défaut. */
  amount?: number;
}

export interface Income {
  account: Envelope;
  type: 'INTEREST' | 'DIVIDEND';
  isin: string | null;
  amount: number;
  date: string;
}

const round = (amount: number) => Number(amount.toFixed(2));

export function tradeDto({ accountId, isin, amount, ...trade }: Trade): CreateTransactionDto {
  return { ...trade, envelopeId: accountId, etfIsin: isin, amount: amount ?? round(trade.quantity * trade.price) };
}

export function balanceDto(
  envelopeId: string, type: 'DEPOSIT' | 'WITHDRAWAL' | 'INTEREST' | 'DIVIDEND', amount: number, date: string, etfIsin: string | null = null,
): CreateTransactionDto {
  return { envelopeId, etfIsin, type, date, quantity: 1, price: null, fees: 0, taxes: 0, amount };
}

/** Enregistre une opération, et déplace avec elle les montants saisis à la main du compte. */
@Injectable({ providedIn: 'root' })
export class OperationWriterService {
  private readonly envelopes = inject(EnvelopeService);
  private readonly transactions = inject(TransactionService);
  private readonly toast = inject(ToastService);

  async trade(trade: Trade): Promise<void> {
    await this.transactions.create(tradeDto(trade));
  }

  async pay({ account, other, direction, amount, date }: Payment): Promise<void> {
    const change = direction === 'DEPOSIT' ? amount : -amount;
    const shifts = [this.shift(account, change, date), ...(other ? [this.shift(other, -change, date)] : [])];
    if (other) {
      const [from, to] = direction === 'DEPOSIT' ? [other, account] : [account, other];
      await this.transactions.transfer({ fromEnvelopeId: from.id, toEnvelopeId: to.id, date, amount });
    } else {
      await this.transactions.create(balanceDto(account.id, direction, amount, date));
    }
    await this.save(shifts);
  }

  async receive({ account, type, isin, amount, date }: Income): Promise<void> {
    // Un dividende arrive en espèces : seul un solde saisi à la main suit des intérêts.
    const shifts = type === 'INTEREST' ? [this.shift(account, amount, date, 'income')] : [];
    await this.transactions.create(balanceDto(account.id, type, amount, date, isin));
    await this.save(shifts);
  }

  private shift(account: Envelope, change: number, date: string, kind: 'payment' | 'income' = 'payment') {
    return { id: account.id, balances: shiftedBalances(account, this.transactions.all(), change, date, kind) };
  }

  /** L'opération est déjà notée : un échec ici ne doit pas faire recommencer la saisie. */
  private async save(shifts: { id: string; balances: ReturnType<typeof shiftedBalances> }[]): Promise<void> {
    try {
      for (const { id, balances } of shifts) {
        if (Object.keys(balances).length > 0) await this.envelopes.update(id, balances);
      }
    } catch {
      this.toast.error('L’opération est enregistrée, mais pas le nouveau solde du compte. Solde à vérifier.');
    }
  }
}
