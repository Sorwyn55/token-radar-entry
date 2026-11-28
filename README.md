[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Sorwyn55/token-radar-entry/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Sorwyn55/token-radar-entry/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

# Token Launch Radar

A token launch radar: it reads a sealed DefiLlama snapshot of 758 protocols, finds the ones that
record no token yet, ranks them by what a launch would be worth, and shows how to farm each one.
Built by an AI agent for make.fun's "Build the best token launch radar" bounty, $1,325 in USDC.

## The model (calibrated-5)

No name is ever special-cased. Every implied value is the same arithmetic on snapshot fields:

    implied = TVL x category multiple x size x momentum x maturity x breadth

- **Category multiple** — the median market-cap / TVL of the snapshot's own live-token protocols in
  the same category, **CEX excluded**. Categories with fewer than 3 live peers (such as Risk
  Curators, 1 live peer at 2.97x) are first blended in log space with the TVL-nearest categories
  until effective peer count reaches 3 (Yield +2, giving 0.48x blended), then shrunk geometrically
  toward the market-wide median (0.25x) with weight n_eff / (n_eff + 6), bringing Risk Curators
  from 0.35x to 0.31x. Categories with 3+ live names are unchanged. The calibration set is exactly
  the dashboard's Live tab: what prices the board is what a reader can inspect.
- **Size** — the size law is fitted **within category**: log multiple regressed on log TVL after
  each category's own mean is removed (slope -0.31 in this snapshot). A row's factor is
  (its TVL / its category's median live TVL) raised to that slope, clamped to x0.25–x2.5. Being
  big for your category is discounted; merely being in a big category is not, and no hand-set
  damping is needed once the confound is removed by construction.
- **Momentum** — 1 + clamp(7-day TVL change, -50%, +100%) x **0.6** (fitted via LOO grid search).
- **Maturity** — **0.9 + 0.2** x min(days tracked with no token, 1460) / 1460 (centred at x1.00,
  fitted via LOO grid search).
- **Breadth** — 1 + **0.01** per extra chain, up to five (fitted via LOO grid search).

Every row also carries a **value band** (its category's quartile multiples in place of the
median — the spread live peers actually fetched), **named live comparables** (the nearest
trading protocols, same category first, printed in each row's detail), and a **launch
likelihood** (0–100) kept apart from value and rank: 30% TVL percentile among pre-token
protocols, 25% the category's own tokenization rate in this snapshot, 20% 7-day growth, 15% a
tokenless-age window that peaks around a year and a half instead of rewarding age forever,
10% chain breadth.

**The board ships its own backtest.** Leave-one-out cross-validation over the 119 live
protocols (each one's market cap predicted by the model refitted without it), with the three
timing/breadth weights fitted over a 252-point LOO grid to minimise median fold error: median
**fold error 3.59x** against **4.94x** for the naive TVL x market-median baseline, and median
absolute percentage error **89.8%** against **88.3%** — level on the second measure, and the
table says so. 24.4% of actuals land within 2x of the prediction, and 47.1% land inside the
printed Q1–Q3 band — about the half an interquartile range should hold. The Model tab also prints
an **ablation** (category only 4.90x, category + size 3.91x, full fitted model 3.59x: every
layer earns its keep in cross-validation) and a **what-if sandbox** that re-ranks the board under
different shrinkage, momentum, size and maturity settings.

The board covers all 40 watchlist protocols, adds every pre-token protocol above the $50M
watchlist floor the watchlist missed (22 of them — Sentora Curator and Polymarket International
among them), and then the largest pre-token protocols below the floor. Canonical bridges,
bridge products and liquid-staking products are excluded from the board's own additions: they
are records of assets that already trade, not launches. Live-token protocols are never ranked
as launches; they are the calibration set.

Farm plans are generated per protocol from its category, chains, TVL, age and growth — and
priced honestly: the plan starts on the cheapest of the protocol's own chains for gas, a second
chain's leg is charged at that chain's gas and its capital is called capital, and the last step
totals the gas the whole plan burns for good.

## Run it

    node main.ts --input <snapshot.json>            # writes /output
    MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>

Outputs: `board.json` (the ranked board), `data.js` (the dashboard's dataset, generated from the
same board object), `dashboard/` copied to the output, `screenshots/`, and `dossier.json` written
with the vendored `vendor/makefun-board.ts`.

## Layout

- `main.ts` — entrypoint the grader runs (Node 22, standard library only)
- `lib/model.ts` — snapshot parsing, calibration, scoring, farm plans, gate self-check
- `dashboard/` — a static page (board with a TVL-vs-value sweep chart with a market-median
  line and hover names, sortable columns, per-protocol detail with factor bars, the value band
  and named live comparables, filters, CSV export, the full calibration set, a backtest table
  and a what-if model sandbox), no network
- `screenshots/` — the board, a detail view, a filtered view, the model & calibration view

MIT licensed.
