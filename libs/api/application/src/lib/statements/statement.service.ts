import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type {
  EnvelopeRepository, Etf, EtfRepository, EtfSeed, Transaction, TransactionRepository, TransactionSeed,
} from '@patrimo/api-domain';
import type {
  StatementChoicesDto, StatementImportResultDto, StatementInstrumentDto, StatementOperationDto, StatementPreviewDto,
} from '@patrimo/contracts';
import { ENVELOPE_REPOSITORY, ETF_REPOSITORY, TRANSACTION_REPOSITORY } from '@patrimo/infrastructure';
import { PriceService } from '../market/price.service';
import { parseTransactionCsv } from '../transactions/transaction-csv';
import { Candidate, reconcile } from './reconcile';
import { isAmundi, parseAmundi } from './amundi';
import { isFortuneo, parseFortuneo } from './fortuneo';
import { isLinxea, parseLinxea } from './linxea';
import { emptyStatement, euros, ParsedStatement, StatementHolding, StatementLine } from './statement';
import { readStatementFiles, StatementFile, StatementText } from './statement-files';
import { isTradeRepublic, parseTradeRepublic } from './trade-republic';

const ISIN = /^[A-Z]{2}[A-Z0-9]{9}\d$/;

/** Le CSV au format de Patrimo désigne le compte par son nom et le placement par ISIN ou ticker. */
function parsePatrimoCsv(text: string): ParsedStatement {
  const { rows, errors } = parseTransactionCsv(text);
  const result = emptyStatement();
  result.lines = rows.map(row => ({
    accountKey: `patrimo:${row.envelope.toLowerCase()}`,
    date: row.date.toISOString().slice(0, 10),
    type: row.type,
    isin: null,
    instrumentName: row.instrument || null,
    quantity: row.quantity,
    price: row.price,
    fees: row.fees,
    taxes: row.taxes,
    amount: row.amount,
  }));
  result.accounts = [...new Set(rows.map(row => row.envelope))]
    .map(label => ({ key: `patrimo:${label.toLowerCase()}`, bank: 'patrimo', label }));
  result.warnings = errors.map(error => `Ligne ${error.line} : ${error.reason}.`);
  return result;
}

function parse({ name, text, cells }: StatementText): ParsedStatement {
  if (cells && isAmundi(text)) return parseAmundi(cells);
  if (isTradeRepublic(text)) return parseTradeRepublic(text);
  if (isFortuneo(text)) return parseFortuneo(text);
  if (isLinxea(text)) return parseLinxea(text);
  const csv = parsePatrimoCsv(text);
  if (csv.lines.length === 0) throw new BadRequestException(`Fichier non reconnu : ${name}`);
  return csv;
}

/** Code de douze caractères tiré du nom ; « ZZ » n'est attribué à aucun pays. */
const internalCode = (name: string): string =>
  `ZZ${BigInt(`0x${createHash('sha256').update(name.toLowerCase()).digest('hex').slice(0, 12)}`)
    .toString(36).toUpperCase().padStart(9, '0').slice(-9)}0`;

interface Analysis {
  preview: StatementPreviewDto;
  existing: Transaction[];
  catalog: Etf[];
  holdings: StatementHolding[];
}

@Injectable()
export class StatementService {
  constructor(
    @Inject(TRANSACTION_REPOSITORY) private readonly transactions: TransactionRepository,
    @Inject(ENVELOPE_REPOSITORY)    private readonly envelopes:    EnvelopeRepository,
    @Inject(ETF_REPOSITORY)         private readonly etfs:         EtfRepository,
    private readonly prices: PriceService,
  ) {}

  async preview(userId: string, files: readonly StatementFile[], choices: StatementChoicesDto): Promise<StatementPreviewDto> {
    return (await this.analyse(userId, files, choices)).preview;
  }

  private async analyse(userId: string, files: readonly StatementFile[], choices: StatementChoicesDto): Promise<Analysis> {
    const texts = await readStatementFiles(files);
    if (texts.length === 0) throw new BadRequestException('Aucun fichier à lire.');
    const parsed = texts.map(parse);
    const [envelopes, catalog, existing] = await Promise.all([
      this.envelopes.findByUserId(userId),
      this.etfs.findAll(),
      this.transactions.findByUserId(userId),
    ]);

    const accounts = [...new Map(parsed.flatMap(statement => statement.accounts).map(account => [account.key, account])).values()]
      .map(account => {
        const wanted = choices.accounts?.[account.key];
        const found = wanted !== undefined
          ? envelopes.find(envelope => envelope.id === wanted)
          : envelopes.find(envelope => {
              const names = [envelope.label, envelope.code, envelope.broker].map(name => name.toLowerCase());
              if (account.bank === 'patrimo') return [...names, envelope.id].includes(account.label.toLowerCase());
              const bank = account.bank.replace('-', ' ');
              const pea = envelope.glyph === 'pea';
              if (!names.some(name => name.includes(bank))) return false;
              return account.bank === 'trade-republic' ? pea === account.key.endsWith(':pea') : true;
            });
        return { ...account, envelopeId: found?.id ?? null };
      });
    const envelopeOf = new Map(accounts.map(account => [account.key, account.envelopeId]));

    const byCode = new Map<string, string>();
    for (const etf of catalog) {
      for (const code of [etf.name, etf.ticker, etf.isin]) byCode.set(code.toLowerCase(), etf.isin);
    }
    const keyOf = (line: StatementLine): string | null => line.isin ?? line.instrumentName;
    const isinOf = (line: StatementLine): string | null => {
      const key = keyOf(line);
      if (!key) return null;
      const chosen = choices.instruments?.[key]?.trim().toUpperCase();
      if (chosen && ISIN.test(chosen)) return chosen;
      // Les fonds d'épargne salariale n'ont pas de code ISIN dans le relevé : un code interne les désigne.
      return line.isin ?? byCode.get(key.toLowerCase()) ?? (line.accountKey === 'amundi' ? internalCode(key) : null);
    };

    const lines = parsed.flatMap(statement => statement.lines);
    const candidates: Candidate[] = lines.map(line => ({
      envelopeId: envelopeOf.get(line.accountKey) ?? null,
      date: line.date,
      type: line.type,
      isin: isinOf(line),
      quantity: line.quantity,
      amount: line.amount,
    }));
    const reconciled = reconcile(candidates, existing);

    // Un libellé sans code ISIN est appris des opérations déjà saisies du même jour.
    const learned = new Map<string, string>();
    reconciled.forEach(({ status, match }, index) => {
      const key = keyOf(lines[index]);
      if (status === 'duplicate' && key && match?.etfIsin) learned.set(key, match.etfIsin);
    });

    const known = new Set(catalog.map(etf => etf.isin));
    const instruments = new Map<string, StatementInstrumentDto>();
    const seen = new Map<string, number>();
    const operations: StatementOperationDto[] = lines.map((line, index) => {
      const instrumentKey = keyOf(line);
      const isin = candidates[index].isin ?? (instrumentKey ? learned.get(instrumentKey) ?? null : null);
      if (instrumentKey && (!isin || !known.has(isin))) {
        instruments.set(instrumentKey, { key: instrumentKey, name: line.instrumentName ?? instrumentKey, isin });
      }
      // Identifiant tiré du contenu : il reste le même quand les choix changent.
      const content = [line.accountKey, line.date, line.type, instrumentKey ?? '', line.quantity, line.amount, line.availableOn ?? ''].join('|');
      const rank = seen.get(content) ?? 0;
      seen.set(content, rank + 1);
      return {
        ...line,
        id: `${content}|${rank}`,
        isin,
        instrumentKey,
        status: line.repeated && reconciled[index].status === 'new' ? 'possible' : reconciled[index].status,
        ready: candidates[index].envelopeId !== null && (!instrumentKey || isin !== null),
      };
    });
    operations.sort((first, second) => second.date.localeCompare(first.date));

    const holdings = parsed.flatMap(statement => statement.holdings);
    const preview: StatementPreviewDto = {
      accounts,
      instruments: [...instruments.values()],
      operations,
      warnings: parsed.flatMap(statement => statement.warnings),
    };
    preview.warnings.push(...this.gaps(preview, holdings, existing));
    return { preview, existing, catalog, holdings };
  }

  /** Compare ce que la banque dit détenir à Patrimo, les opérations nouvelles comprises. */
  private gaps(preview: StatementPreviewDto, holdings: readonly StatementHolding[], existing: readonly Transaction[]): string[] {
    const warnings: string[] = [];
    for (const holding of holdings) {
      const account = preview.accounts.find(item => item.key === holding.accountKey);
      if (!account?.envelopeId) continue;
      const rows = [
        ...existing.filter(row => row.envelopeId === account.envelopeId)
          .map(row => ({ type: row.type, isin: row.etfIsin, quantity: Number(row.quantity), amount: Number(row.amount), fees: Number(row.fees), taxes: Number(row.taxes) })),
        ...preview.operations.filter(row => row.accountKey === holding.accountKey && row.status === 'new'),
      ];
      const held = rows.reduce((total, row) => {
        if (holding.isin) {
          if (row.isin !== holding.isin) return total;
          return total + (row.type === 'BUY' ? row.quantity : row.type === 'SELL' ? -row.quantity : 0);
        }
        // Le cash, par la même règle que le reste de l'application.
        if (row.type === 'BUY') return total - row.amount - row.fees - row.taxes;
        if (row.type === 'SELL') return total + row.amount - row.fees - row.taxes;
        return total + (row.type === 'WITHDRAWAL' ? -row.amount : row.amount);
      }, 0);
      const difference = held - holding.quantity;
      if (Math.abs(difference) < (holding.isin ? 0.001 : 0.05)) continue;
      warnings.push(holding.isin
        ? `${account.label}, ${holding.isin} : ${holding.quantity} parts selon la banque, ${Number(held.toFixed(5))} dans Patrimo.`
        : `${account.label}, fonds euros : ${euros(holding.quantity)} selon la banque, ${euros(held)} dans Patrimo.`);
    }
    return warnings;
  }

  /** Les montants sont relus dans les fichiers : seul le choix des lignes vient de l'écran. */
  async apply(userId: string, files: readonly StatementFile[], choices: StatementChoicesDto): Promise<StatementImportResultDto> {
    const { preview, catalog, holdings } = await this.analyse(userId, files, choices);
    const selected = new Set(choices.selected ?? []);
    const chosen = preview.operations.filter(operation => selected.has(operation.id));
    if (chosen.length !== selected.size || chosen.some(operation => !operation.ready || operation.status === 'duplicate')) {
      throw new BadRequestException('La liste a changé : relire les fichiers avant d’enregistrer.');
    }
    const envelopeOf = new Map(preview.accounts.map(account => [account.key, account.envelopeId as string]));

    const known = new Set(catalog.map(etf => etf.isin));
    let createdInstruments = 0;
    for (const operation of chosen) {
      if (!operation.isin || known.has(operation.isin)) continue;
      known.add(operation.isin);
      await this.createInstrument(operation, holdings, preview.operations);
      createdInstruments++;
    }

    const seeds: TransactionSeed[] = chosen.map(operation => ({
      userId,
      envelopeId: envelopeOf.get(operation.accountKey) as string,
      etfIsin: operation.isin,
      type: operation.type,
      date: new Date(operation.date),
      quantity: operation.quantity,
      price: operation.price,
      fees: operation.fees,
      taxes: operation.taxes,
      amount: operation.amount,
      transferId: null,
      origin: operation.origin ?? null,
      availableOn: operation.availableOn ? new Date(operation.availableOn) : null,
    }));
    if (seeds.length > 0) await this.transactions.createMany(seeds);
    return { count: seeds.length, createdInstruments };
  }

  private async createInstrument(
    operation: StatementOperationDto,
    holdings: readonly StatementHolding[],
    operations: readonly StatementOperationDto[],
  ): Promise<void> {
    const isin = operation.isin as string;
    const name = (operation.instrumentName ?? isin).slice(0, 120);
    const privateEquity = /^FCPR\b/i.test(name);
    const seed: EtfSeed = {
      isin, ticker: isin, name, issuer: '', index: '', ter: 0, currency: 'EUR', repli: '', distrib: '',
      pea: false, alloc: 'Satellite', assetType: privateEquity ? 'private-equity' : null,
    };
    await this.etfs.upsert(seed);
    // Sans cours connu, la valeur écrite par la banque sert, sinon le placement vaudrait zéro.
    const { price } = await this.prices.getQuote(isin, isin);
    if (price !== null) return;
    const held = holdings.find(holding => holding.isin === isin && holding.unitValue !== null);
    // Sinon chaque prix daté du fichier, pour que la courbe suive aussi le passé.
    const values = new Map(operations
      .filter(row => row.isin === isin && row.price)
      .map(row => [row.date, row.price as number]));
    if (held?.unitValue) values.set(held.date, held.unitValue);
    for (const [date, value] of values) await this.prices.saveValuation(isin, date, value);
  }
}
