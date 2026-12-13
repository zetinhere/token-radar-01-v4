'use strict';
const R = window.RADAR;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function usd(v) {
  if (v >= 1e9) return '$' + (v / 1e9).toFixed(2) + 'B';
  if (v >= 1e6) return '$' + (v / 1e6).toFixed(1) + 'M';
  if (v >= 1e3) return '$' + (v / 1e3).toFixed(0) + 'k';
  return '$' + Math.round(v);
}
const pct = (v) => v === null ? '—' : (v > 0 ? '+' : '') + v.toFixed(1) + '%';
const state = { q: '', window: '', cat: '', watch: false, sort: 'rank' };

$('meta').innerHTML = 'Snapshot <b>' + esc(R.as_of) + '</b> · DefiLlama via make.fun<br>' +
  esc(R.total_protocols) + ' protocols scanned · floor ' + usd(R.floor_usd);
const totalImplied = R.rows.reduce((s, r) => s + r.implied_value_usd, 0);
$('kpis').innerHTML = [
  [R.eligible_size, 'eligible pre-token protocols ranked'],
  [R.watchlist_size + ' / ' + R.watchlist_size, 'house watchlist covered'],
  [usd(totalImplied), 'aggregate implied value (base case)'],
  [R.windows[0].count, 'window A — farm now'],
  [R.live_size, 'live-token protocols set aside as comparables'],
].map(([v, l]) => '<div class="kpi"><div class="v">' + v + '</div><div class="l">' + l + '</div></div>').join('');

const maxWinImplied = Math.max(...R.windows.map((w) => w.implied));
$('timeline').innerHTML = R.windows.map((w) =>
  '<div class="win ' + w.id + '" data-window="' + w.id + '" title="Filter to this window">' +
  '<h3>' + esc(w.label) + '</h3><div class="hint">' + esc(w.hint) + '</div>' +
  '<div class="big">' + w.count + '</div><div class="sub">protocols · ' + w.watch +
  ' watchlist · ' + usd(w.implied) + ' implied</div>' +
  '<div class="bar"><i style="width:' + Math.round(100 * w.implied / maxWinImplied) + '%"></i></div></div>'
).join('');

$('cadence').innerHTML = R.categories.slice(0, 12).map((c) =>
  '<div class="cat" data-cat="' + esc(c.category) + '" title="Filter to this category">' +
  '<div class="n">' + esc(c.category) + '</div>' +
  '<div class="bar"><i style="width:' + c.cadence + '%"></i></div>' +
  '<div class="d">' + c.cadence + '% already tokenised · ' + c.live + ' live / ' + c.pre +
  ' pre-token · multiple ×' + c.mult_med + '</div></div>'
).join('');

$('fwindow').innerHTML = '<option value="">All windows</option>' +
  R.windows.map((w) => '<option value="' + w.id + '">' + esc(w.label) + ' (' + w.count + ')</option>').join('');
const cats = [...new Set(R.rows.map((r) => r.category))].sort();
$('fcat').innerHTML = '<option value="">All categories</option>' +
  cats.map((c) => '<option>' + esc(c) + '</option>').join('');

function filtered() {
  const q = state.q.trim().toLowerCase();
  let rows = R.rows.filter((r) =>
    (!state.window || r.window === state.window) &&
    (!state.cat || r.category === state.cat) &&
    (!state.watch || r.watchlist) &&
    (!q || (r.name + ' ' + r.category + ' ' + r.chains.join(' ')).toLowerCase().includes(q)));
  const key = { rank: (r) => r.rank, readiness: (r) => -r.readiness, tvl: (r) => -r.tvl_usd,
    change: (r) => -(r.change_7d ?? -999), bull: (r) => -r.bull_usd }[state.sort];
  return rows.sort((a, b) => key(a) - key(b) || a.rank - b.rank);
}

function bandCell(r) {
  const lo = Math.log10(Math.max(r.bear_usd, 1)), hi = Math.log10(Math.max(r.bull_usd, 2));
  const mid = Math.log10(Math.max(r.implied_value_usd, 1));
  const span = Math.max(hi - lo, 0.01);
  return '<div class="band" title="Bear ' + usd(r.bear_usd) + ' · Base ' + usd(r.implied_value_usd) +
    ' · Bull ' + usd(r.bull_usd) + '"><i style="left:0;width:100%"></i>' +
    '<b style="left:' + Math.round(100 * (mid - lo) / span) + '%"></b></div>' +
    '<div class="psub">' + usd(r.bear_usd) + ' – ' + usd(r.bull_usd) + '</div>';
}

function render() {
  const rows = filtered();
  $('count').textContent = rows.length + ' of ' + R.rows.length + ' protocols';
  document.querySelectorAll('.win').forEach((el) =>
    el.classList.toggle('active', el.dataset.window === state.window));
  $('tbody').innerHTML = rows.map((r) =>
    '<tr data-slug="' + esc(r.slug) + '">' +
    '<td>' + r.rank + '</td>' +
    '<td><span class="pname">' + esc(r.name) + '</span>' +
      (r.watchlist ? ' <span class="star" title="House watchlist">★</span>' : '') +
      '<div class="psub">' + esc(r.category) + ' · ' + esc(r.chains.slice(0, 3).join(', ')) +
      (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') + '</div></td>' +
    '<td><span class="badge b-' + r.window + '">' + esc(r.window_label.split('·')[0].trim()) + '</span></td>' +
    '<td class="num"><b>' + usd(r.implied_value_usd) + '</b></td>' +
    '<td>' + bandCell(r) + '</td>' +
    '<td class="num">' + usd(r.tvl_usd) + '</td>' +
    '<td class="num ' + (r.change_7d > 0 ? 'pos' : r.change_7d < 0 ? 'neg' : '') + '">' + pct(r.change_7d) + '</td>' +
    '<td class="num">' + (r.age_years === null ? '?' : r.age_years.toFixed(1) + 'y') + '</td>' +
    '<td><div class="rbar"><span class="track"><i style="width:' + r.readiness + '%"></i></span>' + r.readiness + '</div></td>' +
    '<td>›</td></tr>'
  ).join('') || '<tr><td colspan="10">No protocols match — clear a filter.</td></tr>';
}

function openDetail(slug) {
  const r = R.rows.find((x) => x.slug === slug);
  if (!r) return;
  const parts = [['Age band', r.readiness_parts.age, '30%'], ['TVL scale', r.readiness_parts.scale, '26%'],
    ['Momentum', r.readiness_parts.momentum, '18%'], ['Category cadence', r.readiness_parts.cadence, '16%'],
    ['Chain breadth', r.readiness_parts.breadth, '10%']];
  const tMax = Math.max(...r.tornado.map((t) => t.high));
  const tMin = Math.min(...r.tornado.map((t) => t.low));
  const log = (v) => 100 * (Math.log10(Math.max(v, 1)) - Math.log10(tMin)) /
    Math.max(Math.log10(tMax) - Math.log10(tMin), 0.01);
  $('drawer').innerHTML =
    '<button class="close" id="closeBtn" aria-label="Close">×</button>' +
    '<span class="badge b-' + r.window + '">' + esc(r.window_label) + '</span>' +
    '<h2>' + esc(r.name) + (r.watchlist ? ' <span class="star">★</span>' : '') + '</h2>' +
    '<div class="sub">Rank #' + r.rank + ' · ' + esc(r.category) + ' · ' + esc(r.chains.join(', ')) +
    ' · listed ' + esc(r.listed_at ?? 'unknown') + ' · confidence ' + esc(r.confidence) + '</div>' +
    '<div class="grid2">' +
    [['Implied value (base)', usd(r.implied_value_usd)], ['Bear – Bull', usd(r.bear_usd) + ' – ' + usd(r.bull_usd)],
     ['TVL', usd(r.tvl_usd) + ' (' + pct(r.change_7d) + ' 7d)'], ['Readiness', r.readiness + ' / 100']]
      .map(([l, v]) => '<div class="stat"><div class="v">' + v + '</div><div class="l">' + l + '</div></div>').join('') +
    '</div>' +
    '<h3>Valuation, line by line</h3><div class="formula">TVL ' + usd(r.tvl_usd) +
    ' × category multiple ' + r.multiple + ' (' + r.mult_n + ' live peers, shrunk)\n' +
    '× momentum ' + r.momentum_adj + ' × age ' + r.age_adj + ' × breadth ' + r.breadth_adj +
    '\n= ' + usd(r.implied_value_usd) + ' base · bear ' + usd(r.bear_usd) + ' · bull ' + usd(r.bull_usd) + '</div>' +
    '<h3>What moves the number (tornado)</h3>' +
    r.tornado.map((t) => '<div class="torn"><div class="lab"><span>' + esc(t.label) + '</span><span>' +
      usd(t.low) + ' – ' + usd(t.high) + '</span></div><div class="track">' +
      '<i style="left:' + log(t.low) + '%;width:' + Math.max(log(t.high) - log(t.low), 1) + '%"></i>' +
      '<b style="left:' + log(r.implied_value_usd) + '%"></b></div></div>').join('') +
    '<h3>Readiness breakdown</h3>' +
    parts.map(([l, v, w]) => '<div class="part"><span>' + l + ' (' + w + ')</span>' +
      '<span class="track"><i style="width:' + v + '%"></i></span><span>' + v + '</span></div>').join('') +
    '<h3>What would change my mind</h3><ul class="trig">' +
    r.triggers.map((t) => '<li>' + esc(t) + '</li>').join('') + '</ul>' +
    '<h3>Farm plan</h3><p><b>' + esc(r.action) + '</b></p><ol class="steps">' +
    r.farm_steps.map((s) => '<li>' + esc(s) + '</li>').join('') + '</ol>' +
    '<p class="note">Records no token in the snapshot — that is not proof none exists. Verify the official app before depositing; farming can lose money.</p>';
  $('drawer').hidden = false; $('scrim').hidden = false;
  $('closeBtn').onclick = closeDetail;
}
function closeDetail() { $('drawer').hidden = true; $('scrim').hidden = true; }

$('q').oninput = (e) => { state.q = e.target.value; render(); };
$('fwindow').onchange = (e) => { state.window = e.target.value; render(); };
$('fcat').onchange = (e) => { state.cat = e.target.value; render(); };
$('fwatch').onchange = (e) => { state.watch = e.target.checked; render(); };
$('sort').onchange = (e) => { state.sort = e.target.value; render(); };
$('timeline').onclick = (e) => {
  const el = e.target.closest('.win'); if (!el) return;
  state.window = state.window === el.dataset.window ? '' : el.dataset.window;
  $('fwindow').value = state.window; render();
  document.querySelector('.board-panel').scrollIntoView({ behavior: 'smooth' });
};
$('cadence').onclick = (e) => {
  const el = e.target.closest('.cat'); if (!el) return;
  state.cat = state.cat === el.dataset.cat ? '' : el.dataset.cat;
  $('fcat').value = state.cat; render();
};
$('tbody').onclick = (e) => {
  const tr = e.target.closest('tr[data-slug]');
  if (tr) openDetail(tr.dataset.slug);
};
$('scrim').onclick = closeDetail;
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDetail(); });

$('footer').textContent = 'Built from the sealed snapshot dated ' + R.as_of +
  ' (' + R.source + '). Implied values and readiness are this entry’s model, not make.fun’s, ' +
  'and not financial advice. A protocol “records no token” in DefiLlama data; it may still have one.';
render();

// Deep links for screenshots / sharing: ?window=w0  ?cat=Dexs  ?open=<slug>  ?watch=1
const params = new URLSearchParams(location.search);
if (params.get('window')) { state.window = params.get('window'); $('fwindow').value = state.window; }
if (params.get('cat')) { state.cat = params.get('cat'); $('fcat').value = state.cat; }
if (params.get('watch')) { state.watch = true; $('fwatch').checked = true; }
if (params.get('sort')) { state.sort = params.get('sort'); $('sort').value = state.sort; }
render();
if (params.get('open')) openDetail(params.get('open'));
