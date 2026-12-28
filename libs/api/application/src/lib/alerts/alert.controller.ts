import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { AlertRuleDto, CreateAlertRuleDto, UpdateAlertRuleDto } from '@patrimo/contracts';
import { SessionGuard } from '../auth/session.guard';
import { SessionUser } from '../auth/session-user.decorator';
import { AuthUser } from '../auth/types';
import { AlertRuleService } from './alert-rule.service';

@Controller('alerts')
@UseGuards(SessionGuard)
export class AlertController {
  constructor(private readonly rules: AlertRuleService) {}

  @Get('rules')
  listRules(@SessionUser() user: AuthUser): Promise<AlertRuleDto[]> {
    return this.rules.list(user.id);
  }

  @Post('rules')
  createRule(
    @SessionUser() user: AuthUser,
    @Body() body: CreateAlertRuleDto,
  ): Promise<AlertRuleDto> {
    return this.rules.create(user.id, body);
  }

  @Patch('rules/:id')
  async updateRule(
    @SessionUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: UpdateAlertRuleDto,
  ): Promise<AlertRuleDto> {
    const updated = await this.rules.update(id, user.id, body);
    if (!updated) throw new NotFoundException('Rule not found');
    return updated;
  }

  @Delete('rules/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteRule(
    @SessionUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<void> {
    const deleted = await this.rules.delete(id, user.id);
    if (!deleted) throw new NotFoundException('Rule not found');
  }
}
