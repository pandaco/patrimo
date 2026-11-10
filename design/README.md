# Patrimo — Design Prototype

Clickable HTML/JSX prototype handed off from Claude Design (claude.ai/design). It records the original visual direction and early flows; the shipped Angular app is now the source of truth for current routes and behavior.

> ⚠️ **This is a design prototype, not production code.**
> React + Babel are used in the browser only as a render engine to make the screens clickable. The real implementation target is **Angular 21.2** (standalone, signals, SCSS) — already shipped in `apps/web`. See the root [`README.md`](../README.md) for the live stack.
>
> 📱 **Responsive scope.** The prototype is **fixed to 1440 px wide** (`<meta name="viewport" content="width=1440">`) on purpose. The Angular implementation supports layouts down to **360 px**, with breakpoints at 600 / 900 / 1200 px and a mobile bottom navigation below 600 px.
>
> 🏷️ **Brand name.** `shell.jsx` still shows `Patrimo<em>nia</em>` (old name). The project was renamed **Patrimo**. The Angular shell uses `Patrimo`.
>
> ⚙️ **Angular Material note.** The prototype uses fully custom CSS (no Material). In the Angular implementation, Material is used for **behavior and a11y only** (dialogs, tables, form fields, overlays, CDK). Visual identity comes from `app.css` CSS custom properties — Material's theme system does not drive colors, fonts, or spacing.

## Files

| File | Role |
|---|---|
| `Patrimo.html` | Entry point (loads React via UMD + Babel standalone, then all `.jsx` modules) |
| `app.css` | Full theme — design tokens (CSS custom properties), layout, component styles, a11y |
| `data.jsx` | Mock data: envelopes, ETFs, transactions, alerts, glossary, perf series, formatters |
| `shell.jsx` | Sidebar, Topbar, shared atoms (`EnvGlyph`, `Delta`, `Sparkline`, `Bar`, `Donut`, icons) |
| `shortcuts.jsx` | Keyboard shortcuts engine + cheatsheet dialog + `Kbd` |
| `screens-overview.jsx` | `ScreenDashboard`, `ScreenWealth`, `PerfChart` |
| `screens-portfolio.jsx` | `ScreenPortfolio`, `ScreenAllocation`, `ScreenPerf` |
| `screens-transactions.jsx` | `ScreenTransactions` |
| `screens-tools.jsx` | `ScreenDCA`, `ScreenCalendar`, `ScreenCompare`, `ScreenAlerts`, `ScreenGlossary` |
| `modal.jsx` | `TxModal` — new-transaction dialog with type segmented control + pre-validation recap |
| `app.jsx` | Composition root: routing, modals, document title, skip link |

## How to view locally

You only need a static file server (Babel runs in the browser via CDN).

### Option 1 — Python (zero dep)

```bash
cd design
python3 -m http.server 8080
open http://localhost:8080/Patrimo.html
```

### Option 2 — VS Code Live Server

Right-click `Patrimo.html` → *Open with Live Server*.

> Don't open the file via `file://` — Babel standalone requires HTTP for `<script type="text/babel" src="…">` to work.

## What you'll see

11 clickable screens in this prototype (the Angular app also includes goals, onboarding, settings and other routes) — sidebar groups *Aperçu / Investir / Outils* — plus a new-transaction modal and a keyboard cheatsheet (`?`):

| Group | Screens |
|---|---|
| **Aperçu** | Tableau de bord, Patrimoine |
| **Investir** | Portefeuille, Transactions, Allocation, Performance |
| **Outils** | DCA helper, Calendrier, Comparateur ETF, Alertes, Glossaire |

Keyboard:

| Shortcut | Action |
|---|---|
| `⌘K` / `Ctrl K` | Focus the global search |
| `N` | Open the *new transaction* modal |
| `G` then `D · W · P · T · L · F · C · M · A · R` | Jump to a screen |
| `?` | Open the shortcuts cheatsheet |
| `Esc` | Close any dialog |

## Design direction

**Modern editorial finance** — direction v2.

- **Type** — [Geist](https://vercel.com/font) sans-serif (300–800 + italic) for everything; **Geist Mono** for tabular numbers. No serif anymore.
- **Surface** — warm-stone neutrals (`#F4F3EF`, `#ECEAE2`), white surface cards, dark ink (`#09090A`).
- **Accent** — vivid financial green `#0F8B3F` (darkened to pass WCAG AA white-on-green); yellow `#FDE047` for highlights in copy; envelope glyphs colored per family (PEA green, CTO orange, AV violet, livret yellow, real-estate red, etc.).
- **Hierarchy** — driven by weight (700 hero) and size (48 px page title, 58 px hero number), not by serif/sans contrast.
- **Accessibility** — WCAG 2.2 AA contrast across the palette, `:focus-visible` rings, skip link, `prefers-reduced-motion` and `prefers-contrast: more` honored, full keyboard nav, ARIA landmarks and `aria-current="page"`.

The original palette is defined as CSS custom properties at the top of `app.css`; the current Angular tokens live in `apps/web/src/styles/_tokens.scss`.

## Mock data

Persona used throughout the prototype:

| | |
|---|---|
| Name | Antoine Huet |
| Age | 32 |
| Risk profile | Équilibré dynamique |
| Horizon | 25 years |
| Monthly target | 800 € |
| Wrappers | PEA, PEA-PME, CTO, AV, PER, PEE, Livret A, LDDS, Crypto wallet, SCPI, physical gold (11 in total) |
| ETFs | ESE, CW8, PCEU, PAEEM, RS2K, EWLD, IWDA, OBLI |
| Total value | ~95 962 € |

Mock data is centralised in `data.jsx` and exposed on `window` for cross-module access.

## Additional Angular routes

The prototype covers only its 11 listed screens. Additional production routes are designed directly in Angular, including Goals, Welcome onboarding, Settings, Analyses, Report, Tips and envelope detail.

- **`LoginComponent`** — single-CTA "Continue with Google" centered card.
- **`AuthCallbackComponent`** — invisible safety-net route, only reached on edge cases.

In this prototype, the user avatar is in the sidebar footer. In the Angular app, the user menu is also in the sidebar; the topbar is reserved for search, notifications and quick actions.
