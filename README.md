# Launch-Window Radar (token-radar-01, variant 4)

A timing-first token launch radar: all 197 eligible pre-token protocols from
the sealed snapshot (house watchlist 40/40 included), each ranked by implied
value and placed in a farming window (A farm now / B build / C seed / D wait)
by a transparent readiness score.

- Implied value = TVL × category multiple (median mcap/TVL of live-token
  peers, shrunk toward the global median by n/(n+4)) × momentum × age × breadth.
- Bear/bull scenarios use the category multiple's p25/p75 relative to median.
- Readiness = 30% age-band fit + 26% TVL scale + 18% momentum (parabolic
  penalised) + 16% category cadence + 10% chain breadth. It ranks farming
  urgency; it does not predict a launch or its date.
- Each protocol detail shows the valuation line by line, a sensitivity
  tornado, readiness breakdown, "what would change my mind" triggers, and a
  concrete farm plan with size tiers and time horizons.

Run: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>`
then open `out/dashboard/index.html` (offline, no network, no CDN).
Deep links: `?window=w0`, `?cat=Dexs`, `?watch=1`, `?sort=readiness`, `?open=<slug>`.
