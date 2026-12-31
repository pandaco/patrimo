import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { StatementChoicesDto, StatementImportResultDto, StatementPreviewDto } from '@patrimo/contracts';
import { firstValueFrom } from 'rxjs';
import { API_BASE_URL } from './api-base-url';
import { DataChangeService } from './data-change.service';
import { EtfService } from './etf.service';
import { TransactionService } from './transaction.service';

/** Fichiers des banques : les lire d'abord, puis enregistrer les lignes retenues. */
@Injectable({ providedIn: 'root' })
export class StatementService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);
  private readonly changes = inject(DataChangeService);
  private readonly etfs = inject(EtfService);
  private readonly transactions = inject(TransactionService);

  preview(files: readonly File[], choices: StatementChoicesDto): Promise<StatementPreviewDto> {
    return this.send<StatementPreviewDto>('preview', files, choices);
  }

  async import(files: readonly File[], choices: StatementChoicesDto): Promise<StatementImportResultDto> {
    const result = await this.send<StatementImportResultDto>('import', files, choices);
    this.transactions.reload();
    this.etfs.reload();
    this.changes.notify();
    return result;
  }

  private send<T>(route: 'preview' | 'import', files: readonly File[], choices: StatementChoicesDto): Promise<T> {
    const form = new FormData();
    for (const file of files) form.append('files', file);
    form.append('choices', JSON.stringify(choices));
    return firstValueFrom(this.http.post<T>(`${this.baseUrl}/statements/${route}`, form));
  }
}
