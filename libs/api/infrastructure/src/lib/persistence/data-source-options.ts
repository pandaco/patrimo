import { DataSourceOptions } from 'typeorm';
import { AlertRuleOrmEntity } from './orm-entities/alert-rule.orm-entity';
import { DcaPlanOrmEntity } from './orm-entities/dca-plan.orm-entity';
import { EnvelopeOrmEntity } from './orm-entities/envelope.orm-entity';
import { EtfOrmEntity } from './orm-entities/etf.orm-entity';
import { TransactionOrmEntity } from './orm-entities/transaction.orm-entity';
import { UserOrmEntity } from './orm-entities/user.orm-entity';
import { UserPreferencesOrmEntity } from './orm-entities/user-preferences.orm-entity';
import { StrategyVersionOrmEntity } from './orm-entities/strategy-version.orm-entity';
import { AuditLogOrmEntity } from './orm-entities/audit-log.orm-entity';
import { Init1780531200000 } from './migrations/1780531200000-Init';
import { UserPreferences1780617600000 } from './migrations/1780617600000-UserPreferences';
import { AlertRead1780640000000 } from './migrations/1780640000000-AlertRead';
import { AddEtfExposure1780657093906 } from './migrations/1780657093906-AddEtfExposure';
import { AddAlertRule1780670633581 } from './migrations/1780670633581-AddAlertRule';
import { AddDcaPlan1780677838544 } from './migrations/1780677838544-AddDcaPlan';
import { AddUiPrefs1781222400000 } from './migrations/1781222400000-AddUiPrefs';
import { AddTransactionTaxes1781308800000 } from './migrations/1781308800000-AddTransactionTaxes';
import { AddBenchmarkPref1781310000000 } from './migrations/1781310000000-AddBenchmarkPref';
import { AddEtfWatchOnly1781311000000 } from './migrations/1781311000000-AddEtfWatchOnly';
import { AddTransferId1781312000000 } from './migrations/1781312000000-AddTransferId';
import { AddStrategyVersion1781400000000 } from './migrations/1781400000000-AddStrategyVersion';
import { AddAuditLog1781500000000 } from './migrations/1781500000000-AddAuditLog';
import { WidenEtfTickerTo201781600000000 } from './migrations/1781600000000-Widen-etf-ticker-to-20';
import { WidenEtfAllocTo321781601000000 } from './migrations/1781601000000-Widen-etf-alloc-to-32';
import { AddLivretRatePct1781700000000 } from './migrations/1781700000000-AddLivretRatePct';
import { AddWealthSnapshot1782172800000 } from './migrations/1782172800000-AddWealthSnapshot';
import { WealthSnapshotOrmEntity } from './orm-entities/wealth-snapshot.orm-entity';
import { AddLiability1782259200000 } from './migrations/1782259200000-AddLiability';
import { LiabilityOrmEntity } from './orm-entities/liability.orm-entity';
import { GoalOrmEntity } from './orm-entities/goal.orm-entity';
import { InstrumentValuationOrmEntity } from './orm-entities/instrument-valuation.orm-entity';
import { AddInstrumentValuationList1785110400000 } from './migrations/1785110400000-AddInstrumentValuationList';
import { AddEnvelopeDeclaredContributionList1785196800000 } from './migrations/1785196800000-AddEnvelopeDeclaredContributionList';
import { AddEtfAssetType1785283200000 } from './migrations/1785283200000-AddEtfAssetType';
import { AddRegularOperations1785369600000 } from './migrations/1785369600000-AddRegularOperations';
import { AddPaymentOrigin1798675200000 } from './migrations/1798675200000-AddPaymentOrigin';
import { AddFiscalBasis1798678800000 } from './migrations/1798678800000-AddFiscalBasis';
import { AddGoalList1785024000000 } from './migrations/1785024000000-AddGoalList';
import { DropEtfWatchOnly1783987200000 } from './migrations/1783987200000-DropEtfWatchOnly';
import { AlertReadUnique1784141530365 } from './migrations/1784141530365-alert_read_unique';
import { AddGoals1784558006795 } from './migrations/1784558006795-AddGoals';

export const ORM_ENTITIES = [
  UserOrmEntity,
  UserPreferencesOrmEntity,
  AlertRuleOrmEntity,
  DcaPlanOrmEntity,
  EnvelopeOrmEntity,
  EtfOrmEntity,
  TransactionOrmEntity,
  StrategyVersionOrmEntity,
  AuditLogOrmEntity,
  WealthSnapshotOrmEntity,
  LiabilityOrmEntity,
  GoalOrmEntity,
  InstrumentValuationOrmEntity,
] as const;

export const ORM_MIGRATIONS = [
  Init1780531200000,
  UserPreferences1780617600000,
  AlertRead1780640000000,
  AddEtfExposure1780657093906,
  AddAlertRule1780670633581,
  AddDcaPlan1780677838544,
  AddUiPrefs1781222400000,
  AddTransactionTaxes1781308800000,
  AddBenchmarkPref1781310000000,
  AddEtfWatchOnly1781311000000,
  AddTransferId1781312000000,
  AddStrategyVersion1781400000000,
  AddAuditLog1781500000000,
  WidenEtfTickerTo201781600000000,
  WidenEtfAllocTo321781601000000,
  AddLivretRatePct1781700000000,
  AddWealthSnapshot1782172800000,
  AddLiability1782259200000,
  DropEtfWatchOnly1783987200000,
  AlertReadUnique1784141530365,
  AddGoals1784558006795,
  AddGoalList1785024000000,
  AddInstrumentValuationList1785110400000,
  AddEnvelopeDeclaredContributionList1785196800000,
  AddEtfAssetType1785283200000,
  AddRegularOperations1785369600000,
  AddPaymentOrigin1798675200000,
  AddFiscalBasis1798678800000,
];

export function buildDataSourceOptions(databaseUrl: string): DataSourceOptions {
  return {
    type: 'postgres',
    url: databaseUrl,
    entities: [...ORM_ENTITIES],
    migrations: ORM_MIGRATIONS,
    migrationsRun: false,
    synchronize: false,
    logging: false,
  };
}
