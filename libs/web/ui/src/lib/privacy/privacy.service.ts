import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, effect, inject, signal } from '@angular/core';

const STORAGE_KEY = 'patrimo:privacy';
const MASK_CLASS = 'privacy-mask';
// A number followed by a currency sign: « 12 345,67 € », « 5 400 € », « $1,200 ». `\s` also
// covers the narrow and non-breaking spaces used as thousands separators.
const AMOUNT = /\d[\d\s.,]*\s?[€$£]|[€$£]\s?\d/;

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
 *
 * Amounts are found by their content (a number followed by a currency sign), not
 * by a CSS class: figures are printed by dozens of templates with their own
 * markup, and a class list would always miss some. The element holding the text
 * gets a mark class, so Angular keeps updating the very same text nodes.
 */
@Injectable({ providedIn: 'root' })
export class PrivacyService {
  private readonly document = inject(DOCUMENT);
  private observer: MutationObserver | null = null;

  readonly hidden = signal(readStoredChoice());

  constructor() {
    effect(() => {
      const root = this.document.documentElement;
      if (this.hidden()) {
        root.setAttribute('data-privacy', 'on');
        this.startMasking();
      } else {
        root.removeAttribute('data-privacy');
        this.stopMasking();
      }
    });
    inject(DestroyRef).onDestroy(() => this.stopMasking());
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

  private startMasking(): void {
    const body = this.document.body;
    if (!body || this.observer) return;
    this.maskWithin(body);
    this.observer = new MutationObserver(records => {
      for (const record of records) {
        if (record.type === 'characterData') this.maskText(record.target);
        record.addedNodes.forEach(node => this.maskWithin(node));
      }
    });
    this.observer.observe(body, { childList: true, subtree: true, characterData: true });
  }

  private stopMasking(): void {
    this.observer?.disconnect();
    this.observer = null;
    this.document.querySelectorAll(`.${MASK_CLASS}`).forEach(element => element.classList.remove(MASK_CLASS));
  }

  private maskWithin(node: Node): void {
    if (node.nodeType === Node.TEXT_NODE) {
      this.maskText(node);
      return;
    }
    const walker = this.document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    for (let text = walker.nextNode(); text; text = walker.nextNode()) this.maskText(text);
  }

  private maskText(node: Node): void {
    const parent = node.parentElement;
    if (parent && AMOUNT.test(node.textContent ?? '')) parent.classList.add(MASK_CLASS);
  }
}
