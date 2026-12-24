/* 排布大师 · 教师端：答案卡（十项全覆盖）/ 答案表 / 综合出题 / 推导讲评 */
(function () {
  'use strict';
  var D = window.PAIBU;
  var $ = function (id) { return document.getElementById(id); };
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function clampZ(v) {
    v = parseInt(v, 10);
    if (isNaN(v)) v = 1;
    return Math.max(1, Math.min(36, v));
  }
  function stripTags(html) { return String(html).replace(/<[^>]+>/g, ''); }
  var SUP_CHARS = '⁰¹²³⁴⁵⁶⁷⁸⁹';
  function plainDigits(html) {
    return stripTags(html).replace(/[⁰-⁹]/g, function (c) { return String(SUP_CHARS.indexOf(c)); });
  }
  function byZ(z) { return D.byZ(clampZ(z)); }
  function normCfg(s) {
    return String(s == null ? '' : s)
      .replace(/[\s　]+/g, '')
      .replace(/[⁰-⁹]/g, function (c) { return String(SUP_CHARS.indexOf(c)); })
      .replace(/[\[\]［］()（）]/g, '')
      .toLowerCase();
  }
  function coreOf(el) {
    var core = null;
    D.NOBLES.forEach(function (nb) { if (nb.z < el.z) core = nb; });
    return core;
  }
  function valenceOrbitals(el) {
    var sel;
    if (el.block === 'd') {
      sel = el.orbitals.filter(function (o) {
        return (o.n === el.period - 1 && o.type === 'd') || (o.n === el.period && o.type === 's');
      });
      sel.sort(function (a, b) { return a.n - b.n; });
    } else {
      sel = el.orbitals.filter(function (o) { return o.n === el.period; });
      var order = { s: 0, p: 1, d: 2 };
      sel.sort(function (a, b) { return order[a.type] - order[b.type]; });
    }
    return sel.length ? sel : el.orbitals.slice(-1);
  }
  function unpairedInOrb(o) {
    var boxes = D.BOXES[o.type];
    return o.e <= boxes ? o.e : 2 * boxes - o.e;
  }
  function unpairedBreakdown(el) {
    var parts = [];
    el.orbitals.forEach(function (o) {
      var u = unpairedInOrb(o);
      if (u > 0) parts.push(o.label + '<sup>' + o.e + '</sup> 中有 ' + u + ' 个未成对');
    });
    return parts.length ? parts.join('；') + '。' : '没有未成对电子，全部配对。';
  }

  /* 轨道盒图（洪特规则：先单占，再配对） */
  function orbBoxesHTML(o, mini) {
    var n = D.BOXES[o.type], html = '', i;
    for (i = 0; i < n; i++) {
      html += '<span class="obox' + (mini ? ' mini' : '') + '">' +
        (i < o.e ? '<i class="au">↑</i>' : '') +
        (i + n < o.e ? '<i class="ad">↓</i>' : '') +
      '</span>';
    }
    return html;
  }
  function orbRowsHTML(orbs, mini) {
    return '<div class="orb-rows">' + orbs.map(function (o) {
      return '<div class="orb-line"><span class="orb-lab">' + o.label + '</span><span>' + orbBoxesHTML(o, mini) + '</span></div>';
    }).join('') + '</div>';
  }
  /* 原子结构示意图：同心圆轨道 + 电子点，圆心写核电荷数 */
  function shellSVG(el) {
    var shells = el.shells, parts = [], i;
    var cx = 130, cy = 130;
    var colors = ['#38d6f5', '#2dd4bf', '#fbbf24', '#fb7185'];
    parts.push('<svg viewBox="0 0 260 260" role="img" aria-label="原子结构示意图（电子层 ' + el.shellStr + '）">');
    for (i = 0; i < shells.length; i++) {
      var r = 36 + i * 31;
      parts.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + colors[i] + '" stroke-opacity=".5" stroke-width="1.6"/>');
      var n = shells[i], k;
      for (k = 0; k < n; k++) {
        var ang = (-90 + k * 360 / Math.max(n, 1) + i * 14) * Math.PI / 180;
        var x = (cx + r * Math.cos(ang)).toFixed(1), y = (cy + r * Math.sin(ang)).toFixed(1);
        parts.push('<circle cx="' + x + '" cy="' + y + '" r="4.4" fill="' + colors[i] + '" stroke="#06121f" stroke-width="1.1"/>');
      }
      var lx = (cx + (r + 5) * 0.7071).toFixed(1), ly = (cy - (r + 5) * 0.7071).toFixed(1);
      parts.push('<text x="' + lx + '" y="' + ly + '" fill="' + colors[i] + '" font-size="13" font-weight="700">' + shells[i] + '</text>');
    }
    parts.push('<circle cx="' + cx + '" cy="' + cy + '" r="21" fill="#0e7490" stroke="#38d6f5" stroke-width="1.5"/>');
    parts.push('<text x="' + cx + '" y="' + (cy + 6) + '" text-anchor="middle" fill="#fff" font-size="14" font-weight="800">+' + el.z + '</text>');
    parts.push('</svg>');
    return parts.join('');
  }

  /* 综合题的十个量（答案卡与答案表统一按这十项出） */
  var ITEMS = [
    { k: 'z',        label: '原子序数' },
    { k: 'sym',      label: '元素符号' },
    { k: 'full',     label: '基态原子核外排布式' },
    { k: 'simp',     label: '基态原子核外简化排布式' },
    { k: 'fullOrb',  label: '基态原子核外排布图' },
    { k: 'val',      label: '价电子排布式' },
    { k: 'valOrb',   label: '价电子排布图' },
    { k: 'unpaired', label: '未成对电子数' },
    { k: 'paired',   label: '成对电子数（对）' },
    { k: 'shell',    label: '原子结构示意图' }
  ];
  function itemByKey(k) {
    for (var i = 0; i < ITEMS.length; i++) if (ITEMS[i].k === k) return ITEMS[i];
    return ITEMS[0];
  }
  function itemHTML(el, k, mini) {
    if (k === 'z') return '<span class="big-num">' + el.z + '</span>';
    if (k === 'sym') return '<span class="big-symtxt">' + el.sym + '</span><div class="item-sub">' + el.name + '</div>';
    if (k === 'full') return el.full;
    if (k === 'simp') return el.simplified;
    if (k === 'fullOrb') return orbRowsHTML(el.orbitals, mini);
    if (k === 'val') return el.valence;
    if (k === 'valOrb') return orbRowsHTML(valenceOrbitals(el), mini);
    if (k === 'unpaired') return '<span class="big-num">' + el.unpaired + '</span><div class="item-sub">' + unpairedBreakdown(el) + '</div>';
    if (k === 'paired') return '<span class="big-num">' + el.pairs + '</span><div class="item-sub">共 ' + el.pairs + ' 对成对电子</div>';
    if (k === 'shell') return '<div class="t-shell-wrap">' + shellSVG(el) + '</div><div class="item-sub">电子层排布（K·L·M·N）= ' + el.shellStr + '</div>';
    return '';
  }
  function orbText(el, k) {
    var orbs = k === 'fullOrb' ? el.orbitals : valenceOrbitals(el);
    return orbs.map(function (o) {
      var n = D.BOXES[o.type], s = '';
      for (var i = 0; i < n; i++) {
        s += '[';
        if (i < o.e) s += '↑';
        if (i + n < o.e) s += '↓';
        s += ']';
      }
      return o.label + o.e + ' ' + s;
    }).join('  ');
  }
  function itemPlain(el, k) {
    if (k === 'z') return String(el.z);
    if (k === 'sym') return el.sym + '（' + el.name + '）';
    if (k === 'full') return plainDigits(el.full);
    if (k === 'simp') return plainDigits(el.simplified);
    if (k === 'val') return plainDigits(el.valence);
    if (k === 'fullOrb' || k === 'valOrb') return orbText(el, k);
    if (k === 'unpaired') return el.unpaired + ' 个';
    if (k === 'paired') return el.pairs + ' 对';
    if (k === 'shell') return '电子层 ' + el.shellStr;
    return '';
  }
  function elNote(el) {
    if (el.z === 24) return 'Cr 是特例：实际排布是 3d5 4s1，3d 半充满（5 个电子分占 5 个轨道）能量更低。';
    if (el.z === 29) return 'Cu 是特例：实际排布是 3d10 4s1，3d 全充满（10 个电子两两配对）更稳定。';
    if (el.block === 'd') return '价电子要把 (n−1)d 与 ns 两部分的电子一起数，别只看最外层。';
    if (el.block === 'p' && el.period === 4) return '31—36 号是主族元素，3d10 是内层电子，不写进价电子排布式。';
    if (el.z === 2 || el.z === 10 || el.z === 18 || el.z === 36) return '最外层已排满，化学性质很不活泼。';
    if (el.block === 'p') return '主族元素的价电子只看最外层的 ns 和 np。';
    return '先按填充顺序排满，再挑最外层（与必要的 (n−1)d）就是价电子排布式。';
  }

  /* ---- 状态 ---- */
  var T = {
    selected: {}, current: 26, mode: 'card', search: '', focusKey: null, queryType: 'sym', querySearch: '',
    cardShow: {}, cardKnownSel: '', cardKnownKey: null, cardRevealed: {}, cardBig: false,
    tableShow: {}, deriveStep: 0,
    quizOpts: { count: 5, known: 'random' },
    quiz: { items: [], showAnswers: false }
  };
  ITEMS.forEach(function (it) { T.cardShow[it.k] = true; T.tableShow[it.k] = true; });
  T.selected[26] = true;
  function saveT() {
    try {
      localStorage.setItem('paibu.teacher.v2', JSON.stringify({
        selected: T.selected, current: T.current, mode: T.mode,
        cardShow: T.cardShow, tableShow: T.tableShow, focusKey: T.focusKey, queryType: T.queryType
      }));
    } catch (e) {}
  }
  function loadT() {
    try {
      var o = JSON.parse(localStorage.getItem('paibu.teacher.v2') || 'null');
      if (!o) return;
      if (o.selected && typeof o.selected === 'object') T.selected = o.selected;
      if (+o.current >= 1 && +o.current <= 36) T.current = +o.current;
      if (o.mode && ['card', 'table', 'quiz', 'derive'].indexOf(o.mode) >= 0) T.mode = o.mode;
      if (o.focusKey && ITEMS.some(function (it) { return it.k === o.focusKey; })) T.focusKey = o.focusKey;
      if (o.queryType && ITEMS.some(function (it) { return it.k === o.queryType; })) T.queryType = o.queryType;
      if (o.cardShow) ITEMS.forEach(function (it) { if (typeof o.cardShow[it.k] === 'boolean') T.cardShow[it.k] = o.cardShow[it.k]; });
      if (o.tableShow) ITEMS.forEach(function (it) { if (typeof o.tableShow[it.k] === 'boolean') T.tableShow[it.k] = o.tableShow[it.k]; });
    } catch (e) {}
  }
  function selectedZs() {
    return Object.keys(T.selected).filter(function (k) { return T.selected[k]; })
      .map(function (k) { return +k; }).sort(function (a, b) { return a - b; });
  }
  var toastTimer = null;
  function toast(msg) {
    var t = $('tToast');
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 1900);
  }

  /* ---- 元素选择区 ---- */
  /* ---- 悬浮球按类型反查：选查询类型(要问什么) -> 点该类型的值(原始问题) -> 出相关答案 ---- */
  var FAB_SHORT = { z: '原子序数', sym: '元素符号', full: '核外排布式', simp: '简化排布式', fullOrb: '核外排布图', val: '价电子排布式', valOrb: '价电子排布图', unpaired: '未成对电子数', paired: '成对电子数', shell: '结构示意图' };
  function renderQueryTypes() {
    var box = $('tFabTypes');
    if (!box) return;
    box.innerHTML = ITEMS.map(function (it) {
      return '<button type="button" class="fab-type' + (T.queryType === it.k ? ' on' : '') + '" data-qtype="' + it.k + '">' + (FAB_SHORT[it.k] || it.label) + '</button>';
    }).join('');
    var lab = $('tQSecLabel');
    if (lab) lab.textContent = '给出的已知值（' + (FAB_SHORT[T.queryType] || '') + '）— 点一个即出它的相关答案';
  }
  function queryGroups(k) {
    var map = {}, order = [];
    D.ELEMENTS.forEach(function (el) {
      var key = normVal(el, k);
      if (!map[key]) { map[key] = { zs: [], el: el }; order.push(key); }
      map[key].zs.push(el.z);
    });
    return order.map(function (key) { return map[key]; });
  }
  function valueDisplay(el, k) {
    if (k === 'z') return { html: '<b>' + el.z + '</b>', plain: String(el.z) };
    if (k === 'sym') return { html: '<span class="qv-sym">' + el.sym + '</span> <span class="muted">' + el.name + '</span>', plain: el.sym + ' ' + el.name };
    if (k === 'full') return { html: el.full, plain: plainDigits(el.full) };
    if (k === 'simp') return { html: el.simplified, plain: plainDigits(el.simplified) };
    if (k === 'fullOrb') return { html: orbRowsHTML(el.orbitals, true), plain: orbText(el, 'fullOrb') };
    if (k === 'val') return { html: el.valence, plain: plainDigits(el.valence) };
    if (k === 'valOrb') return { html: orbRowsHTML(valenceOrbitals(el), true), plain: orbText(el, 'valOrb') };
    if (k === 'unpaired') return { html: '<b>' + el.unpaired + '</b> 个', plain: el.unpaired + ' 个' };
    if (k === 'paired') return { html: '<b>' + el.pairs + '</b> 对', plain: el.pairs + ' 对' };
    return { html: '电子层 ' + el.shellStr, plain: '电子层 ' + el.shellStr };
  }
  function renderQueryValues() {
    var box = $('tQValues');
    if (!box) return;
    var k = T.queryType;
    box.classList.toggle('qv-list-diagram', k === 'fullOrb' || k === 'valOrb');
    var q = normCfg(T.querySearch || '');
    var groups = queryGroups(k).filter(function (g) {
      if (!q) return true;
      return normCfg(valueDisplay(g.el, k).plain).indexOf(q) >= 0;
    });
    if (!groups.length) { box.innerHTML = '<span class="qv-empty">没有匹配的值，换个关键词（如 S、1s2、3d6）试试。</span>'; return; }
    box.innerHTML = groups.map(function (g) {
      var d = valueDisplay(g.el, k);
      return '<button type="button" class="qv-btn" data-qk="' + k + '" data-qzs="' + g.zs.join(',') + '">' + d.html +
        (g.zs.length > 1 ? '<span class="qv-count">×' + g.zs.length + ' 个元素</span>' : '') + '</button>';
    }).join('');
  }
  function applyQueryValue(k, zs) {
    var lab = FAB_SHORT[k] || itemByKey(k).label;
    T.focusKey = k;
    T.cardShow[k] = true;
    T.tableShow[k] = true;
    T.selected = {};
    zs.forEach(function (z) { T.selected[z] = true; });
    T.current = zs[0];
    T.deriveStep = 0;
    T.cardKnownKey = null;
    T.cardRevealed = {};
    T.cardRevealed[k] = true;
    if (zs.length === 1) {
      T.mode = 'card';
      toast('✓ 找到 ' + byZ(zs[0]).sym + '（' + byZ(zs[0]).name + '）—— 它在综合题中的相关答案已全部列出（' + lab + '置顶）');
    } else {
      T.mode = 'table';
      toast('✓ 给出的【' + lab + '】共有 ' + zs.length + ' 个元素有这个值，已列出各自的相关答案，点任意一行看单个元素');
    }
    saveT();
    toggleFab(false);
    renderTiles();
    renderOutput();
  }
  function toggleFab(open) {
    var panel = $('tFabPanel');
    if (!panel) return;
    panel.hidden = (typeof open === 'boolean') ? !open : !panel.hidden;
    if (!panel.hidden) { panel.scrollTop = 0; renderQueryTypes(); renderQueryValues(); }
  }

  function renderTiles() {
    var q = (T.search || '').trim().toLowerCase();
    $('tGrid').innerHTML = D.ELEMENTS.map(function (el) {
      var hit = !q || el.sym.toLowerCase().indexOf(q) >= 0 || el.name.indexOf(q) >= 0 || String(el.z) === q;
      return '<button type="button" class="fab-tile b-' + el.block + (T.selected[el.z] ? ' sel' : '') +
        (el.z === T.current ? ' cur' : '') + (hit ? '' : ' hide') + '" data-z="' + el.z + '" aria-label="' + el.z + ' 号 ' + el.name + '">' +
        (el.isException ? '<span class="t-star" title="电子排布特例">★</span>' : '') +
        '<span class="t-z">' + el.z + '</span><span class="t-sym">' + el.sym + '</span><span class="t-name">' + el.name + '</span></button>';
    }).join('');
    var zs = selectedZs();
    $('tSelInfo').textContent = zs.length
      ? '已选 ' + zs.length + ' 个：' + zs.map(function (z) { return byZ(z).sym; }).join('、') + '；当前元素 ' + byZ(T.current).sym
      : '还没选元素；当前元素 ' + byZ(T.current).sym;
    var curEl = byZ(T.current);
    var fi = $('tFabInfo');
    if (fi) fi.textContent = '当前：' + curEl.sym + '（' + curEl.name + '）· 已选 ' + zs.length + ' 个';
    var bt = $('tFabBallTxt');
    if (bt) bt.textContent = curEl.sym;
    var sc = $('tFabScope');
    if (sc) {
      if (!zs.length) {
        sc.textContent = '搜索范围未确认：点上方范围快捷按钮，或在下方点元素符号。';
      } else {
        var contiguous = zs.every(function (z2, i2) { return i2 === 0 || z2 === zs[i2 - 1] + 1; });
        sc.textContent = contiguous
          ? '✓ 搜索范围已确认：' + zs[0] + '—' + zs[zs.length - 1] + ' 号 · 共 ' + zs.length + ' 个元素'
          : '✓ 搜索范围已确认：自选 ' + zs.length + ' 个元素（' + zs.slice(0, 8).map(function (z2) { return byZ(z2).sym; }).join('、') + (zs.length > 8 ? '…' : '') + '）';
      }
    }
  }
  function applyPreset(name) {
    var zs = [], el;
    D.ELEMENTS.forEach(function (e) {
      var take = false;
      if (name === 'all') take = true;
      else if (name === 'r1') take = e.z <= 18;
      else if (name === 'r2') take = e.z >= 19;
      else if (name === 's' || name === 'p' || name === 'd') take = e.block === name;
      else if (name === 'special') take = e.z === 24 || e.z === 29;
      if (take) zs.push(e.z);
    });
    if (name === 'random') {
      zs = shuffle(D.ELEMENTS.map(function (e) { return e.z; })).slice(0, 5);
    }
    if (name === 'clear') zs = [];
    T.selected = {};
    zs.forEach(function (z) { T.selected[z] = true; });
    if (zs.length) T.current = zs[0];
    T.deriveStep = 0;
    saveT();
    renderTiles();
    renderOutput();
  }

  /* ---- 已知量唯一性（综合出题用：在 3—36 号里值只出现一次）---- */
  function normVal(el, k) {
    if (k === 'z') return String(el.z);
    if (k === 'sym') return el.sym;
    if (k === 'full' || k === 'fullOrb') return normCfg(plainDigits(el.full));
    if (k === 'simp') return normCfg(plainDigits(el.simplified));
    if (k === 'val' || k === 'valOrb') return normCfg(plainDigits(el.valence));
    if (k === 'unpaired') return String(el.unpaired);
    if (k === 'paired') return String(el.pairs);
    return el.shells.join(',');
  }
  var uniqCache = {};
  function uniqSet(k) {
    if (uniqCache[k]) return uniqCache[k];
    var counts = {}, z;
    for (z = 3; z <= 36; z++) { var v = normVal(byZ(z), k); counts[v] = (counts[v] || 0) + 1; }
    var set = {};
    for (z = 3; z <= 36; z++) if (counts[normVal(byZ(z), k)] === 1) set[z] = true;
    uniqCache[k] = set;
    return set;
  }
  function eligibleKnowns(el) {
    return ITEMS.filter(function (it) { return uniqSet(it.k)[el.z]; });
  }
  function isDiagramKey(k) { return k === 'fullOrb' || k === 'valOrb' || k === 'shell'; }
  function figDistractor(el, k) {
    var target = normVal(el, k);
    var cands = D.ELEMENTS.filter(function (x) { return x.z >= 3 && x.z <= 36 && x.z !== el.z; });
    cands.sort(function (a, b) {
      return (Math.abs(a.z - el.z) - Math.abs(b.z - el.z)) + Math.random() * 1.2;
    });
    for (var i = 0; i < cands.length; i++) {
      if (normVal(cands[i], k) !== target) return cands[i];
    }
    return cands[0];
  }
  function makeCompositeQ(el, knownKey) {
    var known = itemByKey(knownKey);
    var asks = ITEMS.filter(function (it) { return it.k !== knownKey; }).map(function (it) {
      var a = { k: it.k, label: it.label };
      if (isDiagramKey(it.k)) {
        a.figOK = Math.random() < 0.5;
        a.source = a.figOK ? el : figDistractor(el, it.k);
      }
      return a;
    });
    return { el: el, known: known, asks: asks };
  }
  function genQuiz() {
    var pool = selectedZs();
    if (!pool.length) { toast('先选至少一个元素再生成题目'); return; }
    var count = T.quizOpts.count || 5;
    var knownMode = T.quizOpts.known || 'random';
    var items = [], guard = 0;
    while (items.length < count && guard++ < 600) {
      var el = byZ(pool[Math.floor(Math.random() * pool.length)]);
      var cands = eligibleKnowns(el);
      if (!cands.length) continue;
      var key;
      if (knownMode === 'random') {
        key = cands[Math.floor(Math.random() * cands.length)].k;
      } else {
        var ok = false;
        cands.forEach(function (c) { if (c.k === knownMode) ok = true; });
        if (!ok) continue;
        key = knownMode;
      }
      items.push(makeCompositeQ(el, key));
    }
    if (!items.length) { toast('没有能用这个已知量出题的元素，换个已知量试试'); return; }
    T.quiz = { items: items, showAnswers: false };
    renderOutput();
    toast('已生成 ' + items.length + ' 道综合题，答案默认隐藏');
  }

  /* ---- 模式一：答案卡 ---- */
  function cardNavList() {
    var zs = selectedZs();
    return zs.length ? zs : D.ELEMENTS.map(function (e) { return e.z; });
  }
  function resolveCardKnown(el) {
    if (!T.cardKnownSel) return null;
    if (T.cardKnownSel === 'random') {
      var cands = eligibleKnowns(el);
      return cands.length ? cands[Math.floor(Math.random() * cands.length)].k : null;
    }
    return T.cardKnownSel;
  }
  function renderCard(out) {
    var el = byZ(T.current);
    var list = cardNavList();
    if (T.cardKnownKey === null && T.cardKnownSel) T.cardKnownKey = resolveCardKnown(el);
    var maskKey = T.cardKnownSel ? T.cardKnownKey : null;
    var core = coreOf(el);
    var head =
      '<div class="t-controls">' +
        '<button type="button" class="btn ghost sm" data-act="prev-el">‹ 上一个</button>' +
        '<label>当前元素 <select id="tCardEl">' +
          list.map(function (z) {
            var e2 = byZ(z);
            return '<option value="' + z + '"' + (z === el.z ? ' selected' : '') + '>' + z + ' ' + e2.sym + '（' + e2.name + '）</option>';
          }).join('') +
        '</select></label>' +
        '<button type="button" class="btn ghost sm" data-act="next-el">下一个 ›</button>' +
        '<span class="sep"></span>' +
        '<label>课堂遮罩 <select id="tCardKnown">' +
          '<option value=""' + (!T.cardKnownSel ? ' selected' : '') + '>不遮罩（全部可见）</option>' +
          '<option value="random"' + (T.cardKnownSel === 'random' ? ' selected' : '') + '>随机一个已知量</option>' +
          ITEMS.map(function (it) {
            return '<option value="' + it.k + '"' + (T.cardKnownSel === it.k ? ' selected' : '') + '>只显示：' + it.label + '</option>';
          }).join('') +
        '</select></label>' +
        '<button type="button" class="btn ghost sm" data-act="reveal-all">揭晓全部</button>' +
        '<label class="t-check"><input type="checkbox" id="tCardBig"' + (T.cardBig ? ' checked' : '') + '> 投屏大字</label>' +
      '</div>' +
      '<div class="t-controls"><span class="muted" style="font-weight:800">显示项：</span>' +
        ITEMS.map(function (it) {
          return '<label class="t-check"><input type="checkbox" class="t-show-item" data-k="' + it.k + '"' + (T.cardShow[it.k] ? ' checked' : '') + '> ' + it.label + '</label>';
        }).join('') +
      '</div>';
    var headCard =
      '<div class="t-card-head">' +
        '<div class="t-badge b-' + el.block + '"><span class="b-z">' + el.z + '</span><span class="b-sym">' + el.sym + '</span><span class="b-name">' + el.name + '</span></div>' +
        '<div class="t-head-meta">' +
          '<div class="t-elname">' + el.sym + ' · ' + el.name + '</div>' +
          '<div class="t-elmeta">第 ' + el.period + ' 周期 · 第 ' + el.group + ' 族 · ' + el.block + ' 区 · 电子层排布 ' + el.shellStr + (el.isException ? ' · ★ 排布特例' : '') + '</div>' +
        '</div>' +
      '</div>';
    var shownItems = ITEMS.filter(function (it) { return T.cardShow[it.k]; });
    var orderedItems = shownItems.slice();
    if (T.focusKey && T.cardShow[T.focusKey]) {
      orderedItems = shownItems.filter(function (it) { return it.k === T.focusKey; })
        .concat(shownItems.filter(function (it) { return it.k !== T.focusKey; }));
    }
    var itemsHtml = orderedItems.map(function (it) {
      var isFocus = it.k === T.focusKey;
      var masked = maskKey && it.k !== maskKey && !isFocus && !T.cardRevealed[it.k];
      return '<section class="t-item' + (T.cardBig ? ' big' : '') + (masked ? ' masked' : '') + (isFocus ? ' focus' : '') + '" data-k="' + it.k + '">' +
        (isFocus ? '<span class="focus-tag">★ 你选的这一项</span>' : '') +
        '<div class="t-masked-tag">已遮住 · 点这里揭晓</div>' +
        '<h3>' + it.label + '</h3>' +
        '<div class="t-item-body">' + itemHTML(el, it.k, false) + '</div>' +
      '</section>';
    }).join('');
    if (!itemsHtml) itemsHtml = '<div class="t-empty">显示项全关了，勾选至少一项再看。</div>';
    out.innerHTML = head + headCard +
      '<div class="t-items">' + itemsHtml + '</div>' +
      '<div class="t-note">' + elNote(el) + '</div>';
  }

  /* ---- 模式二：答案表 ---- */
  function shownTableItems() {
    var items = ITEMS.filter(function (it) { return T.tableShow[it.k]; });
    if (T.focusKey && T.tableShow[T.focusKey]) {
      items = items.filter(function (it) { return it.k === T.focusKey; })
        .concat(items.filter(function (it) { return it.k !== T.focusKey; }));
    }
    return items;
  }
  function renderTable(out) {
    var zs = selectedZs();
    var controls = '<div class="t-controls"><span class="muted" style="font-weight:800">显示列（十项里选）：</span>' +
      ITEMS.map(function (it) {
        return '<label class="t-check"><input type="checkbox" class="t-col-item" data-k="' + it.k + '"' + (T.tableShow[it.k] ? ' checked' : '') + '> ' + it.label + '</label>';
      }).join('') + '</div>';
    if (!zs.length) {
      out.innerHTML = controls + '<div class="t-empty">还没选元素。用上方元素网格多选，或点快捷按钮（如「只选特例 Cr·Cu」）批量选择。</div>';
      return;
    }
    var items = shownTableItems();
    if (!items.length) {
      out.innerHTML = controls + '<div class="t-empty">显示列全关了，勾选至少一列再看。</div>';
      return;
    }
    var head = '<tr>' + items.map(function (it, idx) {
      var lab = it.k === 'z' ? '原子序数' : it.label;
      return '<th' + (it.k === T.focusKey ? ' class="focus-col"' : '') + '>' + lab + '</th>';
    }).join('') + '</tr>';
    var body = zs.map(function (z) {
      var el = byZ(z);
      return '<tr data-z="' + el.z + '" title="点开该元素答案卡">' + items.map(function (it) {
        var cls = it.k === 'sym' ? 'c-sym' : '';
        var bodyHtml = itemHTML(el, it.k, true);
        if (it.k === 'shell') cls += ' mini';
        return '<td class="' + cls + '">' + bodyHtml + '</td>';
      }).join('') + '</tr>';
    }).join('');
    var focusBanner = T.focusKey
      ? '<div class="t-focus-banner">按【' + (FAB_SHORT[T.focusKey] || itemByKey(T.focusKey).label) + '】查到的综合答案：范围已确认，共 ' + zs.length + ' 个元素。首列金色是你选的项，其余各列是每个元素在综合题中的其他数据。</div>'
      : '';
    out.innerHTML = controls + focusBanner +
      '<div class="t-table-wrap"><table class="t-table"><thead>' + head + '</thead><tbody>' + body + '</tbody></table></div>' +
      '<p class="muted small">共 ' + zs.length + ' 个元素。提示：打印建议横向、A3 或小字号；图形列可取消勾选只打文字。</p>';
  }

  /* ---- 模式三：综合出题 ---- */
  function renderQuizMode(out) {
    var controls =
      '<div class="t-controls">' +
        '<label>题量 <select id="tQuizCount">' +
          [5, 10, 15, 20].map(function (n) {
            return '<option value="' + n + '"' + (T.quizOpts.count === n ? ' selected' : '') + '>' + n + ' 题</option>';
          }).join('') +
        '</select></label>' +
        '<label>已知量 <select id="tQuizKnown">' +
          '<option value="random"' + (T.quizOpts.known === 'random' ? ' selected' : '') + '>随机唯一项</option>' +
          ITEMS.map(function (it) {
            return '<option value="' + it.k + '"' + (T.quizOpts.known === it.k ? ' selected' : '') + '>固定为：' + it.label + '</option>';
          }).join('') +
        '</select></label>' +
        '<button type="button" class="btn primary sm" data-act="gen-quiz">生成综合题</button>' +
        '<button type="button" class="btn ghost sm" data-act="toggle-answers">' + (T.quiz.showAnswers ? '隐藏全部答案' : '显示全部答案') + '</button>' +
        '<span class="muted small">元素取自上方已选集合；已知量必须能唯一确定元素，达不到的组合会自动换题。</span>' +
      '</div>';
    if (!T.quiz.items.length) {
      out.innerHTML = controls + '<div class="t-empty">点「生成综合题」：每道题只给出一个已知量，其余 9 项空白待答（图形项判断对错），适合投影讲解或打印成练习。</div>';
      return;
    }
    var show = T.quiz.showAnswers;
    var html = T.quiz.items.map(function (q, qi) {
      var el = q.el;
      var asksHtml = q.asks.map(function (a) {
        if (isDiagramKey(a.k)) {
          return '<div class="t-ask"><div class="a-lab">' + a.label + '</div>' +
            '<div class="t-fig">' + itemHTML(a.source, a.k, true) + '</div>' +
            '<div class="t-judgeopts"><span>☐ √ 图正确</span><span>☐ × 图错误</span></div></div>';
        }
        return '<div class="t-ask"><div class="a-lab">' + a.label + '</div><div class="t-blankline">＿＿＿＿＿＿＿＿＿＿</div></div>';
      }).join('');
      var ansHtml = '';
      if (show) {
        var lis = q.asks.map(function (a) {
          if (isDiagramKey(a.k)) {
            return '<li><b>' + a.label + '</b>：判断为「' + (a.figOK ? '图正确' : '图错误') + '」' +
              (a.figOK ? '（所给图确实是该元素的）' : '（所给图实际是 ' + a.source.sym + ' 的，正确答案见下图）<div class="mini">' + itemHTML(el, a.k, true) + '</div>') + '</li>';
          }
          return '<li><b>' + a.label + '</b>：' + itemPlain(el, a.k) + '</li>';
        }).join('');
        ansHtml = '<div class="t-ans"><h4>参考答案（' + el.sym + ' · ' + el.name + '）</h4><ol>' + lis + '</ol></div>';
      }
      return '<div class="t-qcard">' +
        '<div class="t-qhead">第 ' + (qi + 1) + ' 题 · 综合题<span>已知一个量，请写出其余 9 项；带图的项判断所给图是否正确。</span></div>' +
        '<div class="t-known"><div><span class="k-tag">已知</span> <span class="k-name">' + q.known.label + '</span></div>' +
          '<div class="k-val">' + itemHTML(el, q.known.k, true) + '</div></div>' +
        '<div class="t-asks">' + asksHtml + '</div>' +
        ansHtml +
      '</div>';
    }).join('');
    out.innerHTML = controls + html;
  }

  /* ---- 模式四：推导讲评 ---- */
  function buildDeriveSteps(el) {
    var cum = 0;
    var segs = el.orbitals.map(function (o) {
      cum += o.e;
      return o.label + '<sup>' + o.e + '</sup>（累计 ' + cum + '）';
    });
    var byShell = {};
    el.orbitals.forEach(function (o) {
      (byShell[o.n] = byShell[o.n] || []).push(o.label + '<sup>' + o.e + '</sup>');
    });
    var shellLines = el.shells.map(function (c, i) {
      var letters = ['K', 'L', 'M', 'N'];
      return '<div><b>' + letters[i] + ' 层（n=' + (i + 1) + '）</b>：' + (byShell[i + 1] || []).join(' + ') + ' = ' + c + ' 个电子</div>';
    }).join('');
    var steps = [
      { t: '数清电子', h: '<div class="bigflow">' + el.z + ' 号 ' + el.sym + '（' + el.name + '）。中性原子的电子总数 = 质子数 = <b>' + el.z + ' 个</b>，接下来要把这 ' + el.z + ' 个电子安排进轨道。</div>' },
      { t: '按填充顺序排', h: '<div class="bigflow">' + segs.join(' → ') + '。</div><p>填充顺序口诀：1s → 2s → 2p → 3s → 3p → 4s → 3d → 4p；同一能级组内先单占空轨道，再配对（洪特规则）。</p>' }
    ];
    if (el.isException) {
      steps.push({ t: '★ 特例这一步别漏', h: '<div class="bigflow">' + (el.z === 24
        ? '按顺序填到 3d 会出现 4s<sup>2</sup> 3d<sup>4</sup>，但铬把 1 个 4s 电子搬进 3d，凑成<strong>半满的 3d<sup>5</sup></strong>（5 个盒子各占 1 个、全部平行），更稳定，所以实际排布是 3d<sup>5</sup> 4s<sup>1</sup>。'
        : '按顺序填到 3d 会出现 4s<sup>2</sup> 3d<sup>9</sup>，但铜把 1 个 4s 电子搬进 3d，凑成<strong>全满的 3d<sup>10</sup></strong>（10 个电子两两配对），更稳定，所以实际排布是 3d<sup>10</sup> 4s<sup>1</sup>。') + '</div>' });
    }
    steps.push({ t: '写出核外排布式', h: '<div class="bigflow">基态原子核外排布式：<strong>' + el.full + '</strong></div><p>验算：把上标全部加起来 = ' + el.z + '，必须与原子序数相等。</p>' });
    var core = coreOf(el);
    steps.push({ t: '简化排布式', h: '<div class="bigflow">' + (core
      ? '[' + core.sym + '] 核心 + ' + el.simplified.replace('[' + core.sym + ']', '').trim() + '<br>简化排布式：<strong>' + el.simplified + '</strong>'
      : '<strong>' + el.simplified + '</strong>（氦没有内层可省略，它本身就是完整式）') + '</div><p>[' + (core ? core.sym : el.sym) + '] 这一段代表与 ' + (core ? core.sym : el.sym) + ' 相同的 ' + (core ? core.z : el.z) + ' 个内层电子；剩下的按层数由低到高书写（3d 写在 4s 前）。</p>' });
    steps.push({ t: '价电子排布式', h: '<div class="bigflow">价电子排布式：<strong>' + el.valence + '</strong></div><p>' + (el.block === 'd'
      ? el.sym + ' 属于 d 区，价层是 (n−1)d 与 ns，两部分都要算。'
      : el.sym + ' 在第 ' + el.period + ' 周期，价电子只看该层 ns、np。' ) + '</p><p>' + elNote(el) + '</p>' });
    steps.push({ t: '轨道盒·数未成对', h: orbRowsHTML(el.orbitals, false) + '<p>' + unpairedBreakdown(el) + '合计 <b>' + el.unpaired + ' 个未成对电子 · ' + el.pairs + ' 对成对电子</b>。</p>' });
    steps.push({ t: '原子结构示意图', h: '<div class="t-shell-wrap">' + shellSVG(el) + '</div><div class="t-shell-list">' + shellLines + '</div><p>结构示意图：圆心写核电荷数 + ' + el.z + '，每个电子层放相应数目的电子点。</p>' });
    return steps;
  }
  function renderDerive(out) {
    var el = byZ(T.current);
    var steps = buildDeriveSteps(el);
    if (T.deriveStep < 0) T.deriveStep = 0;
    if (T.deriveStep > steps.length - 1) T.deriveStep = steps.length - 1;
    var st = steps[T.deriveStep];
    var controls =
      '<div class="t-controls">' +
        '<button type="button" class="btn ghost sm" data-act="prev-el">‹ 上一个元素</button>' +
        '<label>当前元素 <select id="tCardEl">' +
          cardNavList().map(function (z) {
            var e2 = byZ(z);
            return '<option value="' + z + '"' + (z === el.z ? ' selected' : '') + '>' + z + ' ' + e2.sym + '（' + e2.name + '）</option>';
          }).join('') +
        '</select></label>' +
        '<button type="button" class="btn ghost sm" data-act="next-el">下一个元素 ›</button>' +
        '<span class="sep"></span>' +
        '<button type="button" class="btn ghost sm" data-act="derive-prev"' + (T.deriveStep === 0 ? ' disabled' : '') + '>‹ 上一步</button>' +
        '<span class="muted" style="font-weight:800">第 ' + (T.deriveStep + 1) + ' / ' + steps.length + ' 步</span>' +
        '<button type="button" class="btn ghost sm" data-act="derive-next"' + (T.deriveStep === steps.length - 1 ? ' disabled' : '') + '>下一步 ›</button>' +
        '<button type="button" class="btn ghost sm" data-act="derive-restart">回到第一步</button>' +
      '</div>';
    var dots = '<div class="t-derive-steps">' + steps.map(function (s, i) {
      return '<button type="button" data-act="derive-go" data-step="' + i + '"' + (i === T.deriveStep ? ' class="on"' : '') + '>' + (i + 1) + ' · ' + s.t + '</button>';
    }).join('') + '</div>';
    out.innerHTML = controls + dots +
      '<div class="t-derive-card"><h3>' + el.sym + ' · ' + st.t + '</h3>' + st.h + '</div>';
  }

  /* ---- 输出调度 / 純文本 ---- */
  function renderOutput() {
    var out = $('tOutput');
    if (!out) return;
    document.querySelectorAll('#tModeTabs button').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-tmode') === T.mode);
    });
    if (T.mode === 'card') renderCard(out);
    else if (T.mode === 'table') renderTable(out);
    else if (T.mode === 'quiz') renderQuizMode(out);
    else renderDerive(out);
  }
  function plainForMode() {
    var lines = [], i;
    if (T.mode === 'card') {
      var el = byZ(T.current);
      lines.push('【排布大师教师端 · 答案卡】' + el.z + ' 号 ' + el.sym + '（' + el.name + '）');
      var cardItems = ITEMS.filter(function (it) { return T.cardShow[it.k]; });
      if (T.focusKey) cardItems.sort(function (a, b) { return a.k === T.focusKey ? -1 : (b.k === T.focusKey ? 1 : 0); });
      cardItems.forEach(function (it) { lines.push(it.label + '：' + itemPlain(el, it.k)); });
      lines.push('要点：' + stripTags(elNote(el)));
    } else if (T.mode === 'table') {
      var items = shownTableItems();
      var zs = selectedZs();
      lines.push('【排布大师教师端 · 答案表】');
      if (T.focusKey) lines.push('查询项：' + itemByKey(T.focusKey).label + '（首列）；其余列为综合答案数据。');
      lines.push(items.map(function (it) { return it.label; }).join('\t'));
      zs.forEach(function (z) {
        var el = byZ(z);
        lines.push(items.map(function (it) { return itemPlain(el, it.k); }).join('\t'));
      });
    } else if (T.mode === 'quiz') {
      lines.push('【排布大师教师端 · 综合出题】共 ' + T.quiz.items.length + ' 题');
      T.quiz.items.forEach(function (q, qi) {
        lines.push('第 ' + (qi + 1) + ' 题（答案元素 ' + q.el.sym + '）已知：' + q.known.label + ' = ' + itemPlain(q.el, q.known.k));
        q.asks.forEach(function (a) {
          if (isDiagramKey(a.k)) {
            lines.push('  ' + a.label + '：判断所给图（' + (a.source.sym) + '的图）对错 → 答案：' + (a.figOK ? '图正确' : '图错误'));
          } else {
            lines.push('  ' + a.label + '：＿＿＿＿（答案：' + itemPlain(q.el, a.k) + '）');
          }
        });
      });
    } else {
      var el2 = byZ(T.current);
      var steps = buildDeriveSteps(el2);
      lines.push('【排布大师教师端 · 推导讲评】' + el2.z + ' 号 ' + el2.sym + '（' + el2.name + '）');
      steps.forEach(function (s, i) {
        lines.push((i + 1) + '. ' + s.t + '：' + stripTags(s.h).replace(/\s+/g, ' ').trim());
      });
    }
    return lines.join('\n');
  }
  function copyPlainText() {
    var txt = plainForMode();
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = txt;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); toast('✓ 答案文本已复制'); }
      catch (e) { toast('复制失败，请长按输出区手动选中文字'); }
      ta.remove();
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(function () { toast('✓ 答案文本已复制'); }, fallback);
    } else fallback();
  }
  function downloadPlainText() {
    try {
      var blob = new Blob([plainForMode()], { type: 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = '排布大师-教师答案.txt';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 600);
      toast('✓ 已开始下载 .txt');
    } catch (e) { toast('下载失败，请改用复制'); }
  }

  /* ---- 事件绑定（委托） ---- */
  function moveCurrent(dir) {
    var list = cardNavList();
    var idx = list.indexOf(T.current);
    if (idx < 0) idx = 0;
    idx = (idx + dir + list.length) % list.length;
    T.current = list[idx];
    T.deriveStep = 0;
    T.cardKnownKey = null;
    T.cardRevealed = {};
    saveT();
    renderTiles();
    renderOutput();
  }
  document.addEventListener('click', function (e) {
    var t = e.target;
    function closest(sel) {
      var n = t;
      while (n && n.nodeType === 1) {
        if (n.matches && n.matches(sel)) return n;
        n = n.parentElement;
      }
      return null;
    }
    if (closest('#tFabBall,#tFabClose')) { toggleFab(); return; }
    var fabPanel = $('tFabPanel');
    if (fabPanel && !fabPanel.hidden && !closest('#tFabWrap')) fabPanel.hidden = true;
    var fabTile = closest('.fab-tile[data-z]');
    if (fabTile) {
      var z = +fabTile.getAttribute('data-z');
      if (T.selected[z]) delete T.selected[z]; else T.selected[z] = true;
      T.current = z;
      T.deriveStep = 0;
      T.cardKnownKey = null;
      T.cardRevealed = {};
      saveT();
      renderTiles();
      renderOutput();
      return;
    }
    var qType = closest('[data-qtype]');
    if (qType) {
      T.queryType = qType.getAttribute('data-qtype');
      T.querySearch = '';
      var qsInput = $('tQSearch');
      if (qsInput) qsInput.value = '';
      saveT();
      renderQueryTypes();
      renderQueryValues();
      return;
    }
    var qVal = closest('[data-qzs]');
    if (qVal) {
      applyQueryValue(qVal.getAttribute('data-qk'), qVal.getAttribute('data-qzs').split(',').map(Number));
      return;
    }
    var tRow = closest('#tOutput tbody tr[data-z]');
    if (tRow) {
      T.current = +tRow.getAttribute('data-z');
      T.mode = 'card';
      T.deriveStep = 0;
      T.cardKnownKey = null;
      T.cardRevealed = {};
      if (T.focusKey) T.cardRevealed[T.focusKey] = true;
      saveT();
      renderTiles();
      renderOutput();
      try { window.scrollTo(0, 0); } catch (e) {}
      return;
    }
    var fabFact = closest('[data-fact]');
    if (fabFact) {
      moveCurrent(fabFact.getAttribute('data-fact') === 'next' ? 1 : -1);
      return;
    }
    var preset = closest('[data-preset]');
    if (preset) { applyPreset(preset.getAttribute('data-preset')); return; }
    var tab = closest('[data-tmode]');
    if (tab) {
      T.mode = tab.getAttribute('data-tmode');
      saveT();
      renderOutput();
      return;
    }
    var maskedItem = closest('.t-item.masked');
    if (maskedItem) {
      T.cardRevealed[maskedItem.getAttribute('data-k')] = true;
      renderOutput();
      return;
    }
    var btn = closest('[data-act]');
    if (!btn || btn.disabled) return;
    var act = btn.getAttribute('data-act');
    if (act === 'prev-el') moveCurrent(-1);
    else if (act === 'next-el') moveCurrent(1);
    else if (act === 'reveal-all') {
      ITEMS.forEach(function (it) { T.cardRevealed[it.k] = true; });
      renderOutput();
    }
    else if (act === 'gen-quiz') genQuiz();
    else if (act === 'toggle-answers') { T.quiz.showAnswers = !T.quiz.showAnswers; renderOutput(); }
    else if (act === 'derive-prev') { T.deriveStep = Math.max(0, T.deriveStep - 1); renderOutput(); }
    else if (act === 'derive-next') { T.deriveStep = T.deriveStep + 1; renderOutput(); }
    else if (act === 'derive-restart') { T.deriveStep = 0; renderOutput(); }
    else if (act === 'derive-go') { T.deriveStep = +btn.getAttribute('data-step') || 0; renderOutput(); }
  });
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (!t || !t.id && !t.classList) return;
    if (t.id === 'tCardEl') {
      T.current = clampZ(t.value);
      T.deriveStep = 0;
      T.cardKnownKey = null;
      T.cardRevealed = {};
      saveT();
      renderTiles();
      renderOutput();
    } else if (t.id === 'tCardKnown') {
      T.cardKnownSel = t.value;
      T.cardKnownKey = null;
      T.cardRevealed = {};
      renderOutput();
    } else if (t.id === 'tCardBig') {
      T.cardBig = t.checked;
      renderOutput();
    } else if (t.id === 'tQuizCount') {
      T.quizOpts.count = +t.value || 5;
    } else if (t.id === 'tQuizKnown') {
      T.quizOpts.known = t.value;
    } else if (t.classList && t.classList.contains('t-show-item')) {
      T.cardShow[t.getAttribute('data-k')] = t.checked;
      saveT();
      renderOutput();
    } else if (t.classList && t.classList.contains('t-col-item')) {
      T.tableShow[t.getAttribute('data-k')] = t.checked;
      saveT();
      renderOutput();
    }
  });
  $('tRangeApply').addEventListener('click', function () {
    var a = clampZ($('tFrom').value), b = clampZ($('tTo').value);
    if (a > b) { var tmp = a; a = b; b = tmp; }
    T.selected = {};
    for (var z = a; z <= b; z++) T.selected[z] = true;
    T.current = a;
    T.deriveStep = 0;
    saveT();
    renderTiles();
    renderOutput();
    toast('已选 ' + a + '—' + b + ' 号，共 ' + (b - a + 1) + ' 个元素');
  });
  $('tQSearch').addEventListener('input', function () {
    T.querySearch = this.value;
    renderQueryValues();
  });
  $('tFabSearch').addEventListener('input', function () {
    T.search = this.value;
    renderTiles();
  });
  $('tCopyBtn').addEventListener('click', copyPlainText);
  $('tDlBtn').addEventListener('click', downloadPlainText);
  $('tPrintBtn').addEventListener('click', function () {
    try { window.print(); } catch (e) { toast('请用浏览器菜单的打印功能'); }
  });

  loadT();
  renderTiles();
  renderQueryTypes();
  renderQueryValues();
  renderOutput();
  window.__teacherState = function () {
    return {
      selected: selectedZs(), current: T.current, mode: T.mode,
      quiz: T.quiz, deriveStep: T.deriveStep, focus: T.focusKey, queryType: T.queryType, scopeText: (document.getElementById('tFabScope') || {}).textContent || '', T: T
    };
  };
})();
