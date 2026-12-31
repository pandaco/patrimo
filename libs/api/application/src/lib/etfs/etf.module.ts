import { Module } from '@nestjs/common';
import { InstrumentSearchModule, PersistenceModule } from '@patrimo/infrastructure';
import { AuthModule } from '../auth/auth.module';
import { MarketModule } from '../market/market.module';
import { EtfController } from './etf.controller';
import { EtfService } from './etf.service';
import { InstrumentLookupService } from './instrument-lookup.service';

@Module({
  imports: [PersistenceModule, AuthModule, MarketModule, InstrumentSearchModule],
  controllers: [EtfController],
  providers: [EtfService, InstrumentLookupService],
})
export class EtfModule {}
