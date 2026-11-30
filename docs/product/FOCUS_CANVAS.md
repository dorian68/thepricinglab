# The Focus Canvas

The main view is built around the object the instrument studies. Analysis and evidence remain available through local navigation, with a contextual inspector for complete assumptions. React keeps the instrument state and mounted view content in place when the user switches views. The mobile inspector opens as a bottom sheet with focus containment and restores focus on close.

## The twelve instruments

| Instrument | Route | Main interaction |
|---|---|---|
| Black–Scholes | `/tools/bs-pricer` | Edit the contract in a sentence, choose a spot on the pricing curve and pin an independent comparison. |
| Payoff Studio | `/tools/payoff` | Select a strategy leg, edit it in context and inspect its contribution to the expiry payoff or P&L. |
| Binomial Tree | `/tools/binomial` | Step through the CRR lattice and inspect continuation and exercise values at a chosen node. |
| Monte Carlo | `/tools/mc` | Follow paths, the terminal distribution and convergence from the same seeded run, under an explicit Q or P measure. |
| Realized Volatility | `/tools/iv-calc` | Select observations on the OHLC and rolling-volatility views. The reference-data preview shows raw observations before execution. |
| Volatility Surface | `/tools/volsurface` | Select a maturity or submitted node, inspect the smile and distinguish interpolated values from source quotes. |
| Model Calibration | `/tools/calib` | Inspect market observations, then read the fit and residual for the same quote. |
| Bond Pricing | `/tools/bond` | Select a cash flow on the timeline and examine its discounted value and relationship to price. |
| Yield Curve | `/tools/curve` | Inspect a curve node and edit the source instrument quote where applicable. |
| Delta Hedging | `/tools/delta-hedging` | Follow a seeded path, pick an observation, place or remove a hedge and compare schedules on that path. |
| P&L Attribution | `/tools/pnl-attribution` | Select a waterfall contribution and compare exact repricing with the Greek approximation and residual. |
| Portfolio Greeks | `/tools/portfolio-greeks` | Select a position, edit the book in context and switch exposure measure or gross/net view. |

## Quantitative contracts

- The engines, workers, conventions and entitlement boundaries use the same code as commit `f0fb35a`. Existing detailed runs remain the source of diagnostics, evidence and downloadable results.
- The Black–Scholes Explore curve calls the canonical pricing library. The reference series and marker retain the pinned assumptions, and the marker retains the original spot even when the current spot changes. The worker continues to provide the detailed pricing, implied-volatility, scenario and sensitivity runs.
- Long-running analyses still require an explicit action. Editing an input invalidates the displayed analysis or marks it as a previous run and disables stale exports, according to the existing instrument contract.
- Access to model, scenarios, diagnostics, exports and available history is maintained. Chart and interaction components can be reused independently of the shared layout. The workspace builder is outside this delivery.

## Acceptance

- Ten before-and-after CLI suites, covering all twelve instruments, exit successfully with identical outputs at the baseline and with Focus Canvas. The at-the-money Black–Scholes call remains 10.4505754154 USD per option unit, and the implied-volatility round trip remains 20%.
- **Technical RL — PASS for the Focus Canvas scope.** Production preview browser suites cover the nine original labs. Targeted coverage for the three risk tools checks their signatures, valid and stale results, contextual editing and denied access. Standard typecheck, build, bundle budget, entitlement, catalogue and visual shell checks passed.
- **Business Client Mystère — PASS for the exercised journeys.** Twelve instruments were exercised in Chrome at 1440 × 900 and 390 × 844. Black–Scholes scored 95/100. Reviews of the other eleven verified the instrument-specific action and access to analysis and evidence.
- The separate app-project TypeScript check still reports pre-existing diagnostics in the local preview authentication provider and permission hook. Safari and end-to-end screen-reader behavior have not been tested.
