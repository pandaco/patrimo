import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { ApplicationRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { PerformancePeriod, WealthOverviewDto } from '@patrimo/contracts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { API_BASE_URL } from './api-base-url';
import { AuthService } from './auth.service';
import { DataChangeService } from './data-change.service';
import { PeriodService } from './period.service';
import { WealthOverviewService } from './wealth-overview.service';

const answer = (period: PerformancePeriod): WealthOverviewDto => ({ period, labels: [], lines: [] });

describe('WealthOverviewService', () => {
  const signedIn = signal(true);
  const period = signal<PerformancePeriod>('YTD');
  let http: HttpTestingController;
  let service: WealthOverviewService;

  beforeEach(() => {
    signedIn.set(true);
    period.set('YTD');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: '/api' },
        { provide: AuthService, useValue: { isAuthenticated: signedIn } },
        { provide: PeriodService, useValue: { period } },
      ],
    });
    service = TestBed.inject(WealthOverviewService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  async function serve(expected: PerformancePeriod): Promise<void> {
    TestBed.tick();
    http.expectOne(`/api/performance/overview?period=${expected}`).flush(answer(expected));
    await TestBed.inject(ApplicationRef).whenStable();
  }

  it('keeps the previous amounts on screen while another period loads', async () => {
    expect(service.overview()).toBeNull();
    await serve('YTD');
    expect(service.overview()?.period).toBe('YTD');

    period.set('1M');
    TestBed.tick();
    expect(service.loading()).toBe(true);
    expect(service.overview()?.period).toBe('YTD');
    await serve('1M');
    expect(service.overview()?.period).toBe('1M');
  });

  it('asks again after a write', async () => {
    await serve('YTD');
    TestBed.inject(DataChangeService).notify();
    await serve('YTD');
    expect(service.overview()?.period).toBe('YTD');
  });

  it('keeps the last known amounts and reports the error when a refresh fails', async () => {
    await serve('YTD');
    // L'écran lit la valeur : c'est elle qui doit rester.
    expect(service.overview()?.period).toBe('YTD');
    period.set('1W');
    TestBed.tick();
    http.expectOne('/api/performance/overview?period=1W').flush('down', { status: 500, statusText: 'Server Error' });
    await TestBed.inject(ApplicationRef).whenStable();
    expect(service.error()).toBeDefined();
    expect(service.overview()?.period).toBe('YTD');
  });

  it('forgets everything on sign-out', async () => {
    await serve('YTD');
    signedIn.set(false);
    TestBed.tick();
    expect(service.overview()).toBeNull();
  });
});
