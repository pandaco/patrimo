import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { GoalDto } from '@patrimo/contracts';
import { SessionGuard } from '../auth/session.guard';
import { SessionUser } from '../auth/session-user.decorator';
import { AuthUser } from '../auth/types';
import { CreateGoalDtoBody } from './dto/create-goal.dto';
import { UpdateGoalDtoBody } from './dto/update-goal.dto';
import { GoalService } from './goal.service';

@Controller('goals')
@UseGuards(SessionGuard)
export class GoalController {
  constructor(private readonly goals: GoalService) {}

  @Get()
  list(@SessionUser() user: AuthUser): Promise<GoalDto[]> {
    return this.goals.listForUser(user.id);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@SessionUser() user: AuthUser, @Body() body: CreateGoalDtoBody): Promise<GoalDto> {
    return this.goals.create(user.id, body);
  }

  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @SessionUser() user: AuthUser,
    @Body() body: UpdateGoalDtoBody,
  ): Promise<GoalDto> {
    const updated = await this.goals.update(id, user.id, body);
    if (!updated) throw new NotFoundException('Goal not found');
    return updated;
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseUUIDPipe) id: string, @SessionUser() user: AuthUser): Promise<void> {
    const removed = await this.goals.delete(id, user.id);
    if (!removed) throw new NotFoundException('Goal not found');
  }
}
