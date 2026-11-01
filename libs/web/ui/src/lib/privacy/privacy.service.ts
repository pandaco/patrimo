import { DOCUMENT } from '@angular/common';
import { Injectable, effect, inject, signal } from '@angular/core';

const STORAGE_KEY = 'patrimo:privacy';

function readStoredChoice(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Privacy mode: blurs every amount of the page so the screen can be shown or
 * shared without exposing the figures. The choice lives in the browser only.
 */
@Injectable({ providedIn: 'root' })
export class PrivacyService {
  private readonly document = inject(DOCUMENT);

  readonly hidden = signal(readStoredChoice());

  constructor() {
    effect(() => {
      const root = this.document.documentElement;
      if (this.hidden()) root.setAttribute('data-privacy', 'on');
      else root.removeAttribute('data-privacy');
    });
  }

  toggle(): void {
    const next = !this.hidden();
    this.hidden.set(next);
    try {
      localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
    } catch {
      // Storage refused: the mode still holds for this session.
    }
  }
}
