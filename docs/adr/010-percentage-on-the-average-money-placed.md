# ADR 010 — The percentage is measured on the average money placed

**Status:** Accepted (2026-12-24). Supersedes the percentage of [ADR 005](005-period-variation-financial-scope.md) and [ADR 008](008-cash-and-every-account-in-the-total.md). The gain in euros is unchanged.
**Scope:** `averageCapital` and `summarise` (`libs/web/features/src/lib/home/wealth-groups.ts`), `WealthLineDto.capital` (`libs/shared/contracts`), `measuredLine` (`libs/api/application/src/lib/performance/performance.service.ts`).

---

## Context

The percentage divided the gain by the opening value plus every payment of the period, whatever its date. Money that arrived last week weighed as much as money placed since January. In a year where most of the payments came in December, the home page showed +2.4 % for investments that had really earned about 5 %.

ADR 005 had refused a denominator that takes the dates into account: when nearly all the money arrives at the end of a long period, the average is tiny and the ratio explodes (« +294 % »).

## Decision

- **Percentage = gain ÷ average money placed.** The API returns, for each line and each date, the money placed so far (`capital`: opening value + net contributions). The page adds the lines of a group together first, then averages. Percentages are never averaged.
- **Only the days with money placed count.** A line bought in October is measured since October, and a line sold in March until March.
- **No percentage when the average is under a tenth of the highest amount placed.** This is the « +294 % » case. The gain in euros is still shown, without a percentage.
- **Uninvested cash stays out**, as in ADR 008.

## Considered options

- **Keep every payment at full weight.** Rejected: each large payment pulls the percentage toward zero, just when the user looks at it.
- **Time-weighted return.** Rejected: it ignores the amounts, so it can be positive while the gain in euros is negative.
- **Annualised internal rate of return.** Rejected: hard to explain, and meaningless over a few days.

## Consequences

- Over one day the result is the same as before.
- Over several years the figure is the gain of the whole period, not a yearly rate.
- The percentages of the groups do not add up to the percentage of the total. The gains in euros do.
