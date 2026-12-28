import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { AlertType } from '@patrimo/contracts';
import { ReminderRule, ReminderRuleService, ToastService } from '@patrimo/data-access';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReminderSettingsComponent } from './reminder-settings.component';

describe('ReminderSettingsComponent', () => {
  const change = vi.fn();
  const error = vi.fn();
  let fixture: ComponentFixture<ReminderSettingsComponent>;

  beforeEach(() => {
    change.mockReset().mockResolvedValue(undefined);
    error.mockReset();
    TestBed.configureTestingModule({
      providers: [
        { provide: ToastService, useValue: { error } },
        { provide: ReminderRuleService, useValue: { change, rules: signal<Record<AlertType, ReminderRule>>({
          MONTHLY_INVESTMENT: { type: 'MONTHLY_INVESTMENT', enabled: true, threshold: 0 },
          TAX_DEADLINE: { type: 'TAX_DEADLINE', enabled: false, threshold: 0 },
          CEILING_NEAR: { type: 'CEILING_NEAR', enabled: true, threshold: 80 },
        }) } },
      ],
    });
    fixture = TestBed.createComponent(ReminderSettingsComponent);
    fixture.detectChanges();
  });

  const root = () => fixture.nativeElement as HTMLElement;
  const switches = () => Array.from(root().querySelectorAll<HTMLInputElement>('input[role="switch"]'));
  const threshold = () => root().querySelector('input[type="number"]') as HTMLInputElement;
  function type(value: string): void {
    threshold().value = value;
    threshold().dispatchEvent(new Event('change'));
  }

  it('shows what is on, and the threshold of the ceiling only', () => {
    expect(switches().map(item => item.checked)).toEqual([true, false, true]);
    expect(root().querySelectorAll('input[type="number"]')).toHaveLength(1);
    expect(threshold().value).toBe('80');
  });

  it('saves a change, and refuses a threshold that means nothing', () => {
    switches()[0].click();
    expect(change).toHaveBeenLastCalledWith('MONTHLY_INVESTMENT', { enabled: false });
    type('90');
    expect(change).toHaveBeenLastCalledWith('CEILING_NEAR', { threshold: 90 });
    type('0');
    type('150');
    expect(change).toHaveBeenCalledTimes(2);
  });

  it('says so when the change could not be saved', async () => {
    change.mockRejectedValue(new Error('hors ligne'));
    switches()[1].click();
    await fixture.whenStable();
    expect(error).toHaveBeenCalled();
  });
});
