import { Module } from '@nestjs/common';
import { PersistenceModule } from '@patrimo/infrastructure';
import { AuthModule } from '../auth/auth.module';
import { MarketModule } from '../market/market.module';
import { StatementController } from './statement.controller';
import { StatementService } from './statement.service';

@Module({
  imports: [PersistenceModule, AuthModule, MarketModule],
  controllers: [StatementController],
  providers: [StatementService],
})
export class StatementModule {}
