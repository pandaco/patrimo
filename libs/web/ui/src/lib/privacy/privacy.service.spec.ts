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
});
