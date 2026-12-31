import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { EtfRepository, EnvelopeRepository, Transaction, TransactionRepository, TransactionSeed, TransactionType } from '@patrimo/api-domain';
import { CreateTransactionDto, CreateTransferDto, ImportTransactionsResultDto, TransactionDto, TransactionTypeDto, UpdateTransactionDto } from '@patrimo/contracts';
import { ETF_REPOSITORY, ENVELOPE_REPOSITORY, TRANSACTION_REPOSITORY } from '@patrimo/infrastructure';
import { parseTransactionCsv } from './transaction-csv';

function toDto(transaction: Transaction): TransactionDto {
  return {
    id: transaction.id,
    envelopeId: transaction.envelopeId,
    etfIsin: transaction.etfIsin,
    type: transaction.type as TransactionTypeDto,
    date: transaction.date.toISOString().slice(0, 10),
    quantity: transaction.quantity,
    price: transaction.price,
    fees: transaction.fees,
    taxes: transaction.taxes,
    amount: transaction.amount,
    transferId: transaction.transferId,
    origin: transaction.origin ?? null,
    availableOn: transaction.availableOn ? transaction.availableOn.toISOString().slice(0, 10) : null,
  };
}

function toPatch(input: UpdateTransactionDto): Partial<TransactionSeed> {
  const patch: Partial<TransactionSeed> = {};
  if (input.envelopeId !== undefined) patch.envelopeId = input.envelopeId;
  if (input.etfIsin    !== undefined) patch.etfIsin    = input.etfIsin;
  if (input.type       !== undefined) patch.type       = input.type as TransactionType;
  if (input.date       !== undefined) patch.date       = new Date(input.date);
  if (input.quantity   !== undefined) patch.quantity   = input.quantity;
  if (input.price      !== undefined) patch.price      = input.price;
  if (input.fees       !== undefined) patch.fees       = input.fees;
  if (input.taxes      !== undefined) patch.taxes      = input.taxes;
  if (input.amount     !== undefined) patch.amount     = input.amount;
  return patch;
}

function duplicateKey(transaction: TransactionSeed): string {
  return [
    transaction.envelopeId,
    transaction.date.toISOString().slice(0, 10),
    transaction.type,
    transaction.etfIsin ?? '',
    Number(transaction.quantity).toFixed(6),
    Number(transaction.amount).toFixed(2),
  ].join('|');
}

@Injectable()
export class TransactionService {
  constructor(
    @Inject(TRANSACTION_REPOSITORY) private readonly transactions: TransactionRepository,
    @Inject(ENVELOPE_REPOSITORY)    private readonly envelopes:    EnvelopeRepository,
    @Inject(ETF_REPOSITORY)         private readonly etfs:         EtfRepository,
  ) {}

  async listForUser(userId: string): Promise<TransactionDto[]> {
    const rows = await this.transactions.findByUserId(userId);
    return rows.map(toDto);
  }

  /** Le dépôt ne filtre que `userId` : l'enveloppe visée doit aussi appartenir à l'appelant. */
  private async assertOwnsEnvelope(userId: string, envelopeId: string): Promise<void> {
    const owned = await this.envelopes.findByUserId(userId);
    if (!owned.some(envelope => envelope.id === envelopeId)) {
      throw new BadRequestException('Unknown envelope');
    }
  }

  async create(userId: string, input: CreateTransactionDto): Promise<TransactionDto> {
    await this.assertOwnsEnvelope(userId, input.envelopeId);
    const created = await this.transactions.create({
      userId,
      envelopeId: input.envelopeId,
      etfIsin: input.etfIsin ?? null,
      type: input.type as TransactionType,
      date: new Date(input.date),
      quantity: input.quantity,
      price: input.price ?? null,
      fees: input.fees,
      taxes: input.taxes ?? 0,
      amount: input.amount,
      transferId: null,
    });
    return toDto(created);
  }

  async update(id: string, userId: string, input: UpdateTransactionDto): Promise<TransactionDto | null> {
    if (input.envelopeId !== undefined) await this.assertOwnsEnvelope(userId, input.envelopeId);
    const updated = await this.transactions.updateForUser(id, userId, toPatch(input));
    return updated ? toDto(updated) : null;
  }

  async delete(id: string, userId: string): Promise<boolean> {
    // Deleting one leg of a transfer would silently unbalance the cash of
    // the counterpart envelope — always remove the pair.
    const transaction = await this.transactions.findById(id);
    if (transaction && transaction.userId === userId && transaction.transferId) {
      return (await this.transactions.deleteByTransferId(transaction.transferId, userId)) > 0;
    }
    return this.transactions.deleteForUser(id, userId);
  }

  /**
   * Inter-envelope transfer: one WITHDRAWAL leg on the source, one DEPOSIT
   * leg on the target, both stamped with the same transferId and persisted
   * in a single database transaction. Reusing the existing types keeps every
   * downstream cash and position computation untouched.
   */
  async createTransfer(userId: string, input: CreateTransferDto): Promise<TransactionDto[]> {
    if (input.fromEnvelopeId === input.toEnvelopeId) {
      throw new BadRequestException('Source and target envelopes must differ');
    }
    const owned = await this.envelopes.findByUserId(userId);
    const ownedIds = new Set(owned.map(e => e.id));
    if (!ownedIds.has(input.fromEnvelopeId) || !ownedIds.has(input.toEnvelopeId)) {
      throw new BadRequestException('Unknown envelope');
    }

    const transferId = randomUUID();
    const date = new Date(input.date);
    const base = {
      userId,
      etfIsin: null,
      quantity: 1,
      price: null,
      fees: 0,
      taxes: 0,
      amount: input.amount,
      transferId,
      date,
    };
    // Single database transaction: either both legs exist or neither does,
    // even if the process dies between the two inserts.
    const legs = await this.transactions.createMany([
      { ...base, envelopeId: input.fromEnvelopeId, type: 'WITHDRAWAL' },
      { ...base, envelopeId: input.toEnvelopeId,   type: 'DEPOSIT' },
    ]);
    return legs.map(toDto);
  }

  async exportCsv(userId: string): Promise<string> {
    const rows = await this.transactions.findByUserId(userId);
    const header = 'Date,Type,Enveloppe ID,ISIN,Quantité,Prix (€),Frais (€),Taxes (€),Montant (€)\n';
    const lines = rows.map(transaction => [
      transaction.date.toISOString().slice(0, 10),
      transaction.type,
      transaction.envelopeId,
      transaction.etfIsin ?? '',
      transaction.quantity,
      transaction.price ?? '',
      transaction.fees,
      transaction.taxes,
      transaction.amount,
    ].join(','));
    return header + lines.join('\n');
  }

  /**
   * Import idempotent : une ligne déjà présente (même enveloppe, date, type,
   * instrument, quantité et montant) est ignorée, autant de fois qu'elle
   * existe en base — deux achats identiques le même jour restent possibles.
   */
  async importCsv(userId: string, csv: string): Promise<ImportTransactionsResultDto> {
    const [userEnvelopes, allEtfs, existing] = await Promise.all([
      this.envelopes.findByUserId(userId),
      this.etfs.findAll(),
      this.transactions.findByUserId(userId),
    ]);

    const envelopeIds = new Map<string, string>();
    for (const envelope of userEnvelopes) envelopeIds.set(envelope.label.toLowerCase(), envelope.id);
    for (const envelope of userEnvelopes) envelopeIds.set(envelope.code.toLowerCase(), envelope.id);
    // L'export écrit l'identifiant : un fichier exporté doit pouvoir être relu.
    for (const envelope of userEnvelopes) envelopeIds.set(envelope.id.toLowerCase(), envelope.id);
    const isins = new Map<string, string>();
    for (const etf of allEtfs) isins.set(etf.ticker.toLowerCase(), etf.isin);
    for (const etf of allEtfs) isins.set(etf.isin.toLowerCase(), etf.isin);

    const known = new Map<string, number>();
    for (const transaction of existing) {
      const key = duplicateKey(transaction);
      known.set(key, (known.get(key) ?? 0) + 1);
    }

    const { rows, errors } = parseTransactionCsv(csv);
    const seeds: TransactionSeed[] = [];
    let duplicates = 0;
    for (const { line, envelope, instrument, ...row } of rows) {
      const envelopeId = envelopeIds.get(envelope.toLowerCase());
      const etfIsin = instrument ? isins.get(instrument.toLowerCase()) : undefined;
      if (!envelopeId) {
        errors.push({ line, reason: `compte inconnu « ${envelope} »` });
        continue;
      }
      if (instrument && !etfIsin) {
        errors.push({ line, reason: `instrument absent du catalogue « ${instrument} »` });
        continue;
      }
      const seed: TransactionSeed = { ...row, userId, envelopeId, etfIsin: etfIsin ?? null, transferId: null };
      const key = duplicateKey(seed);
      const remaining = known.get(key) ?? 0;
      if (remaining > 0) {
        known.set(key, remaining - 1);
        duplicates++;
        continue;
      }
      seeds.push(seed);
    }

    if (seeds.length > 0) await this.transactions.createMany(seeds);
    errors.sort((a, b) => a.line - b.line);
    return { count: seeds.length, skipped: errors.length + duplicates, duplicates, errors };
  }
}
