import { Injectable, signal } from '@angular/core';
import { Household } from './tax-position';

const STORAGE_KEY = 'patrimo.taxHousehold';

function stored(): Household {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'couple' ? 'couple' : 'single';
  } catch {
    return 'single';
  }
}

/** Impôts déclarés seul(e) ou en couple : l'abattement d'assurance vie en dépend. */
@Injectable({ providedIn: 'root' })
export class HouseholdService {
  private readonly selected = signal<Household>(stored());
  readonly household = this.selected.asReadonly();

  set(household: Household): void {
    this.selected.set(household);
    try {
      localStorage.setItem(STORAGE_KEY, household);
    } catch {
      // Le choix reste valable pour la session.
    }
  }
}
