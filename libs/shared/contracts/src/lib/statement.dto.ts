import type { PaymentOriginDto, TransactionTypeDto } from './transaction.dto';

export type StatementBankDto = 'trade-republic' | 'fortuneo' | 'linxea' | 'amundi' | 'patrimo';

/** `possible` : proche d'une opération déjà saisie, à vérifier avant de l'ajouter. */
export type StatementStatusDto = 'new' | 'possible' | 'duplicate';

/** Un compte tel que les fichiers le désignent, à rapprocher d'un compte Patrimo. */
export interface StatementAccountDto {
  key: string;
  bank: StatementBankDto;
  label: string;
  envelopeId: string | null;
}

/** Un placement nommé par les fichiers et absent de Patrimo. */
export interface StatementInstrumentDto {
  /** Code ISIN, ou nom écrit par la banque quand le fichier n'en donne pas. */
  key: string;
  name: string;
  isin: string | null;
}

export interface StatementOperationDto {
  id: string;
  accountKey: string;
  date: string;
  type: TransactionTypeDto;
  isin: string | null;
  instrumentKey: string | null;
  instrumentName: string | null;
  quantity: number;
  price: number | null;
  fees: number;
  taxes: number;
  amount: number;
  origin?: PaymentOriginDto | null;
  availableOn?: string | null;
  /** Écrite deux fois à l'identique dans le fichier. */
  repeated?: boolean;
  status: StatementStatusDto;
  /** Vrai quand le compte et le placement sont connus. */
  ready: boolean;
}

export interface StatementPreviewDto {
  accounts: StatementAccountDto[];
  instruments: StatementInstrumentDto[];
  operations: StatementOperationDto[];
  warnings: string[];
}

/** Choix de l'utilisateur, envoyés avec les fichiers. */
export interface StatementChoicesDto {
  /** Clé de compte du fichier → identifiant du compte Patrimo. */
  accounts?: Record<string, string>;
  /** Clé de placement → code ISIN. */
  instruments?: Record<string, string>;
  /** Opérations retenues, pour l'enregistrement. */
  selected?: string[];
}

export interface StatementImportResultDto {
  count: number;
  createdInstruments: number;
}
