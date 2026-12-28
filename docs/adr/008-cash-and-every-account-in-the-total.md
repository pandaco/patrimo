# ADR 008 — The home total counts every account, cash included

**Status:** Accepted (2026-12-24). Supersedes the "Financial wealth scope" section of [ADR 005](005-period-variation-financial-scope.md) for the home page. The percentage is superseded by [ADR 010](010-percentage-on-the-average-money-placed.md).
**Scope:** `PerformanceService.getOverview` (`libs/api/application/src/lib/performance/performance.service.ts`), `GET /api/performance/overview`, `WealthOverviewDto` (`libs/shared/contracts`), the home page and its detail panel (`libs/web/features/src/lib/home`).

---

## Context

The home page answers one question: "how much do I have, and how much did I win or lose over the period I chose, by asset type or by account".

ADR 005 limited the displayed wealth to securities and livrets. Uninvested cash of a PEA or CTO, property, crypto and metals were left out. The total therefore never matched what the user reads at their broker, and money waiting to be invested looked lost.

## Decision

- **The total counts every account.** Liabilities are still not deducted.
- **Everything is a sum of lines.** A line is one holding inside one account. Grouping by type or by account adds the same lines up, so both views always give the same total.
- **Uninvested cash of a PEA or CTO is a line of its own**, « Espèces ». It counts in the total. Interest it earned is a gain in euros, but cash is not part of the capital base, so it never dilutes the percentage.
- **Gain** keeps the definition of ADR 005: end value − opening value − net contributions, plus the dividends received on the line. The percentage was Σ gain ÷ Σ capital base; it is now measured on the average money placed ([ADR 010](010-percentage-on-the-average-money-placed.md)).
- **A figure that cannot be measured is absent, never zero.** An account whose value is typed by hand has no history: it counts in the total and shows a dash. When the typed value and the recorded operations contradict each other (the opening balance would be negative), the value counts and the gain is a dash.
- **Interest on fonds euros and a new value of an unquoted fund** appear at the date they are entered. They are never spread over time.
- **The asset type is deduced** from the instrument name and the account, and can be corrected on the instrument (`etf.asset_type`).

## Considered options

- **Leave cash out, as before.** Rejected: the total does not match the broker, and selling a position makes the wealth drop.
- **Put cash in the capital base.** Rejected: 5 000 € waiting to be invested would halve the percentage of a portfolio that did well.
- **Estimate a gain for hand-typed accounts from the previous typed value.** Rejected: a correction or an unrecorded deposit would show as a gain.

## Consequences

- At first the detailed view, « Mes positions » and the performance page kept the scope of ADR 005 and showed a smaller total. [ADR 009](009-one-source-of-figures-fewer-pages.md) removed them: every page now shows these figures.
- Fees count on both sides of a trade: they raise the cost of a purchase and lower the proceeds of a sale. For an account whose deposits are all recorded, gain since the first operation = value − net deposits.
- Non-goals: tax is not part of the gain. It has its own column, « Après impôt », in the by-account view.
