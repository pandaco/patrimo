import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService, EtfService, ToastService, UserService } from '@patrimo/data-access';
import { KeyboardShortcutService } from '@patrimo/ui';
import { UserMenuComponent } from './user-menu.component';

describe('UserMenuComponent', () => {
  const forceRefresh = jest.fn();
  const openSearch = jest.fn();
  const success = jest.fn();
  const error = jest.fn();
  let fixture: ComponentFixture<UserMenuComponent>;

  beforeEach(() => {
    [forceRefresh, openSearch, success, error].forEach(mock => mock.mockReset());
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { logout: jest.fn() } },
        { provide: EtfService, useValue: { forceRefresh } },
        { provide: ToastService, useValue: { success, error } },
        { provide: KeyboardShortcutService, useValue: { openSearch, openShortcuts: jest.fn() } },
        { provide: UserService, useValue: { currentUser: signal({ firstName: 'Camille', initials: 'CD' }) } },
      ],
    });
    fixture = TestBed.createComponent(UserMenuComponent);
    fixture.detectChanges();
  });

  const root = () => fixture.nativeElement as HTMLElement;
  const menu = () => root().querySelector('[data-testid="user-menu"]');
  function press(testId: string): void {
    (root().querySelector(`[data-testid="${testId}"]`) as HTMLElement).click();
    fixture.detectChanges();
  }

  it('opens the search, and closes on any choice', () => {
    expect(menu()).toBeNull();
    press('user-menu-trigger');
    press('global-search-trigger');
    expect(openSearch).toHaveBeenCalledTimes(1);
    expect(menu()).toBeNull();
  });

  it('stays open while prices refresh, then says it is done', async () => {
    let finish: () => void = () => undefined;
    forceRefresh.mockReturnValue(new Promise<void>(resolve => { finish = resolve; }));
    press('user-menu-trigger');
    press('refresh-prices');
    expect(menu()?.textContent).toContain('Actualisation…');
    finish();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(success).toHaveBeenCalledWith('Cours actualisés.');
    expect(menu()).toBeNull();
  });

  it('says when the refresh failed', async () => {
    forceRefresh.mockRejectedValue(new Error('hors ligne'));
    press('user-menu-trigger');
    press('refresh-prices');
    await fixture.whenStable();
    expect(error).toHaveBeenCalledTimes(1);
  });

  it('shows only the initials, without keyboard shortcuts, on a phone', () => {
    fixture.componentRef.setInput('compact', true);
    fixture.detectChanges();
    expect(root().textContent).not.toContain('Camille');
    press('user-menu-trigger');
    expect(menu()?.textContent).toContain('Réglages');
    expect(menu()?.textContent).not.toContain('Raccourcis');
  });
});
