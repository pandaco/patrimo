import { Module } from '@nestjs/common';
import { INSTRUMENT_SEARCH, ISIN_DIRECTORY } from './market-tokens';
import { OpenFigiIsinDirectory } from './openfigi-isin-directory';
import { YahooInstrumentSearch } from './yahoo-instrument-search';

@Module({
  providers: [
    { provide: INSTRUMENT_SEARCH, useClass: YahooInstrumentSearch },
    { provide: ISIN_DIRECTORY,    useClass: OpenFigiIsinDirectory },
  ],
  exports: [INSTRUMENT_SEARCH, ISIN_DIRECTORY],
})
export class InstrumentSearchModule {}
