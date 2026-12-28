# ADR 009 — One source of figures, fewer pages

**Status:** Accepted (2026-12-24).
**Scope:** `apps/web/src/app/app.routes.ts`, `libs/web/features`, `WealthOverviewService` (`libs/web/data-access`), `GET /api/performance/comparison`.

---

## Context

The app had 24 screens. Several answered the same question with their own calculation, so they disagreed: on the same day the total showed three different amounts depending on the page, and one account showed two. Goals and target allocation could each be edited in two places, and the accounts were listed in five.

The database showed what was really used: no DCA plan, no strategy version, no goal, one alert rule.

## Decision

- **Every amount on screen comes from `WealthOverviewService`**, the lines of `GET /api/performance/overview` (ADR 008). A page may filter, group or project these lines. It never recomputes a value or a gain.
- **One page per question:**

  | Page | Question |
  |---|---|
  | `/dashboard` | How much do I have, and how much did I win or lose? |
  | `/transactions` | What did I record? |
  | `/invest` | What should I buy this month? |
  | `/analysis` | Am I doing better than the market, where is my money, what would a crash cost? |
  | `/goals` | When will I reach my goals, and what could my wealth become? |

  `/withdrawal` joined them the same day: *what do I receive if I take money out?* No other page could answer it.

  `/report`, `/settings` and `/help` complete them, one click away from the menu. `/alerts` was one of them until 28 December 2026: what needs a gesture now shows on the home page, under « À faire ».
- **The index is compared in euros.** `GET /performance/comparison` puts the same payments, at the same dates, into the index. Two gains in euros can be read without knowing what an annualised or a time-weighted return is.
- **Former addresses redirect** to the page that took over their subject.

## Considered options

- **Keep the pages and fix their figures one by one.** Rejected: each keeps its own calculation, so the next change breaks the agreement again.
- **Hide the secondary pages behind a tools menu.** That was the previous state. The contradictions stayed one click away.

## Consequences

- Removed from the interface: DCA plans, strategy versions, the instrument comparator, the dividend calendar, the investing tips, the KPI tiles, the heatmaps and the first-run questionnaire. The scope of ADR 005 no longer shows anywhere.
- The API still exposes DCA plans, strategy versions, dividends, brokers and liabilities, and the tables are kept. No page uses them.
- A new figure starts as a field of the overview, or as a pure function over its lines.
