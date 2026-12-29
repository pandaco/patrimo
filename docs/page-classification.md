# Pages and what each one answers

Every route-level page in `libs/web/features`. A page exists because it answers one question. Before adding one, check that no existing page can answer it. The reasons are in [ADR 009](adr/009-one-source-of-figures-fewer-pages.md).

## Menu

| Folder | Route | Question |
|---|---|---|
| `home` | `/dashboard` | How much do I have, where does it come from, and how much did I win or lose over a period, by type or by account? What do I have to do now, including the operations of the month to confirm? `?account=` and `?fund=` open a detail. |
| `transactions` | `/transactions` | What did I record? Search, correction, CSV file. |
| `invest` | `/invest` | What is left to pay in and buy this month, and does a monthly purchase go against my split? A few questions set the target split, between accounts then inside each one, and it is edited here only. |
| `withdrawal` | `/withdrawal` | What do I receive if I take money out of a PEA or a life insurance, and how is the tax worked out? `?account=` picks the account. |
| `analysis` | `/analysis` | Do I beat the market? Where are my funds invested? What would a crash cost? How much do I save? What do fees and tax cost me? Each is answered in one sentence, the detail unfolds |
| `goals` | `/goals` | When will I reach a goal, and what could my wealth become? |

## One click away

| Folder | Route | Reached from |
|---|---|---|
| `report` | `/report` | Analyse |
| `settings` | `/settings/general`, `/settings/funds`, `/settings/activity` | The user menu |
| `help` | `/help` | The user menu |
| `login`, `auth-callback` | `/login`, `/auth/callback` | Signing in |

## One entry window

`EntryDialogComponent` (`libs/web/ui`) is the only place where an operation is recorded or corrected: a purchase, a sale, interest or a dividend, a payment, a withdrawal or a transfer, and a value typed by hand. Pages open it already filled. Every write goes through `OperationWriterService`, which also moves the balances typed by hand. The one other window that writes operations is the confirmation of the regular ones (`features/regular`), through the same service.

## Where a figure comes from

A plus-value, a percentage or a tax underlined with dots opens its calculation, line by line (`features/shared/calculation`). The builders are pure functions: `home/gain-calculation.ts` and `tax/tax-calculation.ts`. They lay out figures already on screen and never compute another value. Amounts are rounded to the cent first, so the addition redone by hand is exact.

Texts on screen address nobody: no « tu », « vous » or « je », and no possessive that goes with them. An instruction is an infinitive (« Saisir le prix »), a button names the operation (« Achat », not « J’ai acheté »). `apps/web/src/app/neutral-wording.spec.ts` fails when one comes back.

A `<ui-info>` bubble explains a word, in one or two short sentences. It never holds a figure's calculation.

## Former addresses

They redirect; see `FORMER_PATHS` in `apps/web/src/app/app.routes.ts`.

| Before | Now |
|---|---|
| `/wealth`, `/portfolio`, `/tools`, `/tools/overview`, `/liabilities`, `/welcome` | `/dashboard` |
| `/wealth/:id`, `/portfolio?isin=` | `/dashboard`, with the account or the fund open |
| `/allocation`, `/tools/dca`, `/settings/allocation` | `/invest` |
| `/performance`, `/tools/analyses/*`, `/tools/compare`, `/tools/calendar` | `/analysis` |
| `/tools/projection`, `/settings/goals` | `/goals` |
| `/alerts`, `/tools/alerts` | `/settings/general`, where the reminders of « À faire » are turned on and off |
| `/tools/glossary`, `/tools/tips` | `/help` |
