import { Module } from '@nestjs/common';
import { PersistenceModule } from '@patrimo/infrastructure';
import { AuthModule } from '../auth/auth.module';
import { ExchangeRateController } from './exchange-rate.controller';
import { ExchangeRateService } from './exchange-rate.service';
import { PriceCacheService } from './price-cache.service';
import { PriceService } from './price.service';
import { PriceWarmerCron } from './price-warmer.cron';
import { YahooPriceProvider } from './yahoo-price.provider';
import { JustEtfProvider } from './justetf.provider';

@Module({
  imports: [PersistenceModule, AuthModule],
  controllers: [ExchangeRateController],
  providers: [PriceCacheService, YahooPriceProvider, JustEtfProvider, PriceService, PriceWarmerCron, ExchangeRateService],
  exports: [PriceService, ExchangeRateService],
})
export class MarketModule {}
