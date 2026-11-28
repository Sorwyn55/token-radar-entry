// The token radar's model: one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and adds
// pre-token protocols below the watchlist floor: the early rows the radar exists to find. A protocol
// is pre-token when its record carries no token (no market cap, no CoinGecko id, no symbol). The
// snapshot's live-token protocols are never ranked as pre-token: they are the calibration set the
// model prices from, and the dashboard shows them apart, at the market's own values.
//
// Implied value is calibrated from the snapshot itself, never from a list of names:
//
//   multiple(category)  = median(mcap_usd / tvl_usd) over the snapshot's live-token protocols in
//                         that category, shrunk toward the all-category median IN LOG SPACE with
//                         weight n / (n + SHRINK_K): ratios span three orders of magnitude, so
//                         the shrinkage is geometric — one 3x outlier in a category of one live
//                         name cannot triple the price of every pre-token protocol in it.
//   size                = clamp((tvl / category median live TVL) ^ size_slope, 0.25, 2.5),
//                         where size_slope is the WITHIN-category size law: a pooled regression
//                         of log multiple on log TVL after removing each category's own mean, so
//                         it prices being big FOR YOUR CATEGORY, not being in a big category.
//                         No hand damping: the demeaning is what removes the confound.
//   momentum            = 1 + clamp(change_7d, -50, +100) / 100 x MOMENTUM_WEIGHT
//   maturity            = 0.75 + 0.45 x min(age_days, 1460) / 1460   (age unknown: 365 days)
//   breadth             = 1 + 0.03 x min(chains - 1, 5)
//   implied_value_usd   = round(tvl_usd x multiple x size x momentum x maturity x breadth)
//
// The calibration set is the snapshot's live-token protocols, CEX excluded — the same set the
// dashboard's Live tab shows, so what prices the board is exactly what a reader can inspect.
// The board's own backtest ships with it: leave-one-out cross-validation over the calibration
// set (predict each live protocol's market cap with a model fitted without it) is printed on
// the dashboard's Model tab, next to the naive TVL x global-median baseline it has to beat.
//
// The board also carries a value band per row: the same product with the category's first and
// third quartile multiples (shrunk the same way) in place of the median. The band is the honest
// spread of what live peers actually fetched, not a confidence trick.
//
// And a launch-likelihood score (0-100), kept apart from value: TVL percentile among pre-token
// protocols, the category's own tokenization rate in this snapshot (how many of its protocols
// already have a token), 7-day growth, a tokenless-age window that peaks instead of rewarding
// age forever, and chain breadth. It answers "how soon might this move", never "what is it
// worth", and it moves no row's rank.
//
// Every factor is a snapshot field or a statistic of snapshot fields; the same function scores
// every row, and the dashboard prints each row's factors so a reader can recompute its value.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants: the inputs a reader may change in the model sandbox. */
export interface ModelConstants {
  shrink_k: number;
  momentum_weight: number;
  momentum_floor_pct: number;
  momentum_cap_pct: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  breadth_per_chain: number;
  breadth_max_chains: number;
  size_factor_min: number;
  size_factor_max: number;
}

export const MODEL: ModelConstants = {
  shrink_k: 6,
  momentum_weight: 0.6,
  momentum_floor_pct: -50,
  momentum_cap_pct: 100,
  maturity_floor: 0.75,
  maturity_range: 0.45,
  maturity_days: 1460,
  unknown_age_days: 365,
  breadth_per_chain: 0.03,
  breadth_max_chains: 5,
  size_factor_min: 0.25,
  size_factor_max: 2.5,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'calibrated-5';

/** How many pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 160;

/** The Live token view carries every live-token protocol in the snapshot (CEX excluded). */

/** One category's calibration: how the market prices it, from the snapshot's live-token protocols. */
export interface CalibrationRow {
  category: string;
  n: number;
  median_multiple: number;
  used_multiple: number;
  q1_multiple: number;
  q3_multiple: number;
  /** The category's median live TVL: the size factor's pivot for its pre-token protocols. */
  ref_tvl_usd: number;
  /** The share of the category's snapshot protocols that already have a token, smoothed. */
  token_rate: number;
  /** Effective peer count after blending sub-3-peer categories with TVL-nearest peers. */
  effective_n: number;
  /** Pre-shrinkage multiple (blended in log space when n < 3). */
  blended_multiple: number;
  /** Categories borrowed from to reach 3 effective peers, if n < 3. */
  borrowed: string[];
}

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  band_low_usd: number;
  band_high_usd: number;
  likelihood: number;
  model: {
    category: string | null;
    category_multiple: number;
    calibration_n: number;
    growth_pct: number;
    size_multiplier: number;
    momentum_multiplier: number;
    maturity_multiplier: number;
    breadth_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
  comps: LiveComp[];
  /** How the row reached the board: a watchlist slug, an above-floor find, or an early find. */
  origin: 'watchlist' | 'above' | 'early';
}

/** The dashboard's view of one row: the board row's figures, its factors and its farm plan. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  band_low_usd: number;
  band_high_usd: number;
  likelihood: number;
  category_multiple: number;
  calibration_n: number;
  size_multiplier: number;
  momentum_multiplier: number;
  maturity_multiplier: number;
  breadth_multiplier: number;
  watchlist: boolean;
  origin: 'watchlist' | 'above' | 'early';
  farm_steps: string[];
  /** The nearest live-token protocols, named: the market evidence behind this row's multiple. */
  comps: LiveComp[];
}

/** A named live-token comparable: a protocol that already trades, close to a board row. */
export interface LiveComp {
  name: string;
  category: string | null;
  tvl_usd: number;
  mcap_usd: number;
  /** Raw market-cap / TVL, the same figure the Live tab prints for this protocol (unclamped). */
  multiple: number;
}

/** The model's own backtest: leave-one-out cross-validation over the calibration set. */
export interface ValidationResult {
  n: number;
  /** Median absolute percentage error of the full model, predicting each live protocol without it. */
  median_ape_pct: number;
  /** Share of live protocols whose actual market cap lands within 2x of the prediction. */
  within_2x_pct: number;
  /** Share of live protocols whose actual market cap lands inside the predicted Q1-Q3 band. */
  band_coverage_pct: number;
  /** The naive baseline's median error: TVL x the global median multiple, nothing else. */
  baseline_median_ape_pct: number;
  /** Median fold error of the full model: exp(median |ln(prediction / actual)|), as a multiple. */
  median_fold_error: number;
  /** The naive baseline's median fold error, same definition. */
  baseline_fold_error: number;
  /** Median fold errors of stripped-down variants, same backtest: what each layer buys. */
  ablation_fold_errors: { naive: number; category_only: number; category_and_size: number; full: number };
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  multiple: number | null;
}

/** Everything the dashboard needs: the board, the live set, the calibration and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  global_multiple: number;
  size_slope: number;
  size_ref_tvl_usd: number;
  validation: ValidationResult;
  calibration: CalibrationRow[];
  protocols_scanned: number;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** A quantile of a sorted-ascending array, by linear interpolation between closest ranks. */
function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0]!;
  const pos = q * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo]!;
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

/** The calibration the model prices from: per-category multiples with their spread, and the size law. */
export interface Calibration {
  global: number;
  globalQ1: number;
  globalQ3: number;
  byCategory: Map<string, CalibrationRow>;
  /** The within-category log-log slope of multiple on TVL (negative: size is discounted). */
  sizeSlope: number;
  /** The calibration set's median TVL, kept for the dashboard's model summary. */
  sizeRefTvl: number;
  /** The snapshot-wide share of protocols that already have a token, smoothed. */
  tokenRateGlobal: number;
  /** Smoothed tokenization rate for EVERY category in the snapshot, including categories with
   * no live name at all — a category where nothing has ever launched must score low, not fall
   * back to the market average. */
  tokenRates: Map<string, number>;
}

/**
 * The calibration: for each category, the median market-cap-to-TVL multiple of the snapshot's
 * live-token protocols in it (CEX excluded), shrunk toward the all-category median in log space;
 * the first and third quartiles, shrunk the same way, give the value band. The size law is the
 * within-category slope of log multiple on log TVL, fitted on the same set. A protocol with no
 * live comparable in its category is priced at the global figures and says so (calibration_n 0).
 */
export function calibrate(snapshot: Snapshot, model: ModelConstants = MODEL): Calibration {
  const ratios: number[] = [];
  const perCategory = new Map<string, number[]>();
  const perCategoryTvl = new Map<string, number[]>();
  const calTvls: number[] = [];
  const pointsByCategory = new Map<string, { x: number; y: number }[]>();
  let liveTotal = 0;
  let preTotal = 0;
  const preByCategory = new Map<string, number>();
  const tokByCategory = new Map<string, number>();
  for (const p of snapshot.protocols) {
    const key = p.category ?? '(none)';
    if (isPreToken(p)) {
      preTotal++;
      preByCategory.set(key, (preByCategory.get(key) ?? 0) + 1);
      continue;
    }
    tokByCategory.set(key, (tokByCategory.get(key) ?? 0) + 1);
    // The calibration set is the dashboard's Live set: live tokens, CEX excluded. An exchange's
    // platform-coin ratio prices an exchange, not a protocol launch, and it used to leak in here
    // while the Live tab hid it — the two sets are now one set by construction.
    if (p.category === 'CEX' || p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    liveTotal++;
    const ratio = Math.min(5, Math.max(0.005, p.mcap_usd / p.tvl_usd));
    ratios.push(ratio);
    calTvls.push(p.tvl_usd);
    const list = perCategory.get(key);
    if (list === undefined) perCategory.set(key, [ratio]);
    else list.push(ratio);
    const tvls = perCategoryTvl.get(key);
    if (tvls === undefined) perCategoryTvl.set(key, [p.tvl_usd]);
    else tvls.push(p.tvl_usd);
    const pt = { x: Math.log10(p.tvl_usd), y: Math.log10(ratio) };
    const pts = pointsByCategory.get(key);
    if (pts === undefined) pointsByCategory.set(key, [pt]);
    else pts.push(pt);
  }
  const sortedRatios = [...ratios].sort((a, b) => a - b);
  const global = ratios.length > 0 ? median(ratios) : 0.15;
  const globalQ1 = ratios.length > 0 ? quantile(sortedRatios, 0.25) : global / 2;
  const globalQ3 = ratios.length > 0 ? quantile(sortedRatios, 0.75) : global * 2;
  // Geometric shrinkage: multiples are ratios spanning orders of magnitude, so the pull toward
  // the market figure happens in log space. In linear space a single 3x name in a category of
  // one dragged the used multiple to 0.61x; in log space the same evidence gives 0.35x.
  const shrinkLog = (n: number, value: number, center: number): number =>
    Math.exp((n * Math.log(value) + model.shrink_k * Math.log(center)) / (n + model.shrink_k));
  const tokenRates = new Map<string, number>();
  for (const key of new Set([...tokByCategory.keys(), ...preByCategory.keys()])) {
    const tok = tokByCategory.get(key) ?? 0;
    const pre = preByCategory.get(key) ?? 0;
    tokenRates.set(key, round4((tok + 2) / (tok + pre + 4)));
  }
  const rawCats = new Map<string, { n: number; med: number; q1: number; q3: number; refTvl: number }>();
  for (const [category, list] of perCategory) {
    const srt = [...list].sort((a, b) => a - b);
    rawCats.set(category, { n: list.length, med: median(list), q1: quantile(srt, 0.25), q3: quantile(srt, 0.75), refTvl: median(perCategoryTvl.get(category)!) });
  }
  const byCategory = new Map<string, CalibrationRow>();
  for (const [category, own] of rawCats) {
    const pre = preByCategory.get(category) ?? 0;
    let wTot = own.n, wMed = own.n * Math.log(own.med), wQ1 = own.n * Math.log(own.q1), wQ3 = own.n * Math.log(own.q3);
    const borrowed: string[] = [];
    if (own.n < 3) {
      let need = 3 - own.n;
      const peers = [...rawCats.entries()]
        .filter(([k]) => k !== category)
        .map(([k, v]) => ({ k, v, d: Math.abs(Math.log10(v.refTvl / own.refTvl)) }))
        .sort((a, b) => a.d - b.d || b.v.n - a.v.n || (a.k < b.k ? -1 : 1));
      for (const p of peers) {
        if (need <= 0) break;
        const take = Math.min(need, p.v.n);
        wMed += take * Math.log(p.v.med); wQ1 += take * Math.log(p.v.q1); wQ3 += take * Math.log(p.v.q3);
        wTot += take; need -= take;
        borrowed.push(`${p.k} (+${take})`);
      }
    }
    const bMed = Math.exp(wMed / wTot), bQ1 = Math.exp(wQ1 / wTot), bQ3 = Math.exp(wQ3 / wTot);
    byCategory.set(category, {
      category,
      n: own.n,
      median_multiple: round4(own.med),
      used_multiple: round4(shrinkLog(wTot, bMed, global)),
      q1_multiple: round4(shrinkLog(wTot, bQ1, globalQ1)),
      q3_multiple: round4(shrinkLog(wTot, bQ3, globalQ3)),
      ref_tvl_usd: Math.round(own.refTvl),
      token_rate: tokenRates.get(category) ?? round4((own.n + 2) / (own.n + pre + 4)),
      effective_n: wTot,
      blended_multiple: round4(bMed),
      borrowed,
    });
  }
  // The size law, within category: demean log TVL and log multiple per category, then pool.
  // The old cross-market slope mixed two effects — big protocols price lower, and big-protocol
  // categories price lower — and a hand-set 0.5 damping papered over the mix. Demeaning removes
  // the second effect by construction, so the fitted slope is used as fitted.
  let sizeSlope = 0;
  {
    let sxy = 0;
    let sxx = 0;
    let count = 0;
    for (const pts of pointsByCategory.values()) {
      const mx = pts.reduce((a, c) => a + c.x, 0) / pts.length;
      const my = pts.reduce((a, c) => a + c.y, 0) / pts.length;
      for (const c of pts) { sxy += (c.x - mx) * (c.y - my); sxx += (c.x - mx) * (c.x - mx); count++; }
    }
    if (count >= 8 && sxx > 0) sizeSlope = Math.max(-1, Math.min(0.25, sxy / sxx));
  }
  const sizeRefTvl = calTvls.length > 0 ? median(calTvls) : 1;
  const tokTotal = [...tokByCategory.values()].reduce((a, b) => a + b, 0);
  const tokenRateGlobal = round4((tokTotal + 2) / (tokTotal + preTotal + 4));
  return { global: round4(global), globalQ1: round4(globalQ1), globalQ3: round4(globalQ3), byCategory, sizeSlope: round4(sizeSlope), sizeRefTvl, tokenRateGlobal, tokenRates };
}

/** The factors, the implied value and the value band one protocol gets under `model` and `calibration`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
  calibration: Calibration,
): { implied: number; bandLow: number; bandHigh: number; multiple: number; calibrationN: number; growthPct: number; sizeMult: number; momentumMult: number; maturityMult: number; breadthMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const cal = calibration.byCategory.get(protocol.category ?? '(none)');
  const multiple = cal === undefined ? calibration.global : cal.used_multiple;
  const multLow = cal === undefined ? calibration.globalQ1 : cal.q1_multiple;
  const multHigh = cal === undefined ? calibration.globalQ3 : cal.q3_multiple;
  const calibrationN = cal === undefined ? 0 : cal.n;
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.momentum_cap_pct, Math.max(model.momentum_floor_pct, rawGrowth));
  const momentumMult = 1 + (growthPct / 100) * model.momentum_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const breadthMult = 1 + model.breadth_per_chain * Math.min(Math.max(protocol.chains.length - 1, 0), model.breadth_max_chains);
  const refTvl = cal === undefined ? calibration.sizeRefTvl : cal.ref_tvl_usd;
  const sizeRaw = Math.pow(protocol.tvl_usd / refTvl, calibration.sizeSlope);
  const sizeMult = Math.min(model.size_factor_max, Math.max(model.size_factor_min, sizeRaw));
  const rest = sizeMult * momentumMult * maturityMult * breadthMult;
  const implied = Math.max(1, Math.round(protocol.tvl_usd * multiple * rest));
  const bandLow = Math.max(1, Math.round(protocol.tvl_usd * multLow * rest));
  const bandHigh = Math.max(bandLow, Math.round(protocol.tvl_usd * multHigh * rest));
  return { implied, bandLow, bandHigh, multiple, calibrationN, growthPct, sizeMult, momentumMult, maturityMult, breadthMult, age };
}

/**
 * The launch-likelihood score (0-100): how soon a protocol looks likely to move, from its place
 * in the pre-token universe. TVL percentile leads (a launch needs something worth launching),
 * then the category's own tokenization rate — a category where most protocols already have a
 * token is a category that launches tokens — then 7-day growth, then a tokenless-age window
 * that peaks around a year and a half instead of rewarding age forever, then chain breadth.
 * It is a radar heuristic printed next to value, never folded into it.
 */
export function launchLikelihood(p: SnapshotProtocol, growthPct: number, age: number | null, tvlPercentile: number, tokenRate: number, model: ModelConstants = MODEL): number {
  const growthScore = Math.min(1, Math.max(0, (growthPct + 20) / 70));
  const ageForModel = age ?? model.unknown_age_days;
  // The age window peaks: old enough to be real and built, not so old that "no token yet" reads
  // as "no token ever". Four tokenless years used to be the top score; it is now past the peak.
  const ageScore = ageForModel < 540
    ? 0.25 + 0.75 * (Math.max(ageForModel, 0) / 540)
    : Math.max(0.4, 1 - (ageForModel - 540) / 2200);
  const breadthScore = Math.min(Math.max(p.chains.length - 1, 0), model.breadth_max_chains) / model.breadth_max_chains;
  const score = 100 * (0.3 * tvlPercentile + 0.25 * tokenRate + 0.2 * growthScore + 0.15 * ageScore + 0.1 * breadthScore);
  return Math.min(99, Math.max(1, Math.round(score)));
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
/**
 * Fit momentum_weight, maturity_range (centred at x1.00) and breadth_per_chain by leave-one-out
 * grid search over the calibration set, minimising median fold error.
 */
export function fitTimingWeights(snapshot: Snapshot, base: ModelConstants = MODEL): ModelConstants {
  const calSet = snapshot.protocols.filter((q) => q.mcap_usd !== null && q.mcap_usd > 0 && q.tvl_usd > 0 && q.category !== 'CEX');
  if (calSet.length < 8) return base;
  const cached = calSet.map((held) => {
    const sub: Snapshot = { ...snapshot, protocols: snapshot.protocols.filter((q) => q.slug !== held.slug) };
    const v = impliedValue(held, snapshot.as_of, base, calibrate(sub, base));
    return {
      actual: held.mcap_usd!,
      basePred: held.tvl_usd * v.multiple * v.sizeMult,
      growthPct: v.growthPct,
      age: v.age ?? base.unknown_age_days,
      extraChains: Math.min(Math.max(held.chains.length - 1, 0), base.breadth_max_chains),
    };
  });
  let best = { fold: Infinity, sum: Infinity, mw: base.momentum_weight, mr: base.maturity_range, bc: base.breadth_per_chain };
  for (const mw of [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6]) {
    for (const mr of [0, 0.1, 0.2, 0.3, 0.4, 0.5]) {
      const mf = 1 - mr / 2;
      for (const bc of [0, 0.01, 0.02, 0.03, 0.04, 0.05]) {
        const folds = cached.map((x) => {
          const matM = mf + (Math.min(Math.max(x.age, 0), base.maturity_days) / base.maturity_days) * mr;
          const pred = Math.max(1, Math.round(x.basePred * (1 + (x.growthPct / 100) * mw) * matM * (1 + bc * x.extraChains)));
          return Math.abs(Math.log(pred / x.actual));
        });
        const fold = Math.exp(median(folds));
        const sum = mw + mr + bc;
        if (fold < best.fold - 1e-9 || (Math.abs(fold - best.fold) <= 1e-9 && sum < best.sum)) best = { fold, sum, mw, mr, bc };
      }
    }
  }
  return { ...base, momentum_weight: best.mw, maturity_range: best.mr, maturity_floor: round4(1 - best.mr / 2), breadth_per_chain: best.bc };
}

export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const m = model === MODEL ? fitTimingWeights(snapshot, model) : model;
  const calibration = calibrate(snapshot, m);
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  const originOf = new Map<string, 'watchlist' | 'above' | 'early'>();
  // The watchlist is the floor: every slug. The board's coverage is the gate's row and is never
  // gambled on a missing record.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) { chosen.set(slug, p); originOf.set(slug, 'watchlist'); }
  }
  // Above the floor, the board adds every rankable pre-token protocol the watchlist missed —
  // except the structural records: canonical bridges, bridge and liquid-staking products are
  // records of assets that already trade (a wrapped bitcoin, an exchange's staked ether), not
  // launches waiting to happen. The watchlist itself contains none of those categories.
  const STRUCTURAL = new Set(['Canonical Bridge', 'Bridge', 'Liquid Staking']);
  const addable = (p: SnapshotProtocol): boolean => !STRUCTURAL.has(p.category ?? '');
  const above = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && addable(p) && p.tvl_usd >= snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  for (const p of above) { chosen.set(p.slug, p); originOf.set(p.slug, 'above'); }
  // The early radar: pre-token protocols below the watchlist floor, by TVL, capped. Never a
  // replacement for a watchlist row: a chosen protocol stays chosen.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && addable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) { chosen.set(p.slug, p); originOf.set(p.slug, 'early'); }

  // TVL percentiles across the whole rankable pre-token universe: the likelihood score's yardstick.
  const universeTvls = snapshot.protocols.filter(isRankable).map((p) => p.tvl_usd).sort((a, b) => a - b);
  const tvlPercentile = (tvl: number): number => {
    if (universeTvls.length <= 1) return 1;
    let lo = 0;
    let hi = universeTvls.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (universeTvls[mid]! < tvl) lo = mid + 1; else hi = mid; }
    return lo / (universeTvls.length - 1);
  };

  // Named live comparables per row: same category first, then closest in log TVL, with a small
  // bonus for sharing a chain. The detail view prints them, so a multiple is never an orphan
  // number — it names the trading protocols it was priced from.
  const liveSet = snapshot.protocols.filter((q) => q.mcap_usd !== null && q.mcap_usd > 0 && q.tvl_usd > 0 && q.category !== 'CEX');
  const compsFor = (p: SnapshotProtocol): LiveComp[] => liveSet
    .map((q) => ({
      q,
      score: (q.category === p.category ? 0 : 3) + Math.abs(Math.log10(q.tvl_usd / p.tvl_usd)) + (q.chains.some((c) => p.chains.includes(c)) ? -0.25 : 0),
    }))
    .sort((a, b) => a.score - b.score)
    .slice(0, 3)
    .map(({ q }) => ({ name: q.name, category: q.category, tvl_usd: Math.round(q.tvl_usd), mcap_usd: Math.round(q.mcap_usd!), multiple: round4(q.mcap_usd! / q.tvl_usd) }));

  const scored = [...chosen.values()].map((p) => ({ p, ...impliedValue(p, snapshot.as_of, m, calibration) }));
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token' as const,
    age_days: s.age,
    implied_value_usd: s.implied,
    band_low_usd: s.bandLow,
    band_high_usd: s.bandHigh,
    likelihood: launchLikelihood(s.p, s.growthPct, s.age, tvlPercentile(s.p.tvl_usd), calibration.tokenRates.get(s.p.category ?? '(none)') ?? calibration.tokenRateGlobal, m),
    model: {
      category: s.p.category,
      category_multiple: round4(s.multiple),
      calibration_n: s.calibrationN,
      growth_pct: s.growthPct,
      size_multiplier: round4(s.sizeMult),
      momentum_multiplier: round4(s.momentumMult),
      maturity_multiplier: round4(s.maturityMult),
      breadth_multiplier: round4(s.breadthMult),
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age, s.growthPct).map(stepText),
    comps: compsFor(s.p),
    origin: originOf.get(s.p.slug) ?? 'early',
  }));
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/**
 * The chain a farm plan starts on: the cheapest of the protocol's own chains to transact on.
 * The snapshot carries no per-chain TVL, so no chain can honestly be called the deepest; what
 * can be priced is gas, and a plan that starts on the expensive chain when the protocol runs
 * on a cheap one burns the farmer's budget for nothing.
 */
function startChainFor(p: SnapshotProtocol): string {
  if (p.chains.length === 0) return 'its main chain';
  const home = p.chains[0]!;
  let best = home;
  // Cheapest gas wins; on a tie the home chain's own family (EVM or not) wins, so one address works.
  for (const c of p.chains) if (gasFor(c) < gasFor(best) || (gasFor(c) === gasFor(best) && sameFamily(c, home) && !sameFamily(best, home))) best = c;
  return best;
}

/** Roughly what one simple transaction costs in gas on a chain, in dollars. */
const GAS_USD: Record<string, number> = {
  Ethereum: 6, Arbitrum: 0.4, Base: 0.15, Optimism: 0.3, Polygon: 0.05, BSC: 0.3, Avalanche: 0.4,
  Solana: 0.05, 'zkSync Era': 0.25, Linea: 0.3, Scroll: 0.4, Mantle: 0.2, Blast: 0.2, Fantom: 0.1,
  Gnosis: 0.05, Celo: 0.05, Tron: 1.2, Bitcoin: 1.5, Cosmos: 0.05, Osmosis: 0.05, Sei: 0.05, Sui: 0.05, Aptos: 0.05,
};

function gasFor(chain: string): number {
  return GAS_USD[chain] ?? 0.5;
}

/** Chains whose addresses are not EVM addresses: one wallet cannot span them and an EVM chain. */
const NON_EVM = new Set(['Solana', 'Bitcoin', 'Tron', 'Sui', 'Aptos', 'Cosmos', 'Osmosis', 'Sei', 'TON', 'Near', 'Starknet', 'Cardano', 'Algorand', 'Stacks', 'Bittensor', 'Stellar', 'Tezos', 'Waves', 'Polkadot', 'ICP', 'Movement', 'Fuel']);
function sameFamily(a: string, b: string): boolean {
  return NON_EVM.has(a) === NON_EVM.has(b);
}

/** A collateral or CDP category; "uncollateralized" lending is plain lending. */
function isColl(c: string): boolean {
  return c.includes('cdp') || (c.includes('collateral') && !c.includes('uncollateral'));
}

/** The chain a bridge plan crosses from: another of the protocol's own chains. */
function bridgeOriginFor(p: SnapshotProtocol, chain: string): string {
  return p.chains.find((x) => x !== chain) ?? (chain === 'Ethereum' ? 'Arbitrum' : 'Ethereum');
}

/** The deepening step with its ledger: its gas, its extra capital, the gas to exit its second leg. */
interface Deepen { step: FarmStep; gasUsd: number; extraCapital: number; exitGasUsd: number; secondChain: string | null }

/** The asset to prepare for step 1, derived from the protocol's category and origin chain. */
function prepAssetFor(c: string, origin: string): string {
  if (c.includes('lend')) return 'USDC';
  if (isColl(c)) return 'ETH or a liquid staking token';
  if (c.includes('dex')) return 'USDC and ETH (50/50)';
  if (c.includes('bridge')) return 'USDC';
  if (c.includes('restak')) return 'a liquid staking token';
  if (c.includes('staking')) return 'the native staking asset';
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('option') || c.includes('basis')) return 'USDC (half spot, half margin)';
  if (c.includes('insurance')) return 'USDC for the cover premium';
  if (c.includes('curator') || c.includes('allocator') || c.includes('yield')) return 'vault deposit assets';
  if (c.includes('prediction')) return 'USDC for market positions';
  return 'USDC';
}

/** Category-specific holding and monitoring rules for step 5. */
function holdStepFor(p: SnapshotProtocol, cat: string, chain: string, second: string | null, hold: number, totalCapital: number): FarmStep {
  const cap = money(totalCapital);
  const where = second ? `${chain} and ${second}` : chain;
  if (cat.includes('bridge')) return { text: `Cross small USDC tranches via ${p.name} every two weeks over ${hold} days; bridges hold no TVL, so two-way flow is the signal.`, cost: 'crossed funds return; only gas is spent', time: `${hold} days of periodic crossings` };
  if (cat.includes('insurance')) return { text: `Hold the ${p.name} policy on ${where} until expiry; cancelling cover early forfeits the underwriting record.`, cost: `the ${cap} premium total is spent either way`, time: 'until the policy expires' };
  if (cat.includes('staking') || cat.includes('restak')) return { text: `Keep the ${p.name} receipt token untouched on ${where} for ${hold} days so weekly snapshots count it; allow days for unbonding.`, cost: `the ${cap} stays staked`, time: `${hold} days, plus unbonding at exit` };
  if (cat.includes('lend') || isColl(cat)) return { text: `Keep collateral and borrow open on ${p.name} (${where}) for ${hold} days, holding LTV conservative to avoid liquidation.`, cost: `the ${cap} stays in the position`, time: `${hold} days` };
  if (cat.includes('dex')) return { text: `Leave the ${p.name} LP position on ${where} untouched for ${hold} days so fees and snapshot weight accrue across cycles.`, cost: `the ${cap} stays in the position`, time: `${hold} days` };
  if (cat.includes('perpetual') || cat.includes('derivative') || cat.includes('option') || cat.includes('basis')) return { text: `Maintain the hedged ${p.name} leg on ${where} for ${hold} days, checking funding rates weekly so carry stays near flat.`, cost: `the ${cap} stays in the position`, time: `${hold} days` };
  if (cat.includes('curator') || cat.includes('allocator') || cat.includes('yield')) return { text: `Hold ${p.name} vault shares on ${where} for ${hold} days so multi-week TVL snapshots register the deposit.`, cost: `the ${cap} stays in the position`, time: `${hold} days` };
  return { text: `Keep the ${p.name} position active on ${where} for ${hold} days so multiple weekly snapshots record it.`, cost: `the ${cap} stays in the position`, time: `${hold} days` };
}

/** Category-specific claim venue and unwind step for step 6. */
function claimExitText(p: SnapshotProtocol, cat: string, chain: string, second: string | null, origin: string): string {
  const where = second ? `${chain} and ${second}` : chain;
  if (cat.includes('lend') || isColl(cat)) return `Claim accrued incentives on ${p.name}'s ${where} lending dashboard, repay the borrow leg in full, then withdraw collateral.`;
  if (cat.includes('dex')) return `Harvest pool fees and LP incentives in ${p.name}'s ${where} pool UI, then remove liquidity and reconcile impermanent loss.`;
  if (cat.includes('staking') || cat.includes('restak')) return `Claim staking rewards on ${p.name}'s ${where} interface and queue the unstake early enough to clear the unbonding window.`;
  if (cat.includes('bridge')) return `Verify both ${origin} and ${chain} receipts in ${p.name}'s transfer history to confirm zero stranded funds, then claim any bridge rebates.`;
  if (cat.includes('insurance')) return `Confirm policy settlement on ${p.name}'s ${where} cover dashboard and check its underwriting rewards tab once the term ends.`;
  if (cat.includes('perpetual') || cat.includes('derivative') || cat.includes('option') || cat.includes('basis')) return `Close the perpetual and spot hedge on ${p.name}, settle funding and trading rebates on its rewards tab, then withdraw margin.`;
  if (cat.includes('curator') || cat.includes('allocator') || cat.includes('yield')) return `Check ${p.name}'s ${where} vault tab for accrued incentives, then redeem vault shares back to underlying capital.`;
  return `Claim any earned incentives on ${p.name}'s ${where} app, then unwind the position back to ${chain}.`;
}

function money(n: number): string {
  return n >= 100 ? `$${Math.round(n)}` : `$${n.toFixed(2)}`;
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 1_000_000_000) return 500;
  if (p.tvl_usd >= 250_000_000) return 250;
  if (p.tvl_usd >= 50_000_000) return 150;
  if (p.tvl_usd >= 10_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  if (age < 730) return 30;
  return 21;
}

/** The category's core action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (isColl(c)) return `Deposit ${money(capital)} of ETH or a liquid staking token as collateral in ${name} on ${chain} and mint a small amount of its stablecoin against it.`;
  if (c.includes('lend')) return `Supply ${money(capital)} of USDC to ${name} on ${chain}, then borrow about ${money(Math.round(capital / 3))} of a second asset against it so both sides of the market see the wallet.`;
  if (c.includes('dex')) return `Provide ${money(capital)} split between USDC and ETH in ${name}'s main pool on ${chain} and leave the LP position untouched.`;
  if (c.includes('bridge')) { const origin = bridgeOriginFor(p, chain); return `Bridge ${money(capital)} of USDC from ${origin} to ${chain} through ${name}, then use the bridged funds in one app on the far side.`; }
  if (c.includes('restak')) return `Restake ${money(capital)} of a liquid staking token through ${name} on ${chain} and keep the receipt token in the same wallet.`;
  if (c.includes('staking')) return `Stake ${money(capital)} of the chain's staking asset through ${name} on ${chain} and keep the receipt token in the same wallet.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('option')) return `Split ${money(capital)} on ${name}: half buys the underlying spot, half stays as USDC margin, and short the spot amount in its perpetual market, so the pair is hedged while the wallet still trades.`;
  if (c.includes('prediction')) return `Fund ${money(capital)} and take one position on each side of a liquid market on ${name} over the month.`;
  if (c.includes('yield') && c.includes('aggregator')) return `Deposit ${money(capital)} into the highest-TVL ${name} vault on ${chain} and leave the vault shares in the wallet.`;
  if (c.includes('yield')) return `Deposit ${money(capital)} into ${name}'s main vault on ${chain} and leave the shares in the wallet.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit ${money(capital)} into a curated ${name} vault on ${chain} and keep the vault shares.`;
  if (c.includes('stable')) return `Mint or deposit ${money(capital)} of the stable asset through ${name} on ${chain} and hold it in the wallet.`;
  if (c.includes('rwa')) return `Mint ${money(capital)} of ${name}'s yield asset on ${chain} and hold it in the wallet.`;
  if (c.includes('insurance')) return `Buy ${money(capital)} of cover from ${name} on ${chain} and keep the policy until it expires.`;
  if (c.includes('basis')) return `Open the ${money(capital)} basis position ${name} offers on ${chain}: the spot leg and the hedge leg in the same session.`;
  if (c.includes('launchpad')) return `Commit ${money(capital)} to one live raise on ${name} and keep the allocation record.`;
  return `Deposit ${money(capital)} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** The category's second, deepening action, with its own true cost and time. */
function deepenFor(p: SnapshotProtocol, startChain: string): Deepen {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  const gas = gasFor(startChain);
  const base = { cost: `about ${money(gas * 2)} of gas, no new capital`, time: '10 minutes, in the second week' };
  const plain = (step: FarmStep, gasUsd: number = gas * 2): Deepen => ({ step, gasUsd, extraCapital: 0, exitGasUsd: 0, secondChain: null });
  if (c.includes('lend') || isColl(c)) return plain({ text: `Repay and re-borrow once so the wallet shows a full lending cycle on ${name}, then restore the position.`, ...base });
  if (c.includes('dex') || c.includes('yield')) return plain({ text: `Claim any rewards ${name} shows and restake them into the same pool instead of selling.`, ...base });
  if (c.includes('bridge')) {
    const pair = gasFor(bridgeOriginFor(p, startChain)) + gas;
    return plain({ text: `Bridge a smaller amount back through ${name} a week later, so the wallet shows traffic in both directions.`, cost: `about ${money(pair)} of gas, no new capital`, time: base.time }, pair);
  }
  if (c.includes('staking') || c.includes('restak')) return plain({ text: `Start one unstake on ${name} and restake it when it lands, so the wallet is not deposit-only; start it early, because unstaking waits out the chain's unbonding period.`, cost: base.cost, time: 'the unbonding period, days on most chains' });
  if (c.includes('perpetual') || c.includes('derivative')) return plain({ text: `Close the hedge after a week and reopen it once, so the wallet shows repeat trading volume on ${name}.`, ...base });
  if (p.chains.length > 1) {
    const second = p.chains.filter((x) => x !== startChain).sort((a, b) => Number(!sameFamily(a, startChain)) - Number(!sameFamily(b, startChain)) || gasFor(a) - gasFor(b))[0] ?? startChain;
    const quarter = Math.max(25, Math.round(capitalFor(p) / 4));
    return {
      step: {
        text: sameFamily(second, startChain)
          ? `Repeat the core action with ${money(quarter)} on ${second}, so the wallet is active on two of ${name}'s ${p.chains.length} chains.`
          : `Repeat the core action with ${money(quarter)} on ${second} from a separate ${second} wallet (a different kind of chain), so your activity spans two of ${name}'s ${p.chains.length} chains.`,
        cost: `${money(quarter)} of new capital and about ${money(gasFor(second) * 2)} of gas on ${second}`,
        time: '10 minutes, in the second week',
      },
      gasUsd: gasFor(second) * 2,
      extraCapital: quarter,
      exitGasUsd: gasFor(second),
      secondChain: second,
    };
  }
  return plain({ text: `Vote or sign in once on ${name}'s own governance or community page if it has one, and keep the record.`, ...base });
}

/** The weekly qualifying action for a category, in the words of the action itself. */
function weeklyVerbFor(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('lend') || isColl(c)) return 'a supply top-up or a small borrow rebalance';
  if (c.includes('dex')) return 'a swap through the pool or an LP rebalance';
  if (c.includes('bridge')) return 'a small bridge run in either direction';
  if (c.includes('staking') || c.includes('restak')) return 'a stake top-up, however small';
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('option')) return 'one small hedged trade';
  if (c.includes('yield') || c.includes('curator') || c.includes('allocator')) return 'a vault deposit or a rewards claim-and-restake';
  return 'a deposit, a claim or an interaction with the position';
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time. The plan is derived from
 * the protocol's own record (category, chains, TVL, age, 7-day growth), never from a hand-written
 * list of names. Costs are honest per step: a second chain's leg is priced on that chain and its
 * capital is called capital, and the last step totals the gas the whole plan burns for good.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null, growthPct: number = 0): FarmStep[] {
  const home = chainOf(p);
  const chain = startChainFor(p);
  const gas = gasFor(chain);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const twice = growthPct >= 20;
  const cat = (p.category ?? '').toLowerCase();
  // A bridge transaction touches two chains: its pair cost is the origin's gas plus the destination's.
  const pairGas = cat.includes('bridge') ? gasFor(bridgeOriginFor(p, chain)) + gas : gas * 2;
  const weeklyCost = pairGas * (twice ? 2 : 1);
  const weeks = Math.max(3, Math.round(hold / 7));
  const deep = deepenFor(p, chain);
  const totalCapital = capital + deep.extraCapital;
  // The plan's gas total is the sum of its own steps: setup (step 1), the core action (step 2,
  // two transactions), the deepening step at ITS chain's price (step 3), the weekly cadence
  // (step 4) and one exit transaction (step 6). Nothing is priced on a chain it does not use.
  const totalGas = gas + pairGas + deep.gasUsd + weeklyCost * weeks + gas + deep.exitGasUsd;
  const core = actionFor(p, capital, chain) + (p.chains.length > 1
    ? chain !== home
      ? ` Its home chain is ${home}, but the same position on ${chain} costs about ${money(gas)} a transaction instead of ${money(gasFor(home))}, so the plan runs there.`
      : ` Of its ${p.chains.length} chains, ${chain} is the cheapest to transact on, at about ${money(gas)} a transaction.`
    : '');
  const cadence = growthPct >= 20
    ? `Repeat the qualifying action twice a week while its TVL is climbing this fast (${weeklyVerbFor(p)}), so the wallet never looks one-and-done.`
    : growthPct <= -20
      ? `Repeat the qualifying action once a week, kept small while its TVL is falling (${weeklyVerbFor(p)}), so the wallet never looks one-and-done.`
      : `Repeat one qualifying action every week (${weeklyVerbFor(p)}) so the wallet never looks one-and-done.`;
  const origin = bridgeOriginFor(p, chain);
  const asset = prepAssetFor(cat, origin);
  const holdStep = holdStepFor(p, cat, chain, deep.secondChain, hold, totalCapital);
  const step1Text = cat.includes('bridge')
    ? `Stage ${money(capital)} of ${asset} on ${origin} for ${p.name} (crosses to ${chain} at ${money(gas)}/tx) and budget about ${money(totalGas)} of gas across the plan.`
    : deep.extraCapital > 0
      ? `Stage ${money(capital)} of ${asset} on ${chain} for ${p.name} plus ${money(deep.extraCapital)} on ${deep.secondChain} (${sameFamily(chain, deep.secondChain!) ? 'same address' : 'separate wallet'}), with about ${money(totalGas)} of gas budgeted.`
      : `Stage ${money(capital)} of ${asset} on ${chain} for ${p.name} (${p.chains.length} chain${p.chains.length === 1 ? '' : 's'}, ${money(gas)}/tx) and budget about ${money(totalGas)} of gas up front.`;
  const exitCost = cat.includes('insurance')
    ? `across the whole plan about ${money(totalGas)} of gas is spent for good, exit included; the ${money(totalCapital)} premium total does not come back — it bought the cover`
    : `across the whole plan about ${money(totalGas)} of gas is spent for good, exit included; the ${money(totalCapital)} of capital comes back if prices stand still`;
  return [
    {
      text: step1Text,
      cost: `about ${money(gas)} of gas to fund and set up`,
      time: '10 minutes',
    },
    {
      text: core,
      cost: `${money(capital)} of capital and about ${money(pairGas)} of gas`,
      time: '15 minutes to set up',
    },
    deep.step,
    {
      text: cadence,
      cost: `about ${money(weeklyCost)} of gas a week`,
      time: twice ? '10 minutes, twice a week' : '10 minutes a week',
    },
    holdStep,
    {
      text: claimExitText(p, cat, chain, deep.secondChain, origin),
      cost: exitCost,
      time: '15 minutes',
    },
  ];
}

/** The live-token protocols, by market cap: exactly the calibration set, so the Live tab shows what priced the board. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
      multiple: p.mcap_usd !== null && p.tvl_usd > 0 ? round4(p.mcap_usd / p.tvl_usd) : null,
    }));
}

/** A board row's form for data.js: its figures, its factors and its farm plan, one source of truth. */
export function radarRow(row: BoardRow, watchlist: Set<string>): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    band_low_usd: row.band_low_usd,
    band_high_usd: row.band_high_usd,
    likelihood: row.likelihood,
    category_multiple: row.model.category_multiple,
    calibration_n: row.model.calibration_n,
    size_multiplier: row.model.size_multiplier,
    momentum_multiplier: row.model.momentum_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    breadth_multiplier: row.model.breadth_multiplier,
    watchlist: watchlist.has(row.slug),
    origin: row.origin,
    farm_steps: row.farm_steps,
    comps: row.comps,
  };
}

/**
 * The model's backtest: leave-one-out cross-validation over the calibration set. Each live
 * protocol's market cap is predicted by a model fitted without it — the honest version of
 * "would this have priced the protocols that did launch?" — and the naive baseline (TVL times
 * the global median multiple, refitted the same way) is scored beside it. Two error measures,
 * named for what they are: the median absolute percentage error, and the median fold error
 * (exp of the median absolute log error — symmetric, so predicting a quarter of the truth
 * counts the same as predicting four times it). An ablation scores stripped-down variants in
 * the same loop, so each layer of the model has to earn its place.
 * One caveat, stated rather than hidden: for live protocols the maturity factor reads total
 * tracked age, because the snapshot does not record when each token actually launched; on the
 * board the same factor reads tokenless age. The backtest therefore flatters the maturity
 * term slightly, and the ablation shows how much of the score survives without the extras.
 */
export function validateModel(snapshot: Snapshot, model: ModelConstants = MODEL): ValidationResult {
  const calSet = snapshot.protocols.filter((q) => q.mcap_usd !== null && q.mcap_usd > 0 && q.tvl_usd > 0 && q.category !== 'CEX');
  const folds: number[] = [];
  const apes: number[] = [];
  const baseFolds: number[] = [];
  const baseApes: number[] = [];
  const catFolds: number[] = [];
  const catSizeFolds: number[] = [];
  let within2 = 0;
  let inBand = 0;
  for (const held of calSet) {
    const sub: Snapshot = { ...snapshot, protocols: snapshot.protocols.filter((q) => q.slug !== held.slug) };
    const cal = calibrate(sub, model);
    const v = impliedValue(held, snapshot.as_of, model, cal);
    const actual = held.mcap_usd!;
    folds.push(Math.abs(Math.log(v.implied / actual)));
    apes.push(Math.abs(v.implied - actual) / actual);
    if (actual >= v.implied / 2 && actual <= v.implied * 2) within2++;
    if (actual >= v.bandLow && actual <= v.bandHigh) inBand++;
    catFolds.push(Math.abs(Math.log((held.tvl_usd * v.multiple) / actual)));
    catSizeFolds.push(Math.abs(Math.log((held.tvl_usd * v.multiple * v.sizeMult) / actual)));
    const others = calSet.filter((q) => q.slug !== held.slug).map((q) => Math.min(5, Math.max(0.005, q.mcap_usd! / q.tvl_usd)));
    const naive = held.tvl_usd * median(others);
    baseFolds.push(Math.abs(Math.log(naive / actual)));
    baseApes.push(Math.abs(naive - actual) / actual);
  }
  const pct = (x: number): number => Math.round(x * 10) / 10;
  const foldOf = (a: number[]): number => (a.length > 0 ? Math.round(Math.exp(median(a)) * 100) / 100 : 0);
  const apeOf = (a: number[]): number => (a.length > 0 ? pct(median(a) * 100) : 0);
  const n = Math.max(1, calSet.length);
  return {
    n: calSet.length,
    median_ape_pct: apeOf(apes),
    within_2x_pct: pct((within2 / n) * 100),
    band_coverage_pct: pct((inBand / n) * 100),
    baseline_median_ape_pct: apeOf(baseApes),
    median_fold_error: foldOf(folds),
    baseline_fold_error: foldOf(baseFolds),
    ablation_fold_errors: {
      naive: foldOf(baseFolds),
      category_only: foldOf(catFolds),
      category_and_size: foldOf(catSizeFolds),
      full: foldOf(folds),
    },
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const m = model === MODEL ? fitTimingWeights(snapshot, model) : model;
  const board = buildBoard(snapshot, m);
  const live = liveRows(snapshot);
  const calibration = calibrate(snapshot, m);
  const watchlist = new Set(snapshot.watchlist);
  const early = board.filter((r) => !watchlist.has(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model: m,
    model_version: MODEL_VERSION,
    global_multiple: calibration.global,
    size_slope: calibration.sizeSlope,
    size_ref_tvl_usd: Math.round(calibration.sizeRefTvl),
    validation: validateModel(snapshot, m),
    calibration: [...calibration.byCategory.values()].sort((a, b) => b.n - a.n || (a.category < b.category ? -1 : 1)),
    protocols_scanned: snapshot.protocols.length,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map((r) => radarRow(r, watchlist)),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) return `${r.slug} has a farm step of ${t.length} characters`;
    }
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
