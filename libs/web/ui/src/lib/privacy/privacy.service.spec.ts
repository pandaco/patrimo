import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PrivacyService } from './privacy.service';

const STORAGE_KEY = 'patrimo:privacy';

function create(): PrivacyService {
  TestBed.resetTestingModule();
  return TestBed.inject(PrivacyService);
}

describe('PrivacyService', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-privacy');
  });
  afterEach(() => localStorage.clear());

  it('shows the amounts by default', () => {
    const privacy = create();
    TestBed.tick();
    expect(privacy.hidden()).toBe(false);
    expect(document.documentElement.getAttribute('data-privacy')).toBeNull();
  });

  it('hides the amounts on the page once toggled, and shows them again on the next toggle', () => {
    const privacy = create();
    privacy.toggle();
    TestBed.tick();
    expect(privacy.hidden()).toBe(true);
    expect(document.documentElement.getAttribute('data-privacy')).toBe('on');

    privacy.toggle();
    TestBed.tick();
    expect(document.documentElement.getAttribute('data-privacy')).toBeNull();
  });

  it('remembers the choice across a reload', () => {
    create().toggle();
    TestBed.tick();
    expect(localStorage.getItem(STORAGE_KEY)).toBe('1');

    const reloaded = create();
    TestBed.tick();
    expect(reloaded.hidden()).toBe(true);
    expect(document.documentElement.getAttribute('data-privacy')).toBe('on');
  });

  it('keeps working when the browser refuses to store anything', () => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = () => { throw new Error('quota'); };
    try {
      const privacy = create();
      privacy.toggle();
      TestBed.tick();
      expect(privacy.hidden()).toBe(true);
    } finally {
      Storage.prototype.setItem = original;
    }
  });

  describe('masking the amounts of the page', () => {
    function addLine(html: string): HTMLElement {
      const host = document.createElement('div');
      host.innerHTML = html;
      document.body.appendChild(host);
      return host;
    }

    afterEach(() => document.body.replaceChildren());

    it('marks the element holding a euro amount, whatever its class, and leaves the rest alone', () => {
      const host = addLine('<span id="a">12 345,67 €</span><span id="b">28 titres</span><span id="c">+3,5 %</span>');
      const privacy = create();
      privacy.toggle();
      TestBed.tick();

      expect(host.querySelector('#a')?.classList.contains('privacy-mask')).toBe(true);
      expect(host.querySelector('#b')?.classList.contains('privacy-mask')).toBe(false);
      expect(host.querySelector('#c')?.classList.contains('privacy-mask')).toBe(false);
    });

    it('masks an amount that appears after the mode was switched on', async () => {
      const privacy = create();
      privacy.toggle();
      TestBed.tick();

      const host = addLine('<p id="late">Il reste 5 400,00 € disponibles</p>');
      await Promise.resolve();

      expect(host.querySelector('#late')?.classList.contains('privacy-mask')).toBe(true);
    });

    it('masks the amount a text node turns into when its value is updated in place', async () => {
      const host = addLine('<span id="live">en attente</span>');
      const privacy = create();
      privacy.toggle();
      TestBed.tick();

      const text = host.querySelector('#live')?.firstChild as Text;
      text.textContent = '1 000 €';
      await Promise.resolve();

      expect(host.querySelector('#live')?.classList.contains('privacy-mask')).toBe(true);
    });

    it('removes every mark when the amounts are shown again', () => {
      const host = addLine('<span>12 €</span><span>34 €</span>');
      const privacy = create();
      privacy.toggle();
      TestBed.tick();
      privacy.toggle();
      TestBed.tick();

      expect(host.querySelectorAll('.privacy-mask')).toHaveLength(0);
    });
  });
});
