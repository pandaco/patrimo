import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { API_BASE_URL } from './api-base-url';
import { AuthService } from './auth.service';
import { ReminderRuleService } from './reminder-rule.service';

describe('ReminderRuleService', () => {
  let service: ReminderRuleService;
  let http: HttpTestingController;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: '/api' },
        { provide: AuthService, useValue: { isAuthenticated: signal(true) } },
      ],
    });
    service = TestBed.inject(ReminderRuleService);
    http = TestBed.inject(HttpTestingController);
    TestBed.tick();
    // Une règle d'avant, qui n'existe plus : elle est ignorée.
    http.expectOne('/api/alerts/rules').flush([
      { id: 'old', type: 'CASH_IDLE', threshold: 100, channels: ['WEB'], enabled: false },
      { id: 'near', type: 'CEILING_NEAR', threshold: 90, channels: ['WEB'], enabled: true },
    ]);
    await TestBed.inject(ApplicationRef).whenStable();
  });

  it('keeps everything on until the user turns it off', () => {
    expect(service.rules()).toEqual({
      MONTHLY_INVESTMENT: { type: 'MONTHLY_INVESTMENT', enabled: true, threshold: 0 },
      TAX_DEADLINE: { type: 'TAX_DEADLINE', enabled: true, threshold: 0 },
      CEILING_NEAR: { type: 'CEILING_NEAR', enabled: true, threshold: 90 },
    });
  });

  it('creates a rule the first time, then changes it', () => {
    void service.change('TAX_DEADLINE', { enabled: false });
    const created = http.expectOne('/api/alerts/rules');
    expect(created.request.method).toBe('POST');
    expect(created.request.body).toEqual({ type: 'TAX_DEADLINE', threshold: 0, channels: ['WEB'], enabled: false });

    void service.change('CEILING_NEAR', { threshold: 85 });
    const changed = http.expectOne('/api/alerts/rules/near');
    expect(changed.request.method).toBe('PATCH');
    expect(changed.request.body).toEqual({ threshold: 85 });
  });
});
