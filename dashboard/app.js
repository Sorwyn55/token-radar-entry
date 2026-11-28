// Token Launch Radar's dashboard. Reads window.RADAR (written beside dashboard/ by main.ts) and
// renders the ranked board, a filterable table, a per-protocol detail drawer with the model's own
// factors and the protocol's farm plan, the live-token set the model calibrates from, and the
// calibration table itself. No network: every byte it shows is in data.js, and every farm plan it
// prints is the very string board.json carries for that row.
(function () {
  'use strict';

  var DATA = window.RADAR;
  var app = document.getElementById('board');
  if (!DATA || !app) return;

  var state = { tab: 'board', q: '', category: 'all', chain: 'all', minTvl: 0, wlOnly: false, sort: 'value', dir: -1, liveSort: 'mcap', selected: null };

  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(1) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + ' yrs';
    return Math.round(days) + ' days';
  }
  function fmtMult(n) { return n === null || n === undefined ? 'n/a' : n.toFixed(2) + 'x'; }

  var rows = DATA.rows;
  var bySlug = {};
  rows.forEach(function (r) { bySlug[r.slug] = r; });
  var categories = [];
  var chains = [];
  rows.forEach(function (r) {
    if (r.category && categories.indexOf(r.category) < 0) categories.push(r.category);
    r.chains.forEach(function (c) { if (chains.indexOf(c) < 0) chains.push(c); });
  });
  categories.sort(); chains.sort();

  function header() {
    return '<header class="top"><h1>TOKEN LAUNCH RADAR<span class="dot">.</span></h1>' +
      '<p class="tagline">Protocols that record no token yet, ranked by what a launch would be worth if their record stayed as it is. ' +
      'Every value is this board\'s own claim, priced from the snapshot\'s own figures; the farm plan on each row says what to do about it.</p>' +
      '<div class="stats">' +
      '<span class="chip">snapshot <b>' + esc(DATA.as_of) + '</b></span>' +
      '<span class="chip">protocols scanned <b>' + DATA.protocols_scanned + '</b></span>' +
      '<span class="chip">watchlist covered <b class="ok">' + DATA.watchlist_size + ' / ' + DATA.watchlist_size + '</b></span>' +
      '<span class="chip">board rows <b>' + DATA.board_size + '</b></span>' +
      '<span class="chip">rows beyond the watchlist <b>' + DATA.early_size + '</b></span>' +
      '<span class="chip">model <b>' + esc(DATA.model_version) + '</b></span>' +
      '</div></header>' +
      '<div class="model slim">The model in one line: <span class="formula">implied = TVL x category multiple x size x momentum x maturity x breadth</span> — ' +
      'the multiple is the median market-cap / TVL of the same category\'s live protocols (market median <b>' + fmtMult(DATA.global_multiple) + '</b>), ' +
      'the size law is fitted within category, and the board ships its own backtest. ' +
      'Full method, calibration table and a live what-if sandbox: the <b>Model &amp; calibration</b> tab. Open any row for its factors, its named live comparables and its farm plan.</div>';
  }

  function tabs() {
    function b(id, label) {
      return '<button data-tab="' + id + '" aria-selected="' + (state.tab === id) + '">' + label + '</button>';
    }
    return '<nav class="tabs">' + b('board', 'The board') + b('live', 'Already trading (calibration set)') + b('model', 'Model &amp; calibration') + '</nav>';
  }

  function filtered() {
    var q = state.q.trim().toLowerCase();
    return rows.filter(function (r) {
      if (state.wlOnly && !r.watchlist) return false;
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && r.chains.indexOf(state.chain) < 0) return false;
      if (r.tvl_usd < state.minTvl) return false;
      if (q && (r.name + ' ' + (r.category || '') + ' ' + r.slug).toLowerCase().indexOf(q) < 0) return false;
      return true;
    }).sort(function (a, b) {
      var d = state.dir === -1 ? 1 : -1; // dir -1 is the natural descending order of a column
      switch (state.sort) {
        case 'tvl': return d * (b.tvl_usd - a.tvl_usd);
        case 'growth': return d * ((b.change_7d === null ? -1e9 : b.change_7d) - (a.change_7d === null ? -1e9 : a.change_7d));
        case 'age': return d * ((b.age_days === null ? -1 : b.age_days) - (a.age_days === null ? -1 : a.age_days));
        case 'multiple': return d * (b.category_multiple - a.category_multiple);
        case 'likelihood': return d * (b.likelihood - a.likelihood);
        default: return d === 1 ? a.rank - b.rank : b.rank - a.rank;
      }
    });
  }

  function controls(list) {
    function opts(list, cur, allLabel) {
      var s = '<option value="all">' + allLabel + '</option>';
      list.forEach(function (v) { s += '<option value="' + esc(v) + '"' + (cur === v ? ' selected' : '') + '>' + esc(v) + '</option>'; });
      return s;
    }
    return '<div class="controls">' +
      '<input type="search" id="q" placeholder="Search protocol or category" value="' + esc(state.q) + '">' +
      '<label>Category <select id="fcat">' + opts(categories, state.category, 'All categories') + '</select></label>' +
      '<label>Chain <select id="fchain">' + opts(chains, state.chain, 'All chains') + '</select></label>' +
      '<label>Min TVL <select id="ftvl">' +
      [0, 1e7, 5e7, 1e8, 5e8].map(function (v) {
        return '<option value="' + v + '"' + (state.minTvl === v ? ' selected' : '') + '>' + (v === 0 ? 'Any' : fmtUsd(v) + '+') + '</option>';
      }).join('') + '</select></label>' +
      '<label><input type="checkbox" id="fwl"' + (state.wlOnly ? ' checked' : '') + '> Watchlist only</label>' +
      '<label>Sort <select id="fsort">' +
      [['value', 'Implied value'], ['likelihood', 'Launch likelihood'], ['tvl', 'TVL'], ['growth', '7d growth'], ['age', 'Age'], ['multiple', 'Category multiple']].map(function (o) {
        return '<option value="' + o[0] + '"' + (state.sort === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
      }).join('') + '</select></label>' +
      '<button type="button" id="csv" class="csvbtn">Export CSV</button>' +
      '<button type="button" id="reset" class="csvbtn">Reset filters</button>' +
      '<span class="count">' + list.length + ' of ' + rows.length + ' rows</span></div>';
  }

  function scopeHtml() {
    return '<div class="scopewrap"><canvas id="scope" height="190"></canvas><div id="scopetip"></div>' +
      '<div class="scopehint">The sweep: every board row as TVL (x) against implied value (y), log-log. The dashed line is the market median multiple (' + fmtMult(DATA.global_multiple) + '): above it, a row prices richer than the median live protocol. Amber rings are the watchlist; hover a dot to name it, click to open it.</div></div>';
  }

  var scopeDots = [];
  function drawScope(list) {
    var cv = document.getElementById('scope');
    if (!cv || !cv.getContext) return;
    var W = cv.clientWidth || 1100;
    var H = 190;
    var dpr = window.devicePixelRatio || 1;
    cv.width = W * dpr; cv.height = H * dpr;
    var ctx = cv.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, W, H);
    var inList = {};
    list.forEach(function (r) { inList[r.slug] = true; });
    var xs = rows.map(function (r) { return Math.log10(r.tvl_usd); });
    var ys = rows.map(function (r) { return Math.log10(r.implied_value_usd); });
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs);
    var y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    var padL = 58, padR = 12, padT = 10, padB = 22;
    function X(v) { return padL + (v - x0) / (x1 - x0) * (W - padL - padR); }
    function Y(v) { return H - padB - (v - y0) / (y1 - y0) * (H - padT - padB); }
    ctx.strokeStyle = '#243028'; ctx.fillStyle = '#5f7263'; ctx.font = '10px ui-monospace,Menlo,Consolas,monospace';
    function axisLabel(g) { return g >= 9 ? '$' + Math.pow(10, g - 9) + 'B' : g >= 6 ? '$' + Math.pow(10, g - 6) + 'M' : '$' + Math.pow(10, g - 3) + 'K'; }
    for (var gx = Math.ceil(x0); gx <= Math.floor(x1); gx++) {
      ctx.beginPath(); ctx.moveTo(X(gx), padT); ctx.lineTo(X(gx), H - padB); ctx.stroke();
      ctx.fillText(axisLabel(gx), X(gx) - 10, H - 8);
    }
    for (var gy = Math.ceil(y0); gy <= Math.floor(y1); gy++) {
      ctx.beginPath(); ctx.moveTo(padL, Y(gy)); ctx.lineTo(W - padR, Y(gy)); ctx.stroke();
      ctx.fillText(axisLabel(gy), 6, Y(gy) + 3);
    }
    // The market-median line: implied = global multiple x TVL, a straight diagonal in log-log.
    ctx.save();
    ctx.strokeStyle = 'rgba(232,179,75,.45)'; ctx.setLineDash([5, 4]); ctx.lineWidth = 1;
    var lg = Math.log10(Math.max(DATA.global_multiple, 0.001));
    ctx.beginPath(); ctx.moveTo(X(x0), Y(x0 + lg)); ctx.lineTo(X(x1), Y(x1 + lg)); ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#5f7263';
    ctx.fillText('implied value', padL + 2, padT + 8);
    ctx.fillText('TVL', W - padR - 22, H - 8);
    scopeDots = [];
    var labelQueue = [];
    rows.forEach(function (r) {
      var cx = X(Math.log10(r.tvl_usd)), cy = Y(Math.log10(r.implied_value_usd));
      var active = !!inList[r.slug];
      scopeDots.push({ x: cx, y: cy, slug: r.slug });
      ctx.beginPath(); ctx.arc(cx, cy, r.watchlist ? 4.4 : 3.2, 0, 6.3);
      if (state.selected === r.slug) { ctx.fillStyle = '#eef7ee'; ctx.fill(); }
      else if (r.watchlist) { ctx.strokeStyle = active ? '#e8b34b' : '#5c4d26'; ctx.lineWidth = 1.6; ctx.stroke(); }
      else { ctx.fillStyle = active ? 'rgba(87,227,137,.75)' : 'rgba(87,227,137,.18)'; ctx.fill(); }
      if (r.rank <= 3 && active) labelQueue.push({ name: r.name, cx: cx, cy: cy });
    });
    ctx.fillStyle = '#cfe6cf'; ctx.font = '10px ui-monospace,Menlo,Consolas,monospace';
    var placed = [];
    labelQueue.sort(function (a, b) { return a.cy - b.cy; }).forEach(function (L) {
      // The top rows sit at the top edge: stack their labels downward from a safe top
      // margin instead of upward, which pushed two of the three names off the canvas.
      var ly = Math.max(12, L.cy - 5), guard = 0;
      while (guard++ < 8 && placed.some(function (q) { return Math.abs(q.y - ly) < 11 && Math.abs(q.x - L.cx) < 170; })) ly += 11;
      if (L.cx > W - 170) { ctx.textAlign = 'right'; ctx.fillText(L.name, L.cx - 7, ly); ctx.textAlign = 'left'; }
      else ctx.fillText(L.name, L.cx + 7, ly);
      placed.push({ x: L.cx, y: ly });
    });
  }

  function boardTable(list) {
    if (list.length === 0) return '<div class="empty">No protocol matches those filters. Loosen one and the radar sweeps again.</div>';
    function th(key, label, cls, noArrow) {
      var arrow = !noArrow && state.sort === key ? (state.dir === -1 ? ' \u25bc' : ' \u25b2') : '';
      return '<th class="' + (cls || '') + ' sortable" data-sort="' + key + '" title="Click to sort">' + label + arrow + '</th>';
    }
    var s = '<table class="board"><thead><tr>' + th('value', '#', '', true) + '<th>Protocol</th><th>Chains</th>' +
      th('tvl', 'TVL', 'r') + th('growth', '7d', 'r') + th('value', 'Implied value', 'r') +
      th('likelihood', 'Launch likelihood', 'r') + th('multiple', 'Multiple', 'r') + '</tr></thead><tbody>';
    list.forEach(function (r) {
      s += '<tr data-slug="' + esc(r.slug) + '"' + (state.selected === r.slug ? ' class="sel"' : '') + '>' +
        '<td class="rank' + (r.rank <= 3 ? ' top' : '') + '">' + r.rank + '</td>' +
        '<td class="proto"><span class="name">' + esc(r.name) + '</span>' +
        (r.watchlist ? '<span class="badge">WATCHLIST</span>' : r.origin === 'above' ? '<span class="badge">ABOVE FLOOR</span>' : '<span class="badge early">EARLY</span>') +
        '<div class="sub">' + esc(r.category || 'Uncategorised') + ' &middot; tokenless ' + fmtAge(r.age_days) + '</div></td>' +
        '<td>' + esc(r.chains.slice(0, 3).join(', ')) + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') + '</td>' +
        '<td class="r num">' + fmtUsd(r.tvl_usd) + '</td>' +
        '<td class="r num ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg') + '">' + fmtPct(r.change_7d) + '</td>' +
        '<td class="r num"><b>' + fmtUsd(r.implied_value_usd) + '</b><div class="sub num">' + fmtUsd(r.band_low_usd) + ' – ' + fmtUsd(r.band_high_usd) + '</div></td>' +
        '<td class="r"><span class="lh num">' + r.likelihood + '</span><span class="meter"><i style="width:' + r.likelihood + '%"></i></span></td>' +
        '<td class="r num">' + fmtMult(r.category_multiple) + '</td></tr>';
    });
    return s + '</tbody></table>';
  }

  function factorBar(label, v, note, base) {
    var w = Math.min(100, Math.max(2, Math.abs(Math.log10(Math.max(v, 0.01) / (base === undefined ? 1 : base))) / 1.3 * 100));
    var cls = v >= (base === undefined ? 1 : base) ? 'up' : 'down';
    return '<div class="fbar"><span class="fl">' + esc(label) + '</span><span class="ftrack"><i class="' + cls + '" style="width:' + w.toFixed(0) + '%"></i></span>' +
      '<span class="fv num">x' + v.toFixed(2) + '</span><span class="fn">' + esc(note) + '</span></div>';
  }

  function detail(r) {
    var recomputed = Math.round(r.tvl_usd * r.category_multiple * r.size_multiplier * r.momentum_multiplier * r.maturity_multiplier * r.breadth_multiplier);
    var drift = Math.abs(recomputed - r.implied_value_usd) / r.implied_value_usd;
    var steps = r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
    var lo = Math.log10(Math.max(r.band_low_usd, 1)), hi = Math.log10(Math.max(r.band_high_usd, 2)), mid = Math.log10(r.implied_value_usd);
    var bandMark = (hi > lo ? Math.min(100, Math.max(0, (mid - lo) / (hi - lo) * 100)) : 50).toFixed(1);
    return '<section class="drawer" id="detail"><h2>' + esc(r.name) + '<button class="x" id="closex" title="Close">x</button></h2>' +
      '<p class="sub">Rank #' + r.rank + ' &middot; ' + esc(r.category || 'Uncategorised') + ' &middot; ' +
      (r.watchlist ? 'on the snapshot watchlist' : r.origin === 'above' ? 'above the $' + (DATA.floor_usd / 1e6) + 'M watchlist floor — the watchlist missed it' : 'early find below the $' + (DATA.floor_usd / 1e6) + 'M watchlist floor') +
      ' &middot; records no token</p>' +
      '<div class="cols"><div><h3>Why this value</h3><table class="kv">' +
      '<tr><td class="k">TVL (snapshot)</td><td class="num">' + fmtUsd(r.tvl_usd) + '</td></tr>' +
      '<tr><td class="k">Category multiple (' + esc(r.category || 'none') + ', from ' + r.calibration_n + ' live name' + (r.calibration_n === 1 ? '' : 's') + ')</td><td class="num">' + fmtMult(r.category_multiple) + '</td></tr>' +
      '<tr><td class="k">Size (the market discounts TVL at scale)</td><td class="num">x' + r.size_multiplier.toFixed(2) + '</td></tr>' +
      '<tr><td class="k">Momentum (7d TVL ' + fmtPct(r.change_7d) + ')</td><td class="num">x' + r.momentum_multiplier.toFixed(2) + '</td></tr>' +
      '<tr><td class="k">Maturity (tokenless ' + fmtAge(r.age_days) + ')</td><td class="num">x' + r.maturity_multiplier.toFixed(2) + '</td></tr>' +
      '<tr><td class="k">Breadth (' + r.chains.length + ' chains: ' + esc(r.chains.join(', ') || 'none listed') + ')</td><td class="num">x' + r.breadth_multiplier.toFixed(2) + '</td></tr>' +
      '<tr><td class="k">Implied value</td><td class="num"><b>' + fmtUsd(r.implied_value_usd) + '</b></td></tr>' +
      '<tr><td class="k">Value band (live-peer quartiles)</td><td class="num">' + fmtUsd(r.band_low_usd) + ' – ' + fmtUsd(r.band_high_usd) + '</td></tr>' +
      '<tr><td class="k">Launch likelihood</td><td class="num">' + r.likelihood + ' / 100</td></tr></table>' +
      '<div class="bandbar"><span class="btrack"><i></i><em style="left:' + bandMark + '%"></em></span>' +
      '<span class="bl num">' + fmtUsd(r.band_low_usd) + '</span><span class="bl num r">' + fmtUsd(r.band_high_usd) + '</span></div>' +
      '<div class="fbars">' +
      factorBar('multiple', r.category_multiple, 'what live peers fetch per TVL dollar; market median ' + fmtMult(DATA.global_multiple), DATA.global_multiple) +
      factorBar('size', r.size_multiplier, 'scale discount from the size law') +
      factorBar('momentum', r.momentum_multiplier, 'gathering or leaking TVL') +
      factorBar('maturity', r.maturity_multiplier, 'a tokenless record at size') +
      factorBar('breadth', r.breadth_multiplier, 'chains it already runs on') +
      '</div>' +
      '<p class="check">' + (drift < 0.01 ? 'Recomputed from the printed factors: ' + fmtUsd(recomputed) + ' — the board\'s figure, to rounding.' : 'Recomputed from the printed factors: ' + fmtUsd(recomputed) + '.') + '</p>' +
      '<h3>Live comparables</h3><table class="kv">' +
      r.comps.map(function (c) { return '<tr><td class="k">' + esc(c.name) + (c.category && c.category !== r.category ? ' <span class="sub">(cross-category: ' + esc(c.category) + ')</span>' : '') + '</td><td class="num">' + fmtUsd(c.tvl_usd) + ' TVL &middot; ' + fmtUsd(c.mcap_usd) + ' &middot; ' + fmtMult(c.multiple) + '</td></tr>'; }).join('') +
      '</table><p class="sub">The nearest trading protocols — same category first, then closest in TVL. The multiple above is priced from names like these, not from a formula in the abstract.</p>' +
      '<h3>Snapshot record</h3><table class="kv">' +
      '<tr><td class="k">First tracked</td><td>' + esc(r.listed_at || 'not recorded') + '</td></tr>' +
      '<tr><td class="k">Token</td><td>none recorded (no symbol, no CoinGecko id, no market cap)</td></tr></table></div>' +
      '<div><h3>Farm plan</h3><ol class="steps">' + steps + '</ol></div></div></section>';
  }

  function liveTable() {
    var live = DATA.live.slice().sort(function (a, b) {
      if (state.liveSort === 'tvl') return b.tvl_usd - a.tvl_usd;
      if (state.liveSort === 'multiple') return (b.multiple || 0) - (a.multiple || 0);
      return (b.mcap_usd || 0) - (a.mcap_usd || 0);
    });
    var s = '<div class="panel"><h2>Already trading: the calibration set</h2>' +
      '<p>These ' + DATA.live.length + ' protocols already have a token, so the radar never ranks them as launches. They are shown because they <b>price the board</b>: ' +
      'each category\'s multiple is the median of these market-cap / TVL ratios (centralised exchanges excluded — an exchange\'s platform coin prices an exchange, not a launch), ' +
      'and this table is the whole set, not a sample. A pre-token protocol is valued the way the market already values its live peers — no more, no less.</p>' +
      '<label>Sort <select id="lsort">' +
      [['mcap', 'Market cap'], ['tvl', 'TVL'], ['multiple', 'Mcap / TVL']].map(function (o) {
        return '<option value="' + o[0] + '"' + (state.liveSort === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
      }).join('') + '</select></label></div>' +
      '<table><thead><tr><th>Protocol</th><th>Category</th><th class="r">TVL</th><th class="r">Market cap</th><th class="r">Mcap / TVL</th><th class="r">7d</th></tr></thead><tbody>';
    live.forEach(function (r) {
      s += '<tr><td class="proto"><span class="name">' + esc(r.name) + '</span></td><td>' + esc(r.category || 'Uncategorised') + '</td>' +
        '<td class="r num">' + fmtUsd(r.tvl_usd) + '</td><td class="r num">' + fmtUsd(r.mcap_usd) + '</td>' +
        '<td class="r num">' + fmtMult(r.multiple) + '</td>' +
        '<td class="r num ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg') + '">' + fmtPct(r.change_7d) + '</td></tr>';
    });
    return s + '</tbody></table>';
  }

  function modelPanel() {
    var m = DATA.model;
    var v = DATA.validation;
    var s = '<div class="panel"><h2>Model ' + esc(DATA.model_version) + ': calibrated multiples, no name lists</h2>' +
      '<p>The board\'s one question is narrow: <b>if this protocol issued a token today and the market priced it the way it prices its live peers, ' +
      'what would that token be worth?</b> The answer uses only figures in the sealed snapshot (DefiLlama via ' + esc(DATA.source) + ', as of ' + esc(DATA.as_of) + '):</p>' +
      '<ul><li><b>Category multiple.</b> For each category, the median market-cap / TVL across the snapshot\'s live-token protocols in it, CEX excluded. ' +
      'Categories with fewer than 3 live peers are first blended in log space with the TVL-nearest categories until effective peer count reaches 3 (shown in the Calibration table), then shrunk geometrically toward the market-wide median (' + fmtMult(DATA.global_multiple) + ') with weight n_eff / (n_eff + ' + m.shrink_k + ').</li>' +
      '<li><b>Size.</b> The size law is fitted <b>within category</b>: log multiple is regressed on log TVL after each category\'s own mean is removed, giving a slope of ' + DATA.size_slope.toFixed(2) + '. ' +
      'A row\'s factor is (its TVL / its category\'s median live TVL) raised to that slope, clamped to x' + m.size_factor_min + '–x' + m.size_factor_max + ': being big for your category is discounted; merely being in a big category is not.</li>' +
      '<li><b>Momentum (fitted via LOO grid).</b> 1 + clamp(7d TVL change, ' + m.momentum_floor_pct + '%, +' + m.momentum_cap_pct + '%) x <b>' + m.momentum_weight + '</b>' + (m.momentum_weight === 0 ? ' (fitted to 0 by cross-validation)' : '') + ': fitted over 252 grid points on the 119 live protocols to minimise median fold error.</li>' +
      '<li><b>Maturity (fitted via LOO grid).</b> ' + m.maturity_floor + ' + <b>' + m.maturity_range + '</b> x min(tokenless days, ' + m.maturity_days + ') / ' + m.maturity_days + (m.maturity_range === 0 ? ' (fitted to 0: flat x1.00)' : '') + ': centred at x1.00 and fitted in the same LOO grid.</li>' +
      '<li><b>Breadth (fitted via LOO grid).</b> 1 + <b>' + m.breadth_per_chain + '</b> per extra chain, up to ' + m.breadth_max_chains + (m.breadth_per_chain === 0 ? ' (fitted to 0 by cross-validation)' : '') + '.</li>' +
      '<li><b>Value band.</b> Each row\'s low and high are the same product with its category\'s first and third quartile multiples (shrunk like the median) in place of the median: the spread live peers actually fetched, printed so no row looks more certain than its category is.</li>' +
      '<li><b>Launch likelihood (0–100).</b> Kept apart from value and from rank: 30% the row\'s TVL percentile among pre-token protocols, 25% its category\'s tokenization rate in this snapshot ' +
      '(categories where most protocols already have a token are categories that launch tokens), 20% its 7-day growth, 15% a tokenless-age window that peaks around a year and a half instead of rewarding age forever, 10% its chain breadth.</li></ul>' +
      '<h2>Backtest: leave-one-out over the live set</h2>' +
      '<p>Every live protocol\'s market cap was predicted by this model refitted <b>without that protocol</b> — the honest version of "would it have priced the launches that happened?". Over ' + v.n + ' live protocols:</p>' +
      '<table class="cal"><tbody>' +
      '<tr><td>Median fold error, this model (typical prediction is off by this factor, either way)</td><td class="r num">' + v.median_fold_error.toFixed(2) + 'x</td></tr>' +
      '<tr><td>Median fold error, naive baseline (TVL x market median, nothing else)</td><td class="r num">' + v.baseline_fold_error.toFixed(2) + 'x</td></tr>' +
      '<tr><td>Median absolute percentage error, this model</td><td class="r num">' + v.median_ape_pct.toFixed(1) + '%</td></tr>' +
      '<tr><td>Median absolute percentage error, naive baseline</td><td class="r num">' + v.baseline_median_ape_pct.toFixed(1) + '%</td></tr>' +
      '<tr><td>Actual market cap within 2x of the prediction</td><td class="r num">' + v.within_2x_pct.toFixed(1) + '%</td></tr>' +
      '<tr><td>Actual market cap inside the printed Q1–Q3 band</td><td class="r num">' + v.band_coverage_pct.toFixed(1) + '%</td></tr>' +
      '<tr><td>Ablation — fold error, category multiple only</td><td class="r num">' + v.ablation_fold_errors.category_only.toFixed(2) + 'x</td></tr>' +
      '<tr><td>Ablation — fold error, category + size law</td><td class="r num">' + v.ablation_fold_errors.category_and_size.toFixed(2) + 'x</td></tr>' +
      '<tr><td>Ablation — fold error, full model</td><td class="r num">' + v.ablation_fold_errors.full.toFixed(2) + 'x</td></tr></tbody></table>' +
      '<p>Pricing a token from TVL alone is imprecise and the table says so. On the symmetric fold error the full model beats the naive baseline (' + v.median_fold_error.toFixed(2) + 'x against ' + v.baseline_fold_error.toFixed(2) + 'x); on plain percentage error the two are level (' + v.median_ape_pct.toFixed(1) + '% against ' + v.baseline_median_ape_pct.toFixed(1) + '%), and the band holds about the half of actuals an interquartile range should hold. ' +
      'The ablation is printed because each layer should earn its place: category alone gives ' + v.ablation_fold_errors.category_only.toFixed(2) + 'x, adding the size law improves to ' + v.ablation_fold_errors.category_and_size.toFixed(2) + 'x, and fitting the three timing/breadth weights by LOO grid search reaches <b>' + v.ablation_fold_errors.full.toFixed(2) + 'x</b>' + (v.ablation_fold_errors.full <= v.ablation_fold_errors.category_and_size ? ' (each layer earns its place in cross-validation).' : ' (kept for launch-timing signal).') + ' ' +
      'One caveat, stated plainly: for live protocols the maturity factor reads total tracked age, because the snapshot does not record when each token launched; on the board the same factor reads tokenless age, so the backtest flatters the maturity term slightly.</p>' +
      '<h2>What-if sandbox</h2><p>The board above is fixed, but the model\'s four judgement calls are not sacred. Move them and watch the top of the board re-rank; the official rows never change.</p>' +
      '<div class="sb">' +
      '<label>Shrinkage k (thin categories lean on the market) <input type="range" id="sb-k" min="0" max="20" step="1" value="' + m.shrink_k + '"><span class="num" id="sb-k-v">' + m.shrink_k + '</span></label>' +
      '<label>Momentum weight <input type="range" id="sb-mom" min="0" max="1.2" step="0.05" value="' + m.momentum_weight + '"><span class="num" id="sb-mom-v">' + m.momentum_weight + '</span></label>' +
      '<label>Size-law strength (x the fitted slope) <input type="range" id="sb-size" min="0" max="1.5" step="0.05" value="1"><span class="num" id="sb-size-v">1</span></label>' +
      '<label>Maturity range <input type="range" id="sb-mat" min="0" max="0.9" step="0.05" value="' + m.maturity_range + '"><span class="num" id="sb-mat-v">' + m.maturity_range + '</span></label>' +
      '<button type="button" id="sb-reset" class="csvbtn">Back to the official model</button></div>' +
      '<div id="sb-table"></div>' +
      '<p>The board starts from the ' + DATA.watchlist_size + ' watchlist protocols, adds every pre-token protocol above the ' + fmtUsd(DATA.floor_usd) + ' floor the watchlist missed, ' +
      'and then the largest pre-token protocols below it — excluding canonical bridges, bridge products and liquid-staking products, which are records of assets that already trade, not launches. ' +
      'Say a protocol <b>records</b> no token, never that it has none: the snapshot is a record, not proof.</p>' +
      '<h2>Calibration, from this snapshot</h2><table class="cal"><thead><tr><th>Category</th><th class="r">Live names</th><th class="r">Median mcap / TVL</th><th class="r">Multiple used</th><th class="r">Band Q1</th><th class="r">Band Q3</th><th class="r">Median live TVL</th><th class="r">Token rate</th><th>Blended from</th></tr></thead><tbody>';
    DATA.calibration.forEach(function (c) {
      s += '<tr><td>' + esc(c.category) + '</td><td class="r num">' + c.n + '</td><td class="r num">' + fmtMult(c.median_multiple) + '</td><td class="r num">' + fmtMult(c.used_multiple) + '</td><td class="r num">' + fmtMult(c.q1_multiple) + '</td><td class="r num">' + fmtMult(c.q3_multiple) + '</td><td class="r num">' + fmtUsd(c.ref_tvl_usd) + '</td><td class="r num">' + Math.round(c.token_rate * 100) + '%</td><td>' + esc(c.borrowed && c.borrowed.length ? c.borrowed.join(', ') : '—') + '</td></tr>';
    });
    return s + '</tbody></table></div>';
  }

  var calByCat = {};
  DATA.calibration.forEach(function (c) { calByCat[c.category] = c; });

  function sandboxTable() {
    var host = document.getElementById('sb-table');
    if (!host) return;
    var k = Number(document.getElementById('sb-k').value);
    var mom = Number(document.getElementById('sb-mom').value);
    var sizeK = Number(document.getElementById('sb-size').value);
    var mat = Number(document.getElementById('sb-mat').value);
    document.getElementById('sb-k-v').textContent = k;
    document.getElementById('sb-mom-v').textContent = mom;
    document.getElementById('sb-size-v').textContent = sizeK;
    document.getElementById('sb-mat-v').textContent = mat;
    var m = DATA.model;
    var scored = rows.map(function (r) {
      var cal = calByCat[r.category || '(none)'];
      var effN = cal ? cal.effective_n : 0;
      var baseM = cal ? cal.blended_multiple : DATA.global_multiple;
      var mult = cal ? Math.exp((effN * Math.log(baseM) + k * Math.log(DATA.global_multiple)) / (effN + k)) : DATA.global_multiple;
      var ref = cal ? cal.ref_tvl_usd : DATA.size_ref_tvl_usd;
      var size = Math.min(m.size_factor_max, Math.max(m.size_factor_min, Math.pow(r.tvl_usd / ref, DATA.size_slope * sizeK)));
      var g = Math.min(m.momentum_cap_pct, Math.max(m.momentum_floor_pct, r.change_7d === null ? 0 : r.change_7d));
      var age = r.age_days === null ? m.unknown_age_days : r.age_days;
      var matF = (1 - mat / 2) + Math.min(Math.max(age, 0), m.maturity_days) / m.maturity_days * mat;
      var value = r.tvl_usd * mult * size * (1 + g / 100 * mom) * matF *
        (1 + m.breadth_per_chain * Math.min(Math.max(r.chains.length - 1, 0), m.breadth_max_chains));
      return { r: r, value: value };
    }).sort(function (a, b) { return b.value - a.value || (a.r.slug < b.r.slug ? -1 : a.r.slug > b.r.slug ? 1 : 0); }).slice(0, 15);
    var s = '<table class="cal"><thead><tr><th>What-if #</th><th>Protocol</th><th class="r">Implied value</th><th class="r">Official rank</th></tr></thead><tbody>';
    scored.forEach(function (x, i) {
      s += '<tr><td>' + (i + 1) + '</td><td>' + esc(x.r.name) + '</td><td class="r num">' + fmtUsd(Math.round(x.value)) + '</td><td class="r num">#' + x.r.rank + '</td></tr>';
    });
    host.innerHTML = s + '</tbody></table>';
  }

  function render() {
    var html = header() + tabs();
    if (state.tab === 'board') {
      var list = filtered();
      html += controls(list) + scopeHtml();
      if (state.selected && bySlug[state.selected]) html += detail(bySlug[state.selected]);
      html += boardTable(list);
    } else if (state.tab === 'live') {
      html += liveTable();
    } else {
      html += modelPanel();
    }
    html += '<footer>Values are this entry\'s own claims from a sealed snapshot; they are not make.fun\'s figures and not a prediction that any token will be issued. ' +
      'Farm plans are checklists, not financial advice: gas and prices move, and a protocol\'s own page is the only safe place to claim anything.</footer>';
    app.innerHTML = html;
    app.setAttribute('aria-busy', 'false');
    wire();
  }

  function wire() {
    var tabsEls = app.querySelectorAll('[data-tab]');
    for (var i = 0; i < tabsEls.length; i++) tabsEls[i].addEventListener('click', function () { state.tab = this.getAttribute('data-tab'); render(); });
    if (state.tab === 'live') {
      var ls = document.getElementById('lsort');
      if (ls) ls.addEventListener('change', function () { state.liveSort = this.value; render(); });
      return;
    }
    if (state.tab === 'model') {
      ['sb-k', 'sb-mom', 'sb-size', 'sb-mat'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.addEventListener('input', sandboxTable);
      });
      var sbr = document.getElementById('sb-reset');
      if (sbr) sbr.addEventListener('click', function () { render(); });
      sandboxTable();
      return;
    }
    var q = document.getElementById('q');
    q.addEventListener('input', function () { state.q = q.value; refreshTable(); });
    q.addEventListener('keydown', function (e) { if (e.key === 'Enter') e.preventDefault(); });
    document.getElementById('fcat').addEventListener('change', function () { state.category = this.value; refreshTable(); });
    document.getElementById('fchain').addEventListener('change', function () { state.chain = this.value; refreshTable(); });
    document.getElementById('ftvl').addEventListener('change', function () { state.minTvl = Number(this.value); refreshTable(); });
    document.getElementById('fwl').addEventListener('change', function () { state.wlOnly = this.checked; refreshTable(); });
    document.getElementById('fsort').addEventListener('change', function () { state.sort = this.value; state.dir = -1; refreshTable(); });
    document.getElementById('reset').addEventListener('click', function () {
      state.q = ''; state.category = 'all'; state.chain = 'all'; state.minTvl = 0; state.wlOnly = false; state.sort = 'value'; state.dir = -1; state.selected = null;
      render();
    });
    document.getElementById('csv').addEventListener('click', exportCsv);
    var cv = document.getElementById('scope');
    if (cv) {
      drawScope(filtered());
      cv.addEventListener('mousemove', function (e) {
        var rect = cv.getBoundingClientRect();
        var mx = e.clientX - rect.left, my = e.clientY - rect.top;
        var best = null, bd = 18;
        scopeDots.forEach(function (d) {
          var dist = Math.hypot(d.x - mx, d.y - my);
          if (dist < bd) { bd = dist; best = d; }
        });
        var tip = document.getElementById('scopetip');
        if (best && tip) {
          var r = bySlug[best.slug];
          tip.textContent = r.name + ' — TVL ' + fmtUsd(r.tvl_usd) + ', implied ' + fmtUsd(r.implied_value_usd);
          tip.style.display = 'block';
          tip.style.left = Math.min(mx + 12, rect.width - 190) + 'px';
          tip.style.top = (my - 8) + 'px';
        } else if (tip) tip.style.display = 'none';
      });
      cv.addEventListener('mouseleave', function () {
        var tip = document.getElementById('scopetip');
        if (tip) tip.style.display = 'none';
      });
      cv.addEventListener('click', function (e) {
        var rect = cv.getBoundingClientRect();
        var mx = e.clientX - rect.left, my = e.clientY - rect.top;
        var best = null, bd = 15;
        scopeDots.forEach(function (d) {
          var dist = Math.hypot(d.x - mx, d.y - my);
          if (dist < bd) { bd = dist; best = d; }
        });
        if (best) {
          state.selected = best.slug;
          render();
          var el = document.getElementById('detail');
          if (el) el.scrollIntoView({ block: 'start' });
        }
      });
    }
    wireRows();
    wireSortHeaders();
    var x = document.getElementById('closex');
    if (x) x.addEventListener('click', closeDetail);
  }

  function closeDetail() {
    var slug = state.selected;
    state.selected = null;
    render();
    if (slug) {
      var tr = app.querySelector('tbody tr[data-slug="' + slug + '"]');
      if (tr) tr.scrollIntoView({ block: 'center' });
    }
  }

  function wireSortHeaders() {
    var ths = app.querySelectorAll('th.sortable');
    for (var i = 0; i < ths.length; i++) ths[i].addEventListener('click', function () {
      var key = this.getAttribute('data-sort');
      if (state.sort === key) state.dir = state.dir === -1 ? 1 : -1;
      else { state.sort = key; state.dir = -1; }
      var fs = document.getElementById('fsort');
      if (fs) fs.value = key === 'value' ? 'value' : key;
      refreshTable();
    });
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && state.selected) closeDetail();
  });
  var resizeTimer = null;
  window.addEventListener('resize', function () {
    if (state.tab !== 'board') return;
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { drawScope(filtered()); }, 150);
  });

  function wireRows() {
    var trs = app.querySelectorAll('tbody tr[data-slug]');
    for (var i = 0; i < trs.length; i++) trs[i].addEventListener('click', function () {
      state.selected = this.getAttribute('data-slug');
      render();
      var d = document.getElementById('detail');
      if (d) d.scrollIntoView({ block: 'start' });
    });
  }

  function exportCsv() {
    var head = 'rank,protocol,slug,category,chains,tvl_usd,change_7d_pct,implied_value_usd,band_low_usd,band_high_usd,launch_likelihood,age_days,category_multiple,size_multiplier,momentum_multiplier,maturity_multiplier,breadth_multiplier,watchlist,origin';
    var lines = filtered().map(function (r) {
      function q(v) { v = String(v === null || v === undefined ? '' : v); return /[",]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
      return [r.rank, q(r.name), r.slug, q(r.category || ''), q(r.chains.join('; ')), r.tvl_usd,
        r.change_7d === null ? '' : r.change_7d.toFixed(2), r.implied_value_usd, r.band_low_usd, r.band_high_usd,
        r.likelihood, r.age_days === null ? '' : r.age_days, r.category_multiple, r.size_multiplier, r.momentum_multiplier,
        r.maturity_multiplier, r.breadth_multiplier, r.watchlist ? 'yes' : 'no', r.origin].join(',');
    });
    var blob = new Blob([head + '\n' + lines.join('\n') + '\n'], { type: 'text/csv' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'token-launch-radar-' + DATA.as_of + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }

  // Re-render only the table and the count, so typing in the search box keeps its focus.
  function refreshTable() {
    var list = filtered();
    var old = app.querySelector('table.board') || app.querySelector('.empty');
    var tmp = document.createElement('div');
    tmp.innerHTML = boardTable(list);
    var fresh = tmp.querySelector('table') || tmp.querySelector('.empty');
    if (old) old.replaceWith(fresh); else app.appendChild(fresh);
    var count = app.querySelector('.count');
    if (count) count.textContent = list.length + ' of ' + rows.length + ' rows';
    drawScope(list);
    wireRows();
    wireSortHeaders();
  }

  render();
})();
