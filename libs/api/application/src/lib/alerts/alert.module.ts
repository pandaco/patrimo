import { Module } from '@nestjs/common';
import { PersistenceModule } from '@patrimo/infrastructure';
import { AuthModule } from '../auth/auth.module';
import { AlertController } from './alert.controller';
import { AlertRuleService } from './alert-rule.service';

/** Ce que l'accueil rappelle dans « À faire ». La liste elle-même se calcule à l'écran. */
@Module({
  imports: [PersistenceModule, AuthModule],
  controllers: [AlertController],
  providers: [AlertRuleService],
})
export class AlertModule {}
