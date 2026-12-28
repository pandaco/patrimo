import { Injectable, signal } from '@angular/core';

const STORAGE_KEY = 'patrimo:postponed';
const DAY_MS = 86_400_000;

function stored(): Record<string, number> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    return value !== null && typeof value === 'object' ? value as Record<string, number> : {};
  } catch {
    return {};
  }
}

/** « Plus tard » : une ligne d'« À faire » mise de côté, et le moment où elle revient. */
@Injectable({ providedIn: 'root' })
export class PostponedService {
  private readonly until = signal(stored());

  isPostponed(id: string, now = Date.now()): boolean {
    return (this.until()[id] ?? 0) > now;
  }

  postpone(id: string, days: number, now = Date.now()): void {
    // Les lignes déjà revenues n'ont plus à être retenues.
    const pending = Object.entries(this.until()).filter(([, moment]) => moment > now);
    this.until.set({ ...Object.fromEntries(pending), [id]: now + days * DAY_MS });
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.until()));
    } catch {
      // Le choix reste valable pour la session.
    }
  }
}
