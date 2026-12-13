// Launch-Window Radar model (variant 4).
//
// Angle: not "how big" alone, but "how ready / how urgent to farm".
// Every eligible pre-token protocol gets (a) an implied value from the
// snapshot's own live-token comparables, (b) a readiness score that places
// it in a farming window, (c) bear/base/bull scenario bands, and
// (d) explicit triggers that would change the call. Readiness is a farming
// urgency ranking derived from age, scale, momentum and category cadence;
// it is NOT a prediction that a token will launch, or when.

export interface Protocol {
  slug: string; name: string; category: string | null; chains: string[];
  tvl_usd: number; change_7d: number | null; mcap_usd: number | null;
  listed_at: string | null; gecko_id: string | null; symbol: string | null;
}
export interface Snapshot {
  as_of: string; source: string; floor_usd: number;
  protocols: Protocol[]; watchlist: string[];
}

export function parseSnapshot(text: string): Snapshot {
  const s = JSON.parse(text) as Snapshot;
  if (!Array.isArray(s.protocols) || !Array.isArray(s.watchlist)) throw new Error('bad snapshot');
  return s;
}

const EXCLUDED_CATS = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking',
  'Liquid Restaking', 'Restaked BTC', 'CEX']);
const EXCHANGES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/** Eligible = records no token and is not a wrapped/staked/bridged product
 *  of one that trades (same spirit as the house watchlist rule, applied to
 *  the whole snapshot so the board is not capped at the $50M floor). */
export function isEligible(p: Protocol): boolean {
  if (p.gecko_id !== null || p.symbol !== null) return false;
  if (p.category !== null && EXCLUDED_CATS.has(p.category)) return false;
  if (/\b(wrapped|staked|staking)\b/i.test(p.name)) return false;
  if (/\s[vV]?\d+(\.\d+)?$/.test(p.name)) return false;
  if (EXCHANGES.some((e) => p.name.startsWith(e))) return false;
  return true;
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
function quantile(sorted: number[], q: number): number {
  if (!sorted.length) return NaN;
  const i = clamp(q, 0, 1) * (sorted.length - 1);
  const lo = Math.floor(i), hi = Math.ceil(i);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (i - lo);
}
const median = (v: number[]) => quantile([...v].sort((a, b) => a - b), 0.5);

export interface CatStat {
  category: string; live: number; pre: number; cadence: number;
  mult_p25: number; mult_med: number; mult_p75: number; shrunk_med: number;
}

export interface Row {
  slug: string; name: string; rank: number; implied_value_usd: number;
  farm_steps: string[];
  category: string; chains: string[]; tvl_usd: number; change_7d: number | null;
  listed_at: string | null; age_years: number | null; watchlist: boolean;
  multiple: number; mult_n: number; momentum_adj: number; age_adj: number; breadth_adj: number;
  bear_usd: number; bull_usd: number;
  readiness: number; window: string; window_label: string;
  readiness_parts: { age: number; scale: number; momentum: number; cadence: number; breadth: number };
  triggers: string[]; tornado: { label: string; low: number; high: number }[];
  confidence: string; action: string;
}

export const WINDOWS = [
  { id: 'w0', label: 'Window A · farm now', hint: 'readiness ≥ 68 — mature, large, category already tokenising' },
  { id: 'w1', label: 'Window B · build position', hint: 'readiness 54–68 — position over the next quarters' },
  { id: 'w2', label: 'Window C · watch & seed', hint: 'readiness 40–54 — small seed, revisit on triggers' },
  { id: 'w3', label: 'Window D · dormant-watch', hint: 'readiness < 40 — too young, shrinking, or category rarely tokenises' },
];

function ageYears(p: Protocol, asOf: string): number | null {
  if (!p.listed_at) return null;
  const ms = Date.parse(asOf) - Date.parse(p.listed_at);
  return Number.isFinite(ms) ? Math.max(0, ms / (365.25 * 864e5)) : null;
}

/** Category cadence + comparable multiples from protocols whose token trades. */
export function categoryStats(snap: Snapshot): Map<string, CatStat> {
  const liveByCat = new Map<string, number[]>();
  const preByCat = new Map<string, number>();
  const allMult: number[] = [];
  for (const p of snap.protocols) {
    const cat = p.category ?? 'Uncategorised';
    if (p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && (p.gecko_id || p.symbol)) {
      const m = clamp(p.mcap_usd / p.tvl_usd, 0.001, 20);
      if (!liveByCat.has(cat)) liveByCat.set(cat, []);
      liveByCat.get(cat)!.push(m); allMult.push(m);
    }
    if (isEligible(p)) preByCat.set(cat, (preByCat.get(cat) ?? 0) + 1);
  }
  const globalMed = median(allMult);
  const out = new Map<string, CatStat>();
  for (const cat of new Set([...liveByCat.keys(), ...preByCat.keys()])) {
    const v = [...(liveByCat.get(cat) ?? [])].sort((a, b) => a - b);
    const live = v.length, pre = preByCat.get(cat) ?? 0;
    // Shrink thin categories toward the global median: weight n/(n+4).
    const w = live / (live + 4);
    const shrunk = live ? Math.exp(w * Math.log(median(v)) + (1 - w) * Math.log(globalMed)) : globalMed;
    out.set(cat, {
      category: cat, live, pre,
      cadence: live + pre ? live / (live + pre) : 0,
      mult_p25: live ? quantile(v, 0.25) : globalMed * 0.45,
      mult_med: live ? median(v) : globalMed,
      mult_p75: live ? quantile(v, 0.75) : globalMed * 2.1,
      shrunk_med: clamp(shrunk, 0.02, 1.6),
    });
  }
  return out;
}

const FARM: Record<string, [string, string]> = {
  'Risk Curators': ['deposit into its highest-TVL curated vault', 'keep the position through at least two vault rebalances'],
  'Onchain Capital Allocator': ['allocate to a flagship strategy vault', 'add a second strategy so activity is not single-vault'],
  'Dexs': ['provide liquidity in a top-5 pool by TVL', 'route a few swaps through the aggregator weekly'],
  'Lending': ['supply a blue-chip asset and borrow a small amount against it', 'keep utilisation healthy; never let health factor drop near 1'],
  'Yield': ['stake into the main yield vault', 'compound rewards back in instead of withdrawing'],
  'Yield Aggregator': ['deposit into an auto-compounding vault', 'spread across two vaults/chains if offered'],
  'RWA': ['buy/hold the tokenised asset the protocol issues', 'complete any KYC early — RWA gates are slow'],
  'Basis Trading': ['open the delta-neutral basis position the product is built around', 'size small: basis trades unwind fast in stress'],
  'Derivatives': ['trade small size on the main market weekly', 'provide margin liquidity if the venue rewards it'],
  'CDP': ['mint a modest amount of its stablecoin against collateral', 'keep collateral ratio comfortably above liquidation'],
  'Restaking': ['restake through its operator set', 'diversify operators; note slashing terms before sizing up'],
  'Prediction Market': ['trade several markets, not one event', 'provide liquidity on both sides where rewarded'],
  'Chain': ['bridge a small amount and transact weekly', 'use 3+ native apps so activity looks like a user, not a bot'],
};
const farmFor = (cat: string) => FARM[cat] ?? ['use the core product with real size, not dust', 'return weekly so activity spans multiple epochs'];

function farmSteps(p: Protocol, cat: string, window: string): string[] {
  const [core, second] = farmFor(cat);
  const tier = p.tvl_usd >= 2e8 ? '$500–$2,000' : p.tvl_usd >= 5e7 ? '$250–$1,000' : p.tvl_usd >= 2e7 ? '$100–$500' : '$50–$250';
  const chain = p.chains[0] ?? 'its main chain';
  const cadence = window === 'w0' ? 'Start this week and hold 8–12 weeks; window-A names reward early, sustained use.'
    : window === 'w1' ? 'Build over 4–8 weeks and hold a quarter; add on TVL dips, not spikes.'
    : window === 'w2' ? 'Seed small now, then only add if a trigger below fires; review monthly.'
    : 'Do not chase yet: keep a dust position only if gas is cheap, and wait for a trigger.';
  return [
    `Set up a fresh wallet on ${chain} and fund it with ${tier} plus gas for ~20 transactions (about $5–$40 depending on chain).`,
    `Core action: ${core} on ${p.name}; screenshot/record the position size and date for your own ledger.`,
    `Second surface: ${second} — breadth of use usually counts more than one large deposit.`,
    cadence,
    `Risk check before sizing up: verify the official app/domain, read withdrawal terms, and cap exposure at what you can afford to lose entirely.`,
    `Exit/claim readiness: keep the wallet active monthly, watch ${p.name} announcements, and be ready to claim within days if a token is ever announced.`,
  ];
}

function triggersFor(p: Protocol, cat: CatStat, age: number | null, readiness: number): string[] {
  const t: string[] = [];
  const ch = p.change_7d;
  if (ch !== null && ch < -8) t.push(`Upgrade if 7-day TVL change recovers above −2% (now ${ch.toFixed(1)}%): momentum is the current drag.`);
  else if (ch !== null && ch > 12) t.push(`Downgrade if growth cools below 0% for two straight weeks (now +${ch.toFixed(1)}%): parabolic TVL rarely holds.`);
  else t.push(`Upgrade if 7-day TVL growth sustains above +5% (now ${ch === null ? 'unreported' : ch.toFixed(1) + '%'}) without incentives ending.`);
  if (age !== null && age < 0.75) t.push(`Too young to judge (listed ${age.toFixed(1)}y ago): re-score after it survives a full market drawdown.`);
  else if (age !== null && age > 4) t.push(`Long tokenless run (${age.toFixed(1)}y): any governance/foundation signal moves this up a window immediately.`);
  else t.push(`Age ${age === null ? 'unknown — listed_at missing, treat readiness as provisional' : age.toFixed(1) + 'y'} is in the typical pre-launch band; a foundation or points programme would confirm it.`);
  if (cat.live === 0) t.push(`No live-token comparable in ${cat.category}: valuation uses the global multiple — first category launch re-prices this row.`);
  else if (cat.cadence >= 0.4) t.push(`${cat.category} already tokenises often (${cat.live} live vs ${cat.pre} pre-token): a peer launch is a strong tell.`);
  else t.push(`${cat.category} rarely tokenises (${cat.live} live vs ${cat.pre} pre-token): require a protocol-specific signal before sizing up.`);
  if (p.chains.length === 1) t.push(`Single-chain (${p.chains[0]}): expansion to a second chain would lift breadth and readiness.`);
  if (readiness >= 68) t.push(`Already window A: the trigger that matters is negative — TVL halving or team silence for a quarter demotes it.`);
  return t.slice(0, 4);
}

export function buildRadar(snap: Snapshot) {
  const stats = categoryStats(snap);
  const watch = new Set(snap.watchlist);
  const eligible = snap.protocols.filter(isEligible);
  const rows: Row[] = eligible.map((p) => {
    const catName = p.category ?? 'Uncategorised';
    const cat = stats.get(catName)!;
    const age = ageYears(p, snap.as_of);
    const ch = p.change_7d === null ? 0 : clamp(p.change_7d, -35, 35);
    const momentumAdj = 1 + 0.006 * ch;                       // ±21% max
    const ageAdj = age === null ? 1 : 0.86 + 0.30 * (1 - Math.exp(-age / 2.2));
    const breadthAdj = 1 + 0.025 * Math.log2(Math.max(1, p.chains.length));
    const base = p.tvl_usd * cat.shrunk_med * momentumAdj * ageAdj * breadthAdj;
    // Scenario multiples are the category's p25/p75 *relative* to its median,
    // applied to the shrunk multiple — so bear < base < bull even when a
    // category has a single live comparable.
    const bearMult = cat.shrunk_med * clamp(cat.mult_p25 / Math.max(cat.mult_med, 1e-9), 0.22, 0.78);
    const bullMult = cat.shrunk_med * clamp(cat.mult_p75 / Math.max(cat.mult_med, 1e-9), 1.3, 3.2);
    const bear = p.tvl_usd * bearMult * (1 + 0.006 * Math.min(ch, 0)) * 0.95;
    const bull = p.tvl_usd * bullMult * (1 + 0.006 * Math.max(ch, 0)) * ageAdj * breadthAdj;

    // Readiness parts, each 0..1, weights sum to 1.
    const agePart = age === null ? 0.45 : Math.exp(-((Math.log(age + 0.15) - Math.log(2.4)) ** 2) / (2 * 0.95 ** 2));
    const scalePart = clamp((Math.log10(Math.max(p.tvl_usd, 1)) - 6.7) / 2.6, 0, 1);
    const momPart = clamp(0.5 + ch / 45, 0, 1) * (ch > 25 ? 0.82 : 1); // parabolic = suspect
    const cadPart = clamp(cat.cadence * 1.5, 0, 1);
    const breadthPart = clamp(Math.log2(Math.max(1, p.chains.length)) / 4, 0, 1);
    const readiness = Math.round(100 * (0.30 * agePart + 0.26 * scalePart + 0.18 * momPart + 0.16 * cadPart + 0.10 * breadthPart));
    const window = readiness >= 68 ? 'w0' : readiness >= 54 ? 'w1' : readiness >= 40 ? 'w2' : 'w3';

    const tornado = [
      { label: 'Category multiple p25→p75', low: bear, high: bull },
      { label: 'TVL −20% / +20%', low: base * 0.8, high: base * 1.2 },
      { label: 'Momentum −15pp / +15pp', low: base * (1 - 0.09), high: base * (1 + 0.09) },
      { label: 'Age premium removed / full', low: base / ageAdj * 0.86, high: base / ageAdj * 1.16 },
    ].map((x) => ({ label: x.label, low: Math.round(x.low), high: Math.round(x.high) }));

    return {
      slug: p.slug, name: p.name, rank: 0,
      implied_value_usd: Math.max(1, Math.round(base)),
      farm_steps: farmSteps(p, catName, window),
      category: catName, chains: p.chains, tvl_usd: p.tvl_usd,
      change_7d: p.change_7d, listed_at: p.listed_at,
      age_years: age === null ? null : Math.round(age * 100) / 100,
      watchlist: watch.has(p.slug),
      multiple: Math.round(cat.shrunk_med * 1000) / 1000, mult_n: cat.live,
      momentum_adj: Math.round(momentumAdj * 1000) / 1000,
      age_adj: Math.round(ageAdj * 1000) / 1000,
      breadth_adj: Math.round(breadthAdj * 1000) / 1000,
      bear_usd: Math.max(1, Math.round(bear)), bull_usd: Math.max(1, Math.round(bull)),
      readiness, window,
      window_label: WINDOWS.find((w) => w.id === window)!.label,
      readiness_parts: {
        age: Math.round(agePart * 100), scale: Math.round(scalePart * 100),
        momentum: Math.round(momPart * 100), cadence: Math.round(cadPart * 100),
        breadth: Math.round(breadthPart * 100),
      },
      triggers: triggersFor(p, cat, age, readiness),
      tornado,
      confidence: cat.live >= 6 && age !== null ? 'High' : cat.live >= 2 ? 'Medium' : 'Low — thin comparables',
      action: window === 'w0' ? 'Farm now: start this week, hold 8–12 weeks, keep claim-ready.'
        : window === 'w1' ? 'Build position over 4–8 weeks; add on dips, review monthly.'
        : window === 'w2' ? 'Seed small now; only add when a trigger fires.'
        : 'Wait: dust only if gas is cheap; revisit on a trigger, not on hope.',
    };
  });
  rows.sort((a, b) => b.implied_value_usd - a.implied_value_usd || a.slug.localeCompare(b.slug));
  rows.forEach((r, i) => { r.rank = i + 1; });

  const live = snap.protocols.filter((p) => p.gecko_id || p.symbol);
  const cats = [...stats.values()].filter((c) => c.pre > 0)
    .sort((a, b) => b.cadence - a.cadence || b.pre - a.pre);
  const radar = {
    as_of: snap.as_of, source: snap.source, floor_usd: snap.floor_usd,
    total_protocols: snap.protocols.length, watchlist_size: snap.watchlist.length,
    eligible_size: eligible.length, live_size: live.length,
    windows: WINDOWS.map((w) => ({
      ...w,
      count: rows.filter((r) => r.window === w.id).length,
      implied: rows.filter((r) => r.window === w.id).reduce((s, r) => s + r.implied_value_usd, 0),
      watch: rows.filter((r) => r.window === w.id && r.watchlist).length,
    })),
    categories: cats.map((c) => ({
      category: c.category, live: c.live, pre: c.pre,
      cadence: Math.round(c.cadence * 100), mult_med: Math.round(c.shrunk_med * 1000) / 1000,
    })),
    rows,
  };
  const board = rows.map((r) => ({
    slug: r.slug, name: r.name, rank: r.rank,
    implied_value_usd: r.implied_value_usd, farm_steps: r.farm_steps,
  }));
  return { board, radar };
}

export function boardIssue(board: { slug: string; rank: number; implied_value_usd: number; farm_steps: string[] }[],
  snap: Snapshot): string | null {
  if (board.length < 100) return `only ${board.length} rows`;
  const slugs = new Set(snap.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  for (const r of board) {
    if (!slugs.has(r.slug)) return `invented slug ${r.slug}`;
    if (seen.has(r.slug)) return `duplicate ${r.slug}`;
    seen.add(r.slug);
    if (!(r.implied_value_usd > 0)) return `bad value ${r.slug}`;
    if (r.farm_steps.length < 3 || r.farm_steps.some((s) => s.trim().length < 20 || s.trim().length > 600))
      return `bad farm steps ${r.slug}`;
  }
  for (const w of snap.watchlist) if (!seen.has(w)) return `watchlist missing ${w}`;
  const byRank = [...board].sort((a, b) => a.rank - b.rank);
  for (let i = 0; i < byRank.length; i++) {
    if (byRank[i]!.rank !== i + 1) return 'ranks not 1..N';
    if (i && byRank[i]!.implied_value_usd > byRank[i - 1]!.implied_value_usd) return 'value rises with rank';
  }
  return null;
}

export function dataScript(radar: unknown): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
