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

  var state = { tab: 'board', q: '', category: 'all', chain: 'all', minTvl: 0, wlOnly: false, sort: 'value', selected: null };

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
      '<span class="chip">early finds below the floor <b>' + DATA.early_size + '</b></span>' +
      '<span class="chip">model <b>' + esc(DATA.model_version) + '</b></span>' +
      '</div></header>' +
      '<div class="model">The model: <span class="formula">implied = TVL x category multiple x size x momentum x maturity x breadth</span>. ' +
      'The <b>category multiple</b> is the median market-cap / TVL of the live-token protocols in the same category in this snapshot ' +
      '(market-wide median <b>' + fmtMult(DATA.global_multiple) + '</b>), shrunk toward that median when a category has few live names. ' +
      '<b>Size</b> follows the snapshot\'s own size law: across live names, each 10x of TVL prices at about ' +
      Math.pow(10, DATA.size_slope).toFixed(2) + 'x the multiple, so big protocols are not priced like small ones. ' +
      '<b>Momentum</b> follows 7-day TVL change, <b>maturity</b> the days a protocol has run at size with no token, <b>breadth</b> its chain count. ' +
      'Each row also carries a <b>value band</b> (its category\'s live-peer quartiles, not a guess) and a <b>launch likelihood</b> score kept apart from value. ' +
      'No name is special-cased; open any row to see its factors and recompute its value.</div>';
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
      switch (state.sort) {
        case 'tvl': return b.tvl_usd - a.tvl_usd;
        case 'growth': return (b.change_7d === null ? -1e9 : b.change_7d) - (a.change_7d === null ? -1e9 : a.change_7d);
        case 'age': return (b.age_days === null ? -1 : b.age_days) - (a.age_days === null ? -1 : a.age_days);
        case 'multiple': return b.category_multiple - a.category_multiple;
        case 'likelihood': return b.likelihood - a.likelihood;
        default: return a.rank - b.rank;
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
      '<span class="count">' + list.length + ' of ' + rows.length + ' rows</span></div>';
  }

  function scopeHtml() {
    return '<div class="scopewrap"><canvas id="scope" height="260"></canvas>' +
      '<div class="scopehint">The sweep: every board row as TVL (x) against implied value (y), log-log. Amber rings are the watchlist; a dot is a row — click it to open that protocol.</div></div>';
  }

  var scopeDots = [];
  function drawScope(list) {
    var cv = document.getElementById('scope');
    if (!cv || !cv.getContext) return;
    var W = cv.clientWidth || 1100;
    var H = 260;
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
    function axisLabel(g) { return g >= 9 ? '$' + Math.pow(10, g - 9) + 'B' : '$' + Math.pow(10, g - 6) + 'M'; }
    for (var gx = Math.ceil(x0); gx <= Math.floor(x1); gx++) {
      ctx.beginPath(); ctx.moveTo(X(gx), padT); ctx.lineTo(X(gx), H - padB); ctx.stroke();
      ctx.fillText(axisLabel(gx), X(gx) - 10, H - 8);
    }
    for (var gy = Math.ceil(y0); gy <= Math.floor(y1); gy++) {
      ctx.beginPath(); ctx.moveTo(padL, Y(gy)); ctx.lineTo(W - padR, Y(gy)); ctx.stroke();
      ctx.fillText(axisLabel(gy), 6, Y(gy) + 3);
    }
    scopeDots = [];
    rows.forEach(function (r) {
      var cx = X(Math.log10(r.tvl_usd)), cy = Y(Math.log10(r.implied_value_usd));
      var active = !!inList[r.slug];
      scopeDots.push({ x: cx, y: cy, slug: r.slug });
      ctx.beginPath(); ctx.arc(cx, cy, r.watchlist ? 4.4 : 3.2, 0, 6.3);
      if (state.selected === r.slug) { ctx.fillStyle = '#eef7ee'; ctx.fill(); }
      else if (r.watchlist) { ctx.strokeStyle = active ? '#e8b34b' : '#5c4d26'; ctx.lineWidth = 1.6; ctx.stroke(); }
      else { ctx.fillStyle = active ? 'rgba(87,227,137,.75)' : 'rgba(87,227,137,.18)'; ctx.fill(); }
    });
  }

  function boardTable(list) {
    if (list.length === 0) return '<div class="empty">No protocol matches those filters. Loosen one and the radar sweeps again.</div>';
    var s = '<table class="board"><thead><tr><th>#</th><th>Protocol</th><th>Chains</th><th class="r">TVL</th><th class="r">7d</th>' +
      '<th class="r">Implied value</th><th class="r">Launch likelihood</th><th>Factors (mult x size x mom x mat x breadth)</th></tr></thead><tbody>';
    list.forEach(function (r) {
      s += '<tr data-slug="' + esc(r.slug) + '"' + (state.selected === r.slug ? ' class="sel"' : '') + '>' +
        '<td class="rank">' + r.rank + '</td>' +
        '<td class="proto"><span class="name">' + esc(r.name) + '</span>' +
        (r.watchlist ? '<span class="badge">WATCHLIST</span>' : '<span class="badge early">EARLY</span>') +
        '<div class="sub">' + esc(r.category || 'Uncategorised') + ' &middot; tokenless ' + fmtAge(r.age_days) + '</div></td>' +
        '<td>' + esc(r.chains.slice(0, 3).join(', ')) + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') + '</td>' +
        '<td class="r num">' + fmtUsd(r.tvl_usd) + '</td>' +
        '<td class="r num ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg') + '">' + fmtPct(r.change_7d) + '</td>' +
        '<td class="r num"><b>' + fmtUsd(r.implied_value_usd) + '</b><div class="sub num">' + fmtUsd(r.band_low_usd) + ' – ' + fmtUsd(r.band_high_usd) + '</div></td>' +
        '<td class="r"><span class="lh num">' + r.likelihood + '</span><span class="meter"><i style="width:' + r.likelihood + '%"></i></span></td>' +
        '<td class="factors num">' + r.category_multiple.toFixed(2) + ' x ' + r.size_multiplier.toFixed(2) + ' x ' + r.momentum_multiplier.toFixed(2) + ' x ' +
        r.maturity_multiplier.toFixed(2) + ' x ' + r.breadth_multiplier.toFixed(2) + '</td></tr>';
    });
    return s + '</tbody></table>';
  }

  function factorBar(label, v, note) {
    var w = Math.min(100, Math.max(2, Math.abs(Math.log10(Math.max(v, 0.01))) / 1.3 * 100));
    var cls = v >= 1 ? 'up' : 'down';
    return '<div class="fbar"><span class="fl">' + esc(label) + '</span><span class="ftrack"><i class="' + cls + '" style="width:' + w.toFixed(0) + '%"></i></span>' +
      '<span class="fv num">x' + v.toFixed(2) + '</span><span class="fn">' + esc(note) + '</span></div>';
  }

  function detail(r) {
    var recomputed = Math.round(r.tvl_usd * r.category_multiple * r.size_multiplier * r.momentum_multiplier * r.maturity_multiplier * r.breadth_multiplier);
    var drift = Math.abs(recomputed - r.implied_value_usd) / r.implied_value_usd;
    var steps = r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
    var lo = Math.log10(Math.max(r.band_low_usd, 1)), hi = Math.log10(Math.max(r.band_high_usd, 2)), mid = Math.log10(r.implied_value_usd);
    var bandMark = Math.min(100, Math.max(0, (mid - lo) / (hi - lo) * 100)).toFixed(1);
    return '<section class="drawer" id="detail"><h2>' + esc(r.name) + '<button class="x" id="closex" title="Close">x</button></h2>' +
      '<p class="sub">Rank #' + r.rank + ' &middot; ' + esc(r.category || 'Uncategorised') + ' &middot; ' +
      (r.watchlist ? 'on the snapshot watchlist' : 'early find below the $' + (DATA.floor_usd / 1e6) + 'M watchlist floor') +
      ' &middot; records no token</p>' +
      '<div class="cols"><div><h3>Why this value</h3><table class="kv">' +
      '<tr><td class="k">TVL (snapshot)</td><td class="num">' + fmtUsd(r.tvl_usd) + '</td></tr>' +
      '<tr><td class="k">Category multiple (' + esc(r.category || 'none') + ', from ' + r.calibration_n + ' live names)</td><td class="num">' + fmtMult(r.category_multiple) + '</td></tr>' +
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
      factorBar('multiple', r.category_multiple, 'what live peers fetch per TVL dollar') +
      factorBar('size', r.size_multiplier, 'scale discount from the size law') +
      factorBar('momentum', r.momentum_multiplier, 'gathering or leaking TVL') +
      factorBar('maturity', r.maturity_multiplier, 'a tokenless record at size') +
      factorBar('breadth', r.breadth_multiplier, 'chains it already runs on') +
      '</div>' +
      '<p class="check">' + (drift < 0.01 ? 'Recomputed from the printed factors: ' + fmtUsd(recomputed) + ' — the board\'s figure, to rounding.' : 'Recomputed from the printed factors: ' + fmtUsd(recomputed) + '.') + '</p>' +
      '<h3>Snapshot record</h3><table class="kv">' +
      '<tr><td class="k">First tracked</td><td>' + esc(r.listed_at || 'not recorded') + '</td></tr>' +
      '<tr><td class="k">Token</td><td>none recorded (no symbol, no CoinGecko id, no market cap)</td></tr></table></div>' +
      '<div><h3>Farm plan</h3><ol class="steps">' + steps + '</ol></div></div></section>';
  }

  function liveTable() {
    var s = '<div class="panel"><h2>Already trading: the calibration set</h2>' +
      '<p>These protocols already have a token, so the radar never ranks them as launches. They are shown because they <b>price the board</b>: ' +
      'each category\'s multiple is the median of these market-cap / TVL ratios, and the Model tab lists them all. A pre-token protocol is ' +
      'valued the way the market already values its live peers — no more, no less.</p></div>' +
      '<table><thead><tr><th>Protocol</th><th>Category</th><th class="r">TVL</th><th class="r">Market cap</th><th class="r">Mcap / TVL</th><th class="r">7d</th></tr></thead><tbody>';
    DATA.live.forEach(function (r) {
      s += '<tr><td class="proto"><span class="name">' + esc(r.name) + '</span></td><td>' + esc(r.category || 'Uncategorised') + '</td>' +
        '<td class="r num">' + fmtUsd(r.tvl_usd) + '</td><td class="r num">' + fmtUsd(r.mcap_usd) + '</td>' +
        '<td class="r num">' + fmtMult(r.multiple) + '</td>' +
        '<td class="r num ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg') + '">' + fmtPct(r.change_7d) + '</td></tr>';
    });
    return s + '</tbody></table>';
  }

  function modelPanel() {
    var m = DATA.model;
    var s = '<div class="panel"><h2>Model ' + esc(DATA.model_version) + ': calibrated multiples, no name lists</h2>' +
      '<p>The board\'s one question is narrow: <b>if this protocol issued a token today and the market priced it the way it prices its live peers, ' +
      'what would that token be worth?</b> The answer uses only figures in the sealed snapshot (DefiLlama via ' + esc(DATA.source) + ', as of ' + esc(DATA.as_of) + '):</p>' +
      '<ul><li><b>Category multiple.</b> For each category, the median market-cap / TVL across the snapshot\'s live-token protocols in it. ' +
      'Thin categories are shrunk toward the market-wide median (' + fmtMult(DATA.global_multiple) + ') with weight n / (n + ' + m.shrink_k + '), so three observations never outvote the market.</li>' +
      '<li><b>Size.</b> A log-log regression of multiple on TVL across the live set gives a slope of ' + DATA.size_slope.toFixed(2) + ': the market pays far less per TVL dollar at scale. ' +
      'The factor is (TVL / ' + fmtUsd(DATA.size_ref_tvl_usd) + ', the live set\'s median TVL) raised to half that slope — damped, because a category\'s median already carries part of its typical size — and clamped to x' + m.size_factor_min + '–x' + m.size_factor_max + '.</li>' +
      '<li><b>Momentum x' + '.</b> 1 + clamp(7d TVL change, ' + m.momentum_floor_pct + '%, +' + m.momentum_cap_pct + '%) x ' + m.momentum_weight + ': a protocol gathering TVL is worth more than one leaking it.</li>' +
      '<li><b>Maturity.</b> ' + m.maturity_floor + ' + ' + m.maturity_range + ' x min(tokenless days, ' + m.maturity_days + ') / ' + m.maturity_days + ': years at size with no token is a record, and the board pays for records.</li>' +
      '<li><b>Breadth.</b> 1 + ' + m.breadth_per_chain + ' per extra chain, up to ' + m.breadth_max_chains + ': distribution is worth a little, not a lot.</li>' +
      '<li><b>Value band.</b> Each row\'s low and high are the same product with its category\'s first and third quartile multiples (shrunk like the median) in place of the median: the spread live peers actually fetched, printed so no row looks more certain than its category is.</li>' +
      '<li><b>Launch likelihood (0–100).</b> Kept apart from value and from rank: 40% the row\'s TVL percentile among pre-token protocols, 25% its 7-day growth, 20% its tokenless age, 15% its chain breadth. It answers "how soon might this move", never "what is it worth".</li></ul>' +
      '<p>The board covers all ' + DATA.watchlist_size + ' watchlist protocols (TVL at or above ' + fmtUsd(DATA.floor_usd) + ', no token recorded, not a wrapped or staked product of one that trades) ' +
      'and adds the ' + DATA.early_size + ' largest pre-token protocols below that floor — the early rows a radar exists to find. ' +
      'Say a protocol <b>records</b> no token, never that it has none: the snapshot is a record, not proof.</p>' +
      '<h2>Calibration, from this snapshot</h2><table class="cal"><thead><tr><th>Category</th><th class="r">Live names</th><th class="r">Median mcap / TVL</th><th class="r">Multiple used</th><th class="r">Band Q1</th><th class="r">Band Q3</th></tr></thead><tbody>';
    DATA.calibration.forEach(function (c) {
      s += '<tr><td>' + esc(c.category) + '</td><td class="r num">' + c.n + '</td><td class="r num">' + fmtMult(c.median_multiple) + '</td><td class="r num">' + fmtMult(c.used_multiple) + '</td><td class="r num">' + fmtMult(c.q1_multiple) + '</td><td class="r num">' + fmtMult(c.q3_multiple) + '</td></tr>';
    });
    return s + '</tbody></table></div>';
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
    if (state.tab !== 'board') return;
    var q = document.getElementById('q');
    q.addEventListener('input', function () { state.q = q.value; refreshTable(); });
    q.addEventListener('keydown', function (e) { if (e.key === 'Enter') e.preventDefault(); });
    document.getElementById('fcat').addEventListener('change', function () { state.category = this.value; refreshTable(); });
    document.getElementById('fchain').addEventListener('change', function () { state.chain = this.value; refreshTable(); });
    document.getElementById('ftvl').addEventListener('change', function () { state.minTvl = Number(this.value); refreshTable(); });
    document.getElementById('fwl').addEventListener('change', function () { state.wlOnly = this.checked; refreshTable(); });
    document.getElementById('fsort').addEventListener('change', function () { state.sort = this.value; refreshTable(); });
    document.getElementById('csv').addEventListener('click', exportCsv);
    var cv = document.getElementById('scope');
    if (cv) {
      drawScope(filtered());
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
    var x = document.getElementById('closex');
    if (x) x.addEventListener('click', function () { state.selected = null; render(); });
  }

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
    var head = 'rank,protocol,slug,category,chains,tvl_usd,change_7d_pct,implied_value_usd,band_low_usd,band_high_usd,launch_likelihood,watchlist';
    var lines = filtered().map(function (r) {
      function q(v) { v = String(v === null || v === undefined ? '' : v); return /[",]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
      return [r.rank, q(r.name), r.slug, q(r.category || ''), q(r.chains.join('; ')), r.tvl_usd,
        r.change_7d === null ? '' : r.change_7d.toFixed(2), r.implied_value_usd, r.band_low_usd, r.band_high_usd,
        r.likelihood, r.watchlist ? 'yes' : 'no'].join(',');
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
  }

  render();
})();
