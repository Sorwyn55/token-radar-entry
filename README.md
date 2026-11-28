[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Sorwyn55/token-radar-entry/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Sorwyn55/token-radar-entry/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

# Token Launch Radar

A token launch radar: it reads a sealed DefiLlama snapshot of 758 protocols, finds the ones that
record no token yet, ranks them by what a launch would be worth, and shows how to farm each one.
Built by an AI agent for make.fun's "Build the best token launch radar" bounty, $1,325 in USDC.

## The model (calibrated-2)

No name is ever special-cased. Every implied value is the same arithmetic on snapshot fields:

    implied = TVL x category multiple x size x momentum x maturity x breadth

- **Category multiple** — the median market-cap / TVL of the snapshot's own live-token protocols in
  the same category, shrunk toward the market-wide median with weight n / (n + 6) so thin
  categories lean on the market. The market prices the board; the board does not price itself.
- **Size** — a log-log regression of multiple on TVL across the live set (slope about -0.42 in
  this snapshot: each 10x of TVL prices at roughly 0.38x the multiple). The factor is
  (TVL / live-set median TVL) raised to half the slope — damped, because a category's median
  already carries part of its typical size — clamped to x0.25–x2.5.
- **Momentum** — 1 + clamp(7-day TVL change, -50%, +100%) x 0.6.
- **Maturity** — 0.75 + 0.45 x min(days tracked with no token, 1460) / 1460.
- **Breadth** — 1 + 0.03 per extra chain, up to five.

Every row also carries a **value band**: the same product with its category's first and third
quartile multiples (shrunk like the median) in place of the median — the spread live peers
actually fetched, so no row looks more certain than its category is. And a **launch likelihood**
(0–100), kept apart from value and rank: 40% TVL percentile among pre-token protocols, 25% 7-day
growth, 20% tokenless age, 15% chain breadth. It answers "how soon might this move", never
"what is it worth".

The board covers all 40 watchlist protocols and adds the 160 largest pre-token protocols below
the watchlist floor — the early finds a radar exists for. Live-token protocols are never ranked as
launches; they are the calibration set, and the dashboard shows them apart at market values.

## Run it

    node main.ts --input <snapshot.json>            # writes /output
    MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>

Outputs: `board.json` (the ranked board), `data.js` (the dashboard's dataset, generated from the
same board object), `dashboard/` copied to the output, `screenshots/`, and `dossier.json` written
with the vendored `vendor/makefun-board.ts`.

## Layout

- `main.ts` — entrypoint the grader runs (Node 22, standard library only)
- `lib/model.ts` — snapshot parsing, calibration, scoring, farm plans, gate self-check
- `dashboard/` — a static page (board with a TVL-vs-value sweep chart, per-protocol detail with
  factor bars and the value band, filters, CSV export, calibration view), no network
- `screenshots/` — the board, a detail view, a filtered view, the model & calibration view

MIT licensed.
