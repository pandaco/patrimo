import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type {
  AlertRuleRepository,
  EnvelopeRepository,
  EtfRepository,
  Transaction,
  TransactionRepository,
  UserPreferencesRepository,
} from '@patrimo/api-domain';
import { ALERT_RULE_REPOSITORY } from '@patrimo/api-domain';
import { AccountActivity, AlertDto, AlertSeverity, AlertType, accountContributions } from '@patrimo/contracts';
import { AlertReadOrmEntity, ENVELOPE_REPOSITORY, ETF_REPOSITORY, TRANSACTION_REPOSITORY, USER_PREFERENCES_REPOSITORY } from '@patrimo/infrastructure';
import { Repository } from 'typeorm';
import { PortfolioService } from '../portfolio/portfolio.service';

const MS_PER_DAY     = 24 * 60 * 60 * 1000;
const NBSP_RE = new RegExp('[\\u00A0\\u202F]', 'g');

function daysSince(date: Date, ref = new Date()): number {
  return Math.floor((ref.getTime() - date.getTime()) / MS_PER_DAY);
}

/** Un seuil se saisit en % à l'écran ; les anciens réglages l'ont en fraction. */
function asRatio(threshold: number): number {
  return threshold > 1 ? threshold / 100 : threshold;
}

function longDate(date: Date): string {
  return date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}

function humanDate(days: number): string {
  if (days < 0) return `dans ${Math.abs(days)} j`;
  if (days === 0) return "aujourd'hui";
  if (days === 1) return 'hier';
  return `il y a ${days} j`;
}

function formatEuro(n: number): string {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2 })
    .format(n)
    .replace(NBSP_RE, ' ');
}

@Injectable()
export class AlertService {
  constructor(
    @Inject(ENVELOPE_REPOSITORY)           private readonly envelopeRepository:   EnvelopeRepository,
    @Inject(TRANSACTION_REPOSITORY)        private readonly transactionRepository:    TransactionRepository,
    @Inject(ETF_REPOSITORY)                private readonly etfRepository:   EtfRepository,
    @Inject(ALERT_RULE_REPOSITORY)         private readonly alertRuleRepository:  AlertRuleRepository,
    @Inject(USER_PREFERENCES_REPOSITORY)   private readonly preferencesRepository: UserPreferencesRepository,
    private readonly portfolio: PortfolioService,
    @InjectRepository(AlertReadOrmEntity)
    private readonly alertReadRepository: Repository<AlertReadOrmEntity>,
  ) {}

  async listForUser(userId: string): Promise<AlertDto[]> {
    const [envelopes, transactions, etfs, positions, readRows, rules, userPreferences] = await Promise.all([
      this.envelopeRepository.findByUserId(userId),
      this.transactionRepository.findByUserId(userId),
      this.etfRepository.findAll(),
      this.portfolio.listForUser(userId),
      this.alertReadRepository.findBy({ userId }),
      this.alertRuleRepository.findByUserId(userId),
      this.preferencesRepository.findByUserId(userId),
    ]);

    const ruleMap = new Map(rules.filter(r => r.enabled).map(r => [r.type, r.threshold]));
    // Chaque règle est active tant que l'utilisateur ne l'a pas coupée.
    const disabled = new Set(rules.filter(r => !r.enabled).map(r => r.type));
    const readMap = new Map(readRows.map(r => [r.alertHash, r]));

    const alerts: AlertDto[] = [];
    const now = new Date();

    // 1. CASH_IDLE
    const cashIdleMin = ruleMap.get('CASH_IDLE') ?? 100;
    const lastDepositByEnv = new Map<string, Date>();
    for (const transaction of transactions) {
      if (transaction.type !== 'DEPOSIT') continue;
      const existing = lastDepositByEnv.get(transaction.envelopeId);
      if (!existing || transaction.date > existing) lastDepositByEnv.set(transaction.envelopeId, transaction.date);
    }

    for (const env of envelopes) {
      // Sur un livret ou en fonds euros, le solde est placé : rien n'y « dort ».
      if (env.glyph === 'livret' || env.glyph === 'av') continue;
      if (env.cash < cashIdleMin) continue;
      const lastDeposit = lastDepositByEnv.get(env.id);
      const days = lastDeposit ? daysSince(lastDeposit, now) : Number.POSITIVE_INFINITY;
      if (days < 30) continue; // fixed 30 days window for now
      alerts.push(buildAlert(
        `cash_idle:${env.id}`,
        'CASH_IDLE',
        'warn',
        `Espèces qui dorment — ${env.label}`,
        `${formatEuro(env.cash)} disponibles depuis ${Number.isFinite(days) ? `${days} jours` : 'longtemps'} sur ${env.label}.`,
        'Voir quoi acheter',
        Number.isFinite(days) ? humanDate(days) : '',
        readMap,
      ));
    }

    // 2. PLAFOND_NEAR
    const plafondNearThreshold = asRatio(ruleMap.get('PLAFOND_NEAR') ?? 0.8);
    const txByEnv = new Map<string, Transaction[]>();
    for (const t of transactions) {
      const list = txByEnv.get(t.envelopeId) ?? [];
      list.push(t);
      txByEnv.set(t.envelopeId, list);
    }

    const activities: AccountActivity[] = envelopes.map(env => ({ ...env, operations: txByEnv.get(env.id) ?? [] }));
    for (const env of activities) {
      const { ceiling } = accountContributions(env, activities);
      if (!ceiling) continue;
      const ratio = 1 - ceiling.remaining / ceiling.limit;
      if (ratio < plafondNearThreshold) continue;
      const full = ceiling.remaining <= 0;
      // Un livret plein n'a rien d'anormal : ses intérêts continuent de s'ajouter.
      const urgent = ceiling.basis === 'payments' && ratio >= 0.95;
      alerts.push(buildAlert(
        `plafond:${env.id}`,
        'PLAFOND_NEAR',
        urgent ? 'warn' : 'info',
        full ? `${env.label} : plafond atteint` : `${env.label} : plafond proche`,
        full
          ? `Tu ne peux plus verser sur ce compte${ceiling.basis === 'balance' ? ', mais les intérêts continuent de s’ajouter' : ''}.`
          : `Encore ${formatEuro(ceiling.remaining)} avant le plafond de ${formatEuro(ceiling.limit)}.`,
        "Voir le compte",
        '',
        readMap,
      ));
    }

    // 3. DIVIDEND_RECENT
    const recentDivDays = ruleMap.get('DIVIDEND_RECENT') ?? 7;
    const recentDivs = transactions.filter(t => t.type === 'DIVIDEND' && daysSince(t.date, now) <= recentDivDays);
    for (const div of recentDivs) {
      const env = envelopes.find(e => e.id === div.envelopeId);
      const etf = div.etfIsin ? etfs.find(e => e.isin === div.etfIsin) : undefined;
      const ticker = etf?.ticker ?? '—';
      alerts.push(buildAlert(
        `div:${div.id}`,
        'DIVIDEND_RECENT',
        'gain',
        `Dividende reçu — ${ticker}`,
        `+${formatEuro(div.amount)} sur ${env?.label ?? 'ton compte'}.`,
        'Voir l’opération',
        humanDate(daysSince(div.date, now)),
        readMap,
      ));
    }

    // 4. PEA_AGE_NEAR : l'échéance des 5 ans
    for (const env of envelopes) {
      // Le type du compte fait foi : son code est un libellé libre.
      if (env.glyph !== 'pea' && env.glyph !== 'peapme') continue;
      const fiveYears = new Date(env.openedAt);
      fiveYears.setFullYear(fiveYears.getFullYear() + 5);
      const days = Math.round((fiveYears.getTime() - now.getTime()) / MS_PER_DAY);
      if (Math.abs(days) > 90) continue;
      const passed = days <= 0;
      alerts.push(buildAlert(
        `pea_age:${env.id}`,
        'PEA_AGE_NEAR',
        'info',
        passed ? `${env.label} a passé 5 ans` : `${env.label} atteint 5 ans dans ${days} j`,
        passed
          ? `Depuis le ${longDate(fiveYears)}, un retrait ne ferme plus le plan.`
          : `À partir du ${longDate(fiveYears)}, un retrait ne fermera plus le plan.`,
        'Voir le compte',
        passed ? humanDate(Math.abs(days)) : humanDate(days),
        readMap,
      ));
    }

    // 5. USD_CONCENTRATION
    const usdConcThreshold = asRatio(ruleMap.get('USD_CONCENTRATION') ?? 0.7);
    if (positions.length > 0) {
      const etfByIsin = new Map(etfs.map(e => [e.isin, e]));
      const usdValue = positions.reduce((a, p) => {
        const etf = etfByIsin.get(p.etfIsin);
        const price = p.currentPrice ?? p.avgPrice;
        return etf?.currency === 'USD' ? a + p.qty * price : a;
      }, 0);
      const totalValue = positions.reduce((a, p) => a + p.qty * (p.currentPrice ?? p.avgPrice), 0);
      const ratio = totalValue ? usdValue / totalValue : 0;
      if (ratio > usdConcThreshold) {
        alerts.push(buildAlert(
          'usd_conc',
          'USD_CONCENTRATION',
          'warn',
          'Beaucoup de dollars',
          `${Math.round(ratio * 100)} % de tes fonds sont cotés en dollars : leur valeur suit aussi le taux de change.`,
          'Voir la répartition',
          '',
          readMap,
        ));
      }
    }

    // 6. DCA_PENDING: monthly target set but no BUY this calendar month
    const monthlyTarget = userPreferences?.monthlyTarget ?? 0;
    if (monthlyTarget > 0) {
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
      const hasBuyThisMonth = transactions.some(t => t.type === 'BUY' && t.date >= monthStart);
      if (!hasBuyThisMonth) {
        const monthLabel = now.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
        alerts.push(buildAlert(
          `dca_pending:${now.getFullYear()}-${now.getMonth()}`,
          'DCA_PENDING',
          'warn',
          'Achat du mois à faire',
          `Tu vises ${formatEuro(monthlyTarget)} par mois, et rien n’a été acheté en ${monthLabel}.`,
          'Voir quoi acheter',
          'ce mois-ci',
          readMap,
        ));
      }
    }

    // 7. ALLOCATION_DRIFT : le fonds le plus éloigné de la part visée, comme sur la page Investir.
    {
      const driftThreshold = ruleMap.get('ALLOCATION_DRIFT') ?? 5; // points
      const targets = userPreferences?.allocationTargets?.etf ?? {};
      const valueByIsin = new Map(positions.map(p => [p.etfIsin, p.qty * (p.currentPrice ?? p.avgPrice)]));
      const funds = etfs
        .filter(etf => targets[etf.ticker] !== undefined)
        .map(etf => ({ name: etf.name, target: targets[etf.ticker], value: valueByIsin.get(etf.isin) ?? 0 }));
      const totalValue = funds.reduce((sum, fund) => sum + fund.value, 0);
      if (totalValue > 0) {
        const [farthest] = funds
          .map(fund => ({ ...fund, share: (fund.value / totalValue) * 100 }))
          .sort((a, b) => Math.abs(b.share - b.target) - Math.abs(a.share - a.target));
        const drift = Math.abs(farthest.share - farthest.target);
        if (drift >= driftThreshold) {
          alerts.push(buildAlert(
            'allocation_drift',
            'ALLOCATION_DRIFT',
            drift >= 10 ? 'warn' : 'info',
            'Tes fonds s’éloignent de ta répartition',
            `${farthest.name} pèse ${Math.round(farthest.share)} % au lieu de ${Math.round(farthest.target)} %. Tes prochains achats peuvent corriger l’écart, sans rien vendre.`,
            'Voir quoi acheter',
            '',
            readMap,
          ));
        }
      }
    }

    const order: Record<AlertSeverity, number> = { warn: 0, gain: 1, info: 2 };
    alerts.sort((a, b) => order[a.severity] - order[b.severity]);
    return alerts.filter(alert => !disabled.has(alert.type));
  }

  async markRead(userId: string, alertHash: string): Promise<void> {
    await this.alertReadRepository.upsert(
      { userId, alertHash, readAt: new Date() },
      { conflictPaths: ['userId', 'alertHash'], skipUpdateIfNoValuesChanged: false },
    );
  }

  async dismiss(userId: string, alertHash: string): Promise<void> {
    await this.alertReadRepository.upsert(
      { userId, alertHash, readAt: new Date(), dismissedAt: new Date() },
      { conflictPaths: ['userId', 'alertHash'], skipUpdateIfNoValuesChanged: false },
    );
  }

  async readAll(userId: string): Promise<void> {
    const alerts = await this.listForUser(userId);
    if (alerts.length === 0) return;
    const now = new Date();
    await this.alertReadRepository.upsert(
      alerts.map(a => ({ userId, alertHash: a.id, readAt: now })),
      { conflictPaths: ['userId', 'alertHash'], skipUpdateIfNoValuesChanged: false },
    );
  }
}

function buildAlert(
  id: string,
  type: AlertType,
  severity: AlertSeverity,
  title: string,
  body: string,
  cta: string,
  date: string,
  readMap: Map<string, AlertReadOrmEntity>,
): AlertDto {
  const row = readMap.get(id);
  return {
    id, type, severity, title, body, cta, date,
    read: row?.readAt != null,
    dismissed: row?.dismissedAt != null,
  };
}
