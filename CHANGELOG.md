# Changelog

Versions follow three rules:

- **Major**: a figure is no longer worked out the same way, or a page goes away.
- **Minor**: something new, while existing figures keep their meaning.
- **Patch**: a mistake repaired.

## 2.0.1 (2026-12-29)

- Texts on screen address nobody any more: no « tu », « vous » or « je ». Instructions are infinitives, and buttons name the operation.
- The sign-in page says what the application does today, in plain words.

## 2.0.0 (2026-12-28)

### Changed figures

- The total counts every account and its cash (ADR 008).
- The percentage is measured on the average money placed, so a recent payment no longer pulls it toward zero (ADR 010).
- One day follows the last trading session, with the prices of the day.
- Every page reads its amounts from the same source (ADR 009).
- Sale fees are subtracted from the plus-value instead of added.
- The past prices of gold come from Frankfurt, and the rates of regulated savings are up to date.

### Changed pages

- Twenty-four screens became nine pages. Former addresses redirect.
- New indigo theme, menu in six entries, explanations in short bubbles.
- « Compte » and « plus-value » are the only words used on screen for these two things.

### Added

- Home: plus-value over a chosen period, by type or by account, origin of the total, and what needs a gesture.
- One window to record and correct every operation, transfers included.
- Operations that come back every month are prepared, and wait for a confirmation.
- Investir: split new money between accounts, then inside each one, minus what is already placed this month.
- Retirer: simulate a withdrawal pro rata, with the yearly allowance.
- Analyse: five questions answered in one sentence each, comparison with an index included.
- Payments made against the legal ceiling of each account.
- Any plus-value, percentage or tax opens its calculation, line by line.
- Add a fund from its name or its code.

### Security

- The database, the sessions and the API listen on this machine only, and no page calls a third party (ADR 003).

## 1.1.0 (2026-12-28)

### Added

- Enter the value of unquoted funds by hand (ADR 007).
- See what each account leaves after tax, and the date when a withdrawal becomes cheaper.
- Declare what was paid into an account without entering every past operation.
- Glossary of the words used in the code and on screen.

### Fixed

- Importing the same CSV file twice no longer doubles the operations.
- An operation can no longer be attached to the envelope of another user.
- Pages no longer overflow on a phone.
- Vulnerable dependencies, two of them critical.

## 1.0.0 (2026-11-11)

The application before its redesign.
