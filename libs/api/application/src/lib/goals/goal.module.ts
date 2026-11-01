import { Module } from '@nestjs/common';
import { PersistenceModule } from '@patrimo/infrastructure';
import { AuthModule } from '../auth/auth.module';
import { GoalController } from './goal.controller';
import { GoalService } from './goal.service';

@Module({
  imports: [PersistenceModule, AuthModule],
  controllers: [GoalController],
  providers: [GoalService],
})
export class GoalModule {}
