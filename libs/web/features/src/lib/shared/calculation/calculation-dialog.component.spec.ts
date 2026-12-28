import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { afterEach, describe, expect, it } from 'vitest';
import { CalculationService } from './calculation-dialog.component';

describe('CalculationService', () => {
  afterEach(() => TestBed.inject(MatDialog).closeAll());
  const text = () => document.querySelector('[data-testid="calculation"]')?.textContent?.replace(/\s+/g, ' ').trim();

  it('opens the calculation, line by line, with its note', () => {
    TestBed.inject(CalculationService).show({
      title: 'D’où vient ta plus-value ?', subtitle: 'PEA', note: 'C’est une estimation.',
      blocks: [{ title: 'L’addition', steps: [{ label: 'Valeur', detail: '10 parts', amount: '100 €' }, { label: 'Ta plus-value', amount: '+ 20 €', kind: 'total' }] }],
    });
    TestBed.tick();
    expect(text()).toContain('D’où vient ta plus-value ?');
    expect(text()).toContain('Valeur 10 parts100 €');
    expect(text()).toContain('Ta plus-value + 20 €');
    expect(text()).toContain('C’est une estimation.');
  });

  it('opens nothing when there is nothing to explain', () => {
    TestBed.inject(CalculationService).show(null);
    TestBed.tick();
    expect(text()).toBeUndefined();
  });
});
