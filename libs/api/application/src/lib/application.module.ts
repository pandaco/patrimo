import { Module } from '@nestjs/common';
import { AlertModule } from './alerts/alert.module';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { DcaModule } from './dca/dca.module';
import { EnvelopeModule } from './envelopes/envelope.module';
import { EtfModule } from './etfs/etf.module';
import { GoalModule } from './goals/goal.module';
import { LiabilityModule } from './liability/liability.module';
import { MarketModule } from './market/market.module';
import { PerformanceModule } from './performance/performance.module';
import { PortfolioModule } from './portfolio/portfolio.module';
import { PreferencesModule } from './preferences/preferences.module';
import { StrategyModule } from './strategy/strategy.module';
import { StatementModule } from './statements/statement.module';
import { TransactionModule } from './transactions/transaction.module';

@Module({
  imports: [
    AuthModule,
    EnvelopeModule,
    EtfModule,
    TransactionModule,
    StatementModule,
    MarketModule,
    PortfolioModule,
    PerformanceModule,
    PreferencesModule,
    AlertModule,
    DcaModule,
    StrategyModule,
    AuditModule,
    LiabilityModule,
    GoalModule,
  ],
  exports: [
    AuthModule,
    EnvelopeModule,
    EtfModule,
    TransactionModule,
    StatementModule,
    MarketModule,
    PortfolioModule,
    PerformanceModule,
    PreferencesModule,
    AlertModule,
    DcaModule,
    StrategyModule,
    AuditModule,
    LiabilityModule,
    GoalModule,
  ],
})
export class ApplicationModule {}
