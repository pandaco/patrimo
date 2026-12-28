import { Controller, Get, UseGuards } from '@nestjs/common';
import { SessionGuard } from '../auth/session.guard';
import { ExchangeRateService } from './exchange-rate.service';

@Controller('market')
@UseGuards(SessionGuard)
export class ExchangeRateController {
  constructor(private readonly exchangeRates: ExchangeRateService) {}

  @Get('exchange-rates')
  rates(): Promise<Record<string, number>> {
    return this.exchangeRates.getRates();
  }
}
