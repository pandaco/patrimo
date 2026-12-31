# ADR 007 — Manual valuations for unquoted funds

## Status

Accepted

## Context

Some holdings in a life insurance contract (FCPR, private equity, SCPI units) have no
market quote on Yahoo Finance. Without a price they could not be created, or were valued at zero.

## Decision

An instrument may carry manual net asset values, stored per ISIN and date in
`instrument_valuations`. When at least one exists, it replaces the Yahoo quote and history
for that instrument: the latest value applies until a newer one is entered.

When no price at all is known for a position, the performance series values it at its unit cost.

## Consequences

- The user types each new net asset value when the insurer publishes it.
- Performance between two publications is flat, then moves in one step.
- Valuations are shared like the instrument catalog (single-user application).
- The overview gives the dates of the prices it used when they are more than ten days from a bound of the period (`WealthLineDto.priceDates`), so that the screen never passes them off as prices of the day. A held fund without any price has no gain (`null`), not a gain of zero.
