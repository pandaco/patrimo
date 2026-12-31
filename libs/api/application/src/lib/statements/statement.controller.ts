import {
  BadRequestException, Body, Controller, Post, UploadedFiles, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import type { StatementChoicesDto, StatementImportResultDto, StatementPreviewDto } from '@patrimo/contracts';
import { SessionGuard } from '../auth/session.guard';
import { SessionUser } from '../auth/session-user.decorator';
import { AuthUser } from '../auth/types';
import { StatementFile } from './statement-files';
import { StatementService } from './statement.service';

interface UploadedStatement {
  originalname: string;
  buffer: Buffer;
}

const files = () => FilesInterceptor('files', 6, { limits: { fileSize: 2_000_000, fieldSize: 200_000 } });

function toFiles(uploaded: UploadedStatement[] | undefined): StatementFile[] {
  if (!uploaded?.length) throw new BadRequestException('Missing file');
  return uploaded.map(file => ({ name: file.originalname, data: file.buffer }));
}

const isStrings = (value: unknown): boolean =>
  typeof value === 'object' && value !== null && Object.values(value).every(item => typeof item === 'string');

/** Les choix arrivent en JSON à côté des fichiers : la validation globale ne les voit pas. */
function toChoices(raw: unknown): StatementChoicesDto {
  if (raw === undefined) return {};
  let value: StatementChoicesDto;
  try {
    value = JSON.parse(String(raw)) as StatementChoicesDto;
  } catch {
    throw new BadRequestException('Invalid choices');
  }
  const { accounts, instruments, selected } = value ?? {};
  if (
    (accounts !== undefined && !isStrings(accounts)) ||
    (instruments !== undefined && !isStrings(instruments)) ||
    (selected !== undefined && !(Array.isArray(selected) && isStrings(selected)))
  ) {
    throw new BadRequestException('Invalid choices');
  }
  return value;
}

@Controller('statements')
@UseGuards(SessionGuard)
export class StatementController {
  constructor(private readonly statements: StatementService) {}

  @Post('preview')
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  @UseInterceptors(files())
  preview(
    @SessionUser() user: AuthUser,
    @UploadedFiles() uploaded: UploadedStatement[] | undefined,
    @Body('choices') choices: unknown,
  ): Promise<StatementPreviewDto> {
    return this.statements.preview(user.id, toFiles(uploaded), toChoices(choices));
  }

  @Post('import')
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @UseInterceptors(files())
  import(
    @SessionUser() user: AuthUser,
    @UploadedFiles() uploaded: UploadedStatement[] | undefined,
    @Body('choices') choices: unknown,
  ): Promise<StatementImportResultDto> {
    return this.statements.apply(user.id, toFiles(uploaded), toChoices(choices));
  }
}
