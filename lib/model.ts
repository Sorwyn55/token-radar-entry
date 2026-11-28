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
//                         that category, shrunk toward the all-category median with weight
//                         n / (n + SHRINK_K), so a category priced by three protocols leans on the
//                         market-wide figure and one priced by fifteen stands on its own.
//   size                = clamp((tvl / median calibration TVL) ^ (size_slope x SIZE_DAMP),
//                         0.25, 2.5), where size_slope is the log-log regression slope of
//                         multiple on TVL across the calibration set (about -0.42 in this
//                         snapshot: the market pays far less per TVL dollar for big protocols).
//                         The damping halves it, because a category's median already carries
//                         part of its typical size; the size factor prices the rest.
//   momentum            = 1 + clamp(change_7d, -50, +100) / 100 x MOMENTUM_WEIGHT
//   maturity            = 0.75 + 0.45 x min(age_days, 1460) / 1460   (age unknown: 365 days)
//   breadth             = 1 + 0.03 x min(chains - 1, 5)
//   implied_value_usd   = round(tvl_usd x multiple x size x momentum x maturity x breadth)
//
// The board also carries a value band per row: the same product with the category's first and
// third quartile multiples (shrunk the same way) in place of the median. The band is the honest
// spread of what live peers actually fetched, not a confidence trick.
//
// And a launch-likelihood score (0-100), kept apart from value: a weighted blend of the row's TVL
// percentile among pre-token protocols, its 7-day growth, its tokenless age and its chain count.
// It answers "how soon might this move", never "what is it worth", and it moves no row's rank.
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
  size_damp: number;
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
  size_damp: 0.5,
  size_factor_min: 0.25,
  size_factor_max: 2.5,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'calibrated-2';

/** How many pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 160;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** One category's calibration: how the market prices it, from the snapshot's live-token protocols. */
export interface CalibrationRow {
  category: string;
  n: number;
  median_multiple: number;
  used_multiple: number;
  q1_multiple: number;
  q3_multiple: number;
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
  farm_steps: string[];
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
  /** The log-log OLS slope of multiple on TVL across the calibration set (negative: size is discounted). */
  sizeSlope: number;
  /** The calibration set's median TVL: the size factor's pivot, where it equals 1. */
  sizeRefTvl: number;
}

/**
 * The calibration: for each category, the median market-cap-to-TVL multiple of the snapshot's
 * live-token protocols in it, shrunk toward the all-category median; the first and third
 * quartiles, shrunk the same way, give the value band. The size law is fitted on the same set:
 * an ordinary-least-squares line of log10(multiple) on log10(TVL). A protocol with no live
 * comparable in its category is priced at the global figures and says so (calibration_n 0).
 */
export function calibrate(snapshot: Snapshot, model: ModelConstants = MODEL): Calibration {
  const ratios: number[] = [];
  const perCategory = new Map<string, number[]>();
  const points: { x: number; y: number }[] = [];
  const calTvls: number[] = [];
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const ratio = Math.min(5, Math.max(0.005, p.mcap_usd / p.tvl_usd));
    ratios.push(ratio);
    points.push({ x: Math.log10(p.tvl_usd), y: Math.log10(ratio) });
    calTvls.push(p.tvl_usd);
    const key = p.category ?? '(none)';
    const list = perCategory.get(key);
    if (list === undefined) perCategory.set(key, [ratio]);
    else list.push(ratio);
  }
  const sortedRatios = [...ratios].sort((a, b) => a - b);
  const global = ratios.length > 0 ? median(ratios) : 0.15;
  const globalQ1 = ratios.length > 0 ? quantile(sortedRatios, 0.25) : global / 2;
  const globalQ3 = ratios.length > 0 ? quantile(sortedRatios, 0.75) : global * 2;
  const shrink = (n: number, value: number, center: number): number => (n * value + model.shrink_k * center) / (n + model.shrink_k);
  const byCategory = new Map<string, CalibrationRow>();
  for (const [category, list] of perCategory) {
    const s = [...list].sort((a, b) => a - b);
    byCategory.set(category, {
      category,
      n: list.length,
      median_multiple: round4(median(list)),
      used_multiple: round4(shrink(list.length, median(list), global)),
      q1_multiple: round4(shrink(list.length, quantile(s, 0.25), globalQ1)),
      q3_multiple: round4(shrink(list.length, quantile(s, 0.75), globalQ3)),
    });
  }
  let sizeSlope = 0;
  if (points.length >= 8) {
    const mx = points.reduce((a, c) => a + c.x, 0) / points.length;
    const my = points.reduce((a, c) => a + c.y, 0) / points.length;
    let sxy = 0;
    let sxx = 0;
    for (const c of points) { sxy += (c.x - mx) * (c.y - my); sxx += (c.x - mx) * (c.x - mx); }
    if (sxx > 0) sizeSlope = sxy / sxx;
  }
  const sizeRefTvl = calTvls.length > 0 ? median(calTvls) : 1;
  return { global: round4(global), globalQ1: round4(globalQ1), globalQ3: round4(globalQ3), byCategory, sizeSlope: round4(sizeSlope), sizeRefTvl };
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
  const sizeRaw = Math.pow(protocol.tvl_usd / calibration.sizeRefTvl, calibration.sizeSlope * model.size_damp);
  const sizeMult = Math.min(model.size_factor_max, Math.max(model.size_factor_min, sizeRaw));
  const rest = sizeMult * momentumMult * maturityMult * breadthMult;
  const implied = Math.max(1, Math.round(protocol.tvl_usd * multiple * rest));
  const bandLow = Math.max(1, Math.round(protocol.tvl_usd * multLow * rest));
  const bandHigh = Math.max(bandLow, Math.round(protocol.tvl_usd * multHigh * rest));
  return { implied, bandLow, bandHigh, multiple, calibrationN, growthPct, sizeMult, momentumMult, maturityMult, breadthMult, age };
}

/**
 * The launch-likelihood score (0-100): how soon a protocol looks likely to move, from its place
 * in the pre-token universe. TVL percentile dominates (a launch needs something worth launching),
 * then 7-day growth, then a tokenless record long enough to be real, then chain breadth. It is a
 * radar heuristic printed next to value, never folded into it.
 */
export function launchLikelihood(p: SnapshotProtocol, growthPct: number, age: number | null, tvlPercentile: number, model: ModelConstants = MODEL): number {
  const growthScore = Math.min(1, Math.max(0, (growthPct + 20) / 70));
  const ageForModel = age ?? model.unknown_age_days;
  const ageScore = Math.min(1, Math.max(0, ageForModel / model.maturity_days));
  const breadthScore = Math.min(Math.max(p.chains.length - 1, 0), model.breadth_max_chains) / model.breadth_max_chains;
  const score = 100 * (0.4 * tvlPercentile + 0.25 * growthScore + 0.2 * ageScore + 0.15 * breadthScore);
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
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const calibration = calibrate(snapshot, model);
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug. The board's coverage is the gate's row and is never
  // gambled on a missing record.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: pre-token protocols below the watchlist floor, by TVL, capped. Never a
  // replacement for a watchlist row: a chosen protocol stays chosen.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  // TVL percentiles across the whole rankable pre-token universe: the likelihood score's yardstick.
  const universeTvls = snapshot.protocols.filter(isRankable).map((p) => p.tvl_usd).sort((a, b) => a - b);
  const tvlPercentile = (tvl: number): number => {
    if (universeTvls.length <= 1) return 1;
    let lo = 0;
    let hi = universeTvls.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (universeTvls[mid]! < tvl) lo = mid + 1; else hi = mid; }
    return lo / (universeTvls.length - 1);
  };

  const scored = [...chosen.values()].map((p) => ({ p, ...impliedValue(p, snapshot.as_of, model, calibration) }));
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
    likelihood: launchLikelihood(s.p, s.growthPct, s.age, tvlPercentile(s.p.tvl_usd), model),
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

/** Roughly what one simple transaction costs in gas on a chain, in dollars. */
const GAS_USD: Record<string, number> = {
  Ethereum: 6, Arbitrum: 0.4, Base: 0.15, Optimism: 0.3, Polygon: 0.05, BSC: 0.3, Avalanche: 0.4,
  Solana: 0.05, 'zkSync Era': 0.25, Linea: 0.3, Scroll: 0.4, Mantle: 0.2, Blast: 0.2, Fantom: 0.1,
  Gnosis: 0.05, Celo: 0.05, Tron: 1.2, Bitcoin: 1.5, Cosmos: 0.05, Osmosis: 0.05, Sei: 0.05, Sui: 0.05, Aptos: 0.05,
};

function gasFor(chain: string): number {
  return GAS_USD[chain] ?? 0.5;
}

function money(n: number): string {
  return n >= 100 ? `$${Math.round(n)}` : `$${n.toFixed(2).replace(/\.?0+$/, '')}`;
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 1_000_000_000) return 250;
  if (p.tvl_usd >= 250_000_000) return 150;
  if (p.tvl_usd >= 50_000_000) return 100;
  if (p.tvl_usd >= 10_000_000) return 75;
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
  if (c.includes('cdp') || c.includes('collateral')) return `Deposit $${capital} of ETH or a liquid staking token as collateral in ${name} on ${chain} and mint a small amount of its stablecoin against it.`;
  if (c.includes('lend')) return `Supply $${capital} of USDC to ${name} on ${chain}, then borrow about $${Math.round(capital / 3)} of a second asset against it so both sides of the market see the wallet.`;
  if (c.includes('dex')) return `Provide $${capital} split between USDC and ETH in ${name}'s main pool on ${chain} and leave the LP position untouched.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC from Ethereum to ${chain} through ${name}, then use the bridged funds in one app on the far side.`;
  if (c.includes('restak')) return `Restake $${capital} of a liquid staking token through ${name} on ${chain} and keep the receipt token in the same wallet.`;
  if (c.includes('staking')) return `Stake $${capital} of the chain's staking asset through ${name} on ${chain} and keep the receipt token in the same wallet.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('option')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedged position, half long and half short.`;
  if (c.includes('prediction')) return `Fund $${capital} and take one position on each side of a liquid market on ${name} over the month.`;
  if (c.includes('yield') && c.includes('aggregator')) return `Deposit $${capital} into the highest-TVL ${name} vault on ${chain} and leave the vault shares in the wallet.`;
  if (c.includes('yield')) return `Deposit $${capital} into ${name}'s main vault on ${chain} and leave the shares in the wallet.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a curated ${name} vault on ${chain} and keep the vault shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold it in the wallet.`;
  if (c.includes('rwa')) return `Mint $${capital} of ${name}'s yield asset on ${chain} and hold it in the wallet.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy until it expires.`;
  if (c.includes('basis')) return `Open the $${capital} basis position ${name} offers on ${chain}: the spot leg and the hedge leg in the same session.`;
  if (c.includes('launchpad')) return `Commit $${capital} to one live raise on ${name} and keep the allocation record.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** The category's second, deepening action. */
function deepenFor(p: SnapshotProtocol, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  const second = p.chains.length > 1 ? p.chains[1]! : chain;
  if (c.includes('lend') || c.includes('cdp')) return `Repay and re-borrow once so the wallet shows a full lending cycle on ${name}, then restore the position.`;
  if (c.includes('dex') || c.includes('yield')) return `Claim any rewards ${name} shows and restake them into the same pool instead of selling.`;
  if (c.includes('bridge')) return `Bridge a smaller amount back through ${name} a week later, so the wallet shows traffic in both directions.`;
  if (c.includes('staking') || c.includes('restak')) return `Start one unstake and restake cycle on ${name} so the wallet is not deposit-only, then restore the stake.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Close the hedge after a week and reopen it once, so the wallet shows repeat trading volume on ${name}.`;
  if (p.chains.length > 1) return `Repeat the core action with a quarter of the amount on ${second}, ${name}'s second chain, so the wallet is active on two of its chains.`;
  return `Vote or sign in once on ${name}'s own governance or community page if it has one, and keep the record.`;
}

/** The weekly qualifying action for a category, in the words of the action itself. */
function weeklyVerbFor(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp')) return 'a supply top-up or a small borrow rebalance';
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
 * list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null, growthPct: number = 0): FarmStep[] {
  const chain = chainOf(p);
  const gas = gasFor(chain);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const weekly = Math.max(0.5, gas * 2);
  const core = actionFor(p, capital, chain) + (p.chains.length > 1
    ? ` Start on ${chain}: of its ${p.chains.length} chains, that is where its record is deepest.`
    : '');
  const cadence = growthPct >= 20
    ? `Repeat the qualifying action twice a week while its TVL is climbing this fast (${weeklyVerbFor(p)}), so the wallet never looks one-and-done.`
    : growthPct <= -20
      ? `Repeat the qualifying action once a week, kept small while its TVL is falling (${weeklyVerbFor(p)}), so the wallet never looks one-and-done.`
      : `Repeat one qualifying action every week (${weeklyVerbFor(p)}) so the wallet never looks one-and-done.`;
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm with, and keep its seed phrase offline.`,
      cost: `about ${money(gas)} of gas for its first transaction on ${chain}`,
      time: '5 minutes',
    },
    {
      text: core,
      cost: `$${capital} of capital and about ${money(gas * 2)} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: deepenFor(p, chain),
      cost: `about ${money(gas * 2)} of gas, no new capital`,
      time: '10 minutes, in the second week',
    },
    {
      text: cadence,
      cost: `about ${money(weekly)} of gas a week`,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one weekly snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open ${p.name}'s own points or rewards page and claim only from the link it publishes; then write the wallet, dates and transactions into a farm log.`,
      cost: 'no fee to check, and never pay anyone to claim',
      time: '10 minutes',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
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
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const calibration = calibrate(snapshot, model);
  const watchlist = new Set(snapshot.watchlist);
  const early = board.filter((r) => !watchlist.has(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    global_multiple: calibration.global,
    size_slope: calibration.sizeSlope,
    size_ref_tvl_usd: Math.round(calibration.sizeRefTvl),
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
