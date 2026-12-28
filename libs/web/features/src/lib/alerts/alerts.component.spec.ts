import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { AlertRuleDto } from '@patrimo/contracts';
import { Alert, AlertService, ToastService } from '@patrimo/data-access';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AlertsComponent } from './alerts.component';

describe('AlertsComponent', () => {
  const rules = signal<AlertRuleDto[]>([]);
  const createRule = vi.fn().mockResolvedValue(undefined);
  const updateRule = vi.fn().mockResolvedValue(undefined);
  let fixture: ComponentFixture<AlertsComponent>;

  beforeEach(() => {
    rules.set([{ id: 'r1', type: 'PLAFOND_NEAR', threshold: 0.8, enabled: true } as AlertRuleDto, { id: 'r2', type: 'CASH_IDLE', threshold: 100, enabled: false } as AlertRuleDto]);
    createRule.mockClear();
    updateRule.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ToastService, useValue: { error: vi.fn() } },
        { provide: AlertService, useValue: { rules, createRule, updateRule, dismiss: vi.fn(), loading: signal(false), all: signal([
          { id: 'a', type: 'DCA_PENDING', severity: 'warn', title: 'Achat du mois à faire', body: '', cta: 'Voir quoi acheter', dismissed: false },
          { id: 'b', type: 'CASH_IDLE', severity: 'warn', title: 'Ancienne', body: '', cta: '', dismissed: true },
        ] as Alert[]) } },
      ],
    });
    fixture = TestBed.createComponent(AlertsComponent);
    fixture.detectChanges();
  });

  const root = () => fixture.nativeElement as HTMLElement;
  const rule = (label: string) => Array.from(root().querySelectorAll('.rules li')).find(item => item.textContent?.includes(label)) as HTMLElement;

  it('shows what is active and keeps the ignored ones folded', () => {
    expect(root().querySelectorAll('.alerts li')).toHaveLength(1);
    expect(root().querySelector('.alerts a')?.getAttribute('href')).toBe('/invest');
    expect(root().textContent).toContain('Voir les alertes ignorées (1)');
  });

  it('shows a rule as on until it is turned off, like the server does', () => {
    expect((rule('Aucun achat').querySelector('input') as HTMLInputElement).checked).toBe(true);
    expect((rule('Des espèces').querySelector('input') as HTMLInputElement).checked).toBe(false);
    expect((rule('Un plafond').querySelector('input[type="number"]') as HTMLInputElement).value).toBe('80');
  });

  it('creates the rule the first time it is turned off', async () => {
    (rule('Aucun achat').querySelector('input') as HTMLInputElement).click();
    await fixture.whenStable();
    expect(createRule).toHaveBeenCalledWith(expect.objectContaining({ type: 'DCA_PENDING', enabled: false }));
    (rule('Des espèces').querySelector('input') as HTMLInputElement).click();
    await fixture.whenStable();
    expect(updateRule).toHaveBeenCalledWith('r2', { enabled: true });
  });
});
