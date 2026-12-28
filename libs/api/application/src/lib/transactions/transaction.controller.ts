import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { ImportTransactionsResultDto, TransactionDto } from '@patrimo/contracts';
import { SessionGuard } from '../auth/session.guard';
import { SessionUser } from '../auth/session-user.decorator';
import { AuthUser } from '../auth/types';
import { CreateTransactionDtoBody } from './dto/create-transaction.dto';
import { CreateTransferDtoBody } from './dto/create-transfer.dto';
import { UpdateTransactionDtoBody } from './dto/update-transaction.dto';
import { TransactionService } from './transaction.service';

@Controller('transactions')
@UseGuards(SessionGuard)
export class TransactionController {
  constructor(private readonly transactions: TransactionService) {}

  @Get()
  list(@SessionUser() user: AuthUser): Promise<TransactionDto[]> {
    return this.transactions.listForUser(user.id);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(
    @SessionUser() user: AuthUser,
    @Body() body: CreateTransactionDtoBody,
  ): Promise<TransactionDto> {
    return this.transactions.create(user.id, body);
  }

  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @SessionUser() user: AuthUser,
    @Body() body: UpdateTransactionDtoBody,
  ): Promise<TransactionDto> {
    const updated = await this.transactions.update(id, user.id, body);
    if (!updated) throw new NotFoundException('Transaction not found');
    return updated;
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @SessionUser() user: AuthUser,
  ): Promise<void> {
    const removed = await this.transactions.delete(id, user.id);
    if (!removed) throw new NotFoundException('Transaction not found');
  }

  @Post('transfer')
  transfer(
    @SessionUser() user: AuthUser,
    @Body() body: CreateTransferDtoBody,
  ): Promise<TransactionDto[]> {
    return this.transactions.createTransfer(user.id, body);
  }

  @Post('import')
  @Throttle({ default: { ttl: 60_000, limit: 5 } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 1_000_000 } }))
  import(
    @SessionUser() user: AuthUser,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    @UploadedFile() file: any,
  ): Promise<ImportTransactionsResultDto> {
    if (!file) throw new BadRequestException('Missing file');
    return this.transactions.importCsv(user.id, file.buffer.toString());
  }

  @Get('export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="transactions.csv"')
  exportCsv(@SessionUser() user: AuthUser): Promise<string> {
    return this.transactions.exportCsv(user.id);
  }
}
