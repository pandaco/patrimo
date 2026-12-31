import { TransactionType } from '../value-objects/transaction-type';

/** Épargne salariale : d'où vient l'argent versé. */
export type PaymentOrigin = 'voluntary' | 'employer-match' | 'profit-sharing' | 'incentive' | 'value-sharing';

export interface Transaction {
  id: string;
  userId: string;
  envelopeId: string;
  etfIsin: string | null;
  type: TransactionType;
  date: Date;
  quantity: number;
  price: number | null;
  fees: number;
  /** Taxes withheld (PFU, social levies) — separate from broker fees. */
  taxes: number;
  amount: number;
  /** Set on both legs of an inter-envelope transfer; null otherwise. */
  transferId: string | null;
  origin?: PaymentOrigin | null;
  /** Jour à partir duquel les sommes d'un plan sont disponibles. */
  availableOn?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type TransactionSeed = Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>;
