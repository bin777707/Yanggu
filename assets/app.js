/* 排布大师 · 交互逻辑 */
(function () {
  'use strict';
  var D = window.PAIBU;
  var $ = function (id) { return document.getElementById(id); };
  function stripHTML(html) { return String(html).replace(/<[^>]+>/g, ''); }
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function scrollToEl(el) { try { if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {} }
  function clampZ(v) { v = parseInt(v, 10); if (isNaN(v)) v = 1; return Math.max(1, Math.min(36, v)); }

  /* ================= 本地进度 ================= */
  var STORE_KEY = 'paibu.progress.v1';
  var BEST_KEY = 'paibu.best.v1';
  var progress = {};
  var best = {};
  try { progress = JSON.parse(localStorage.getItem(STORE_KEY) || '{}'); } catch (e) { progress = {}; }
  try { best = JSON.parse(localStorage.getItem(BEST_KEY) || '{}'); } catch (e) { best = {}; }
  function saveProgress() { try { localStorage.setItem(STORE_KEY, JSON.stringify(progress)); } catch (e) {} }
  function saveBest() { try { localStorage.setItem(BEST_KEY, JSON.stringify(best)); } catch (e) {} }
  function progOf(z) { return progress[z] || { c: 0, w: 0 }; }
  function isMastered(z) { var p = progOf(z); return p.c >= 3 && (p.c - p.w) >= 2; }
  function updateHeaderStats() {
    var mastered = 0, seen = 0;
    D.ELEMENTS.forEach(function (el) {
      var p = progOf(el.z);
      if (p.c + p.w > 0) seen++;
      if (isMastered(el.z)) mastered++;
    });
    $('statMastered').textContent = mastered;
    $('statSeen').textContent = seen;
  }

  /* ================= 原子结构示意图 (SVG) ================= */
  var SHELL_LETTERS = ['K', 'L', 'M', 'N'];
  var SHELL_COLORS = ['#38d6f5', '#2dd4bf', '#fbbf24', '#fb7185'];
  function shellDiagramSVG(el) {
    var cx = 130, cy = 130, shells = el.shells, parts = [], i, k;
    parts.push('<svg viewBox="0 0 260 260" role="img" aria-label="' + el.sym + ' 的结构示意图：' + el.shellStr + '">');
    for (i = 0; i < shells.length; i++) {
      var r = 34 + i * 31;
      parts.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + SHELL_COLORS[i] + '" stroke-opacity=".45" stroke-width="1.6"/>');
      var n = shells[i];
      for (k = 0; k < n; k++) {
        var ang = (-90 + k * 360 / Math.max(n, 1) + i * 14) * Math.PI / 180;
        var x = (cx + r * Math.cos(ang)).toFixed(1), y = (cy + r * Math.sin(ang)).toFixed(1);
        parts.push('<circle cx="' + x + '" cy="' + y + '" r="4.6" fill="' + SHELL_COLORS[i] + '" stroke="#06121f" stroke-width="1.2"/>');
      }
      var lx = (cx + (r + 4) * 0.7071).toFixed(1), ly = (cy - (r + 4) * 0.7071).toFixed(1);
      parts.push('<text x="' + lx + '" y="' + ly + '" fill="' + SHELL_COLORS[i] + '" font-size="13" font-weight="700">' + SHELL_LETTERS[i] + '</text>');
    }
    parts.push('<circle cx="' + cx + '" cy="' + cy + '" r="21" fill="#0e7490" stroke="#38d6f5" stroke-width="1.5"/>');
    parts.push('<text x="' + cx + '" y="' + (cy + 6) + '" text-anchor="middle" fill="#fff" font-size="16" font-weight="800">' + el.sym + '</text>');
    parts.push('</svg>');
    return parts.join('');
  }

  /* ================= 轨道盒渲染 ================= */
  function arrow(spin) {
    return spin === 'up' ? '<span class="spin-up">↑</span>' : '<span class="spin-down">↓</span>';
  }
  /* placedMap: { '2p': [{up:true,down:false}, ...按盒子], ... } */
  function boxesHTML(orb, placed, justFilledBox) {
    var boxes = D.BOXES[orb.type], out = '', i;
    var arr = (placed && placed[orb.label]) || [];
    for (i = 0; i < boxes; i++) {
      var cell = arr[i] || {};
      var inner = (cell.up ? arrow('up') : '') + (cell.down ? arrow('down') : '');
      var cls = 'obox' + (justFilledBox === i ? ' just-filled' : '');
      out += '<span class="' + cls + '">' + inner + '</span>';
    }
    return out;
  }
  function fullPlacedMap(orbs) {
    var seq = D.placementSequence(orbs), map = {};
    seq.forEach(function (p) {
      if (!map[p.orb]) map[p.orb] = [];
      if (!map[p.orb][p.box]) map[p.orb][p.box] = {};
      map[p.orb][p.box][p.spin] = true;
    });
    return map;
  }
  function orbitalRowsHTML(orbs, placedMap, currentLabel, lastPlacement) {
    return orbs.map(function (orb) {
      var placedCount = 0;
      var arr = (placedMap && placedMap[orb.label]) || [];
      arr.forEach(function (c) { if (c && (c.up || c.down)) placedCount += (c.up ? 1 : 0) + (c.down ? 1 : 0); });
      var rowCls = 'orb-row';
      if (currentLabel === orb.label) rowCls += ' current';
      else if (placedCount >= orb.e && orb.e > 0) rowCls += ' done';
      else if (placedCount === 0) rowCls += ' future';
      var jf = (lastPlacement && lastPlacement.orb === orb.label) ? lastPlacement.box : -1;
      return '<div class="' + rowCls + '">' +
        '<span class="orb-label">' + orb.label + '</span>' +
        boxesHTML(orb, placedMap, jf) +
        '<span class="orb-count">' + placedCount + ' / ' + orb.e + ' 个</span></div>';
    }).join('');
  }
  function miniBoxesHTML(orb) {
    return '<span class="mini-boxes"><span class="mini-label">' + orb.label + '<sup>' + orb.e + '</sup></span>' +
      boxesHTML(orb, fullPlacedMap([orb]), -1).replace(/class="obox"/g, 'class="mbox"') + '</span>';
  }
  function unpairedBreakdown(orbs) {
    var segs = [];
    orbs.forEach(function (o) {
      var u = D.unpairedOf(o);
      if (u > 0) segs.push('<strong>' + o.label + '<sup>' + o.e + '</sup></strong> 中有 ' + u + ' 个未成对电子');
    });
    return segs.length ? segs.join('；') : '所有轨道盒里的电子都两两配对了，未成对电子为 0';
  }

  /* ================= 首屏铁原子 ================= */
  $('heroAtomSvg').innerHTML = shellDiagramSVG(D.byZ(26));

  /* ================= 互动填充演示 ================= */
  var simZ = 26, simStep = 0, simTimer = null;
  function simElement() { return D.byZ(simZ); }
  function simSequence() { return D.placementSequence(simElement().orbitals); }

  function simNoteText(el, seq, step) {
    if (step === 0) {
      return el.z + ' 号' + el.sym + '（' + el.name + '）的原子里有 <strong>' + el.z + ' 个电子</strong>。点「下一步」，按填充顺序 1s → 2s → 2p → 3s → 3p → 4s → 3d → 4p 逐个放进去。';
    }
    var last = seq[step - 1];
    if (step >= seq.length) {
      var extra = '';
      if (el.z === 24) extra = ' 铬的特例：按顺序本该是 4s<sup>2</sup> 3d<sup>4</sup>，但它把 1 个 4s 电子让给了 3d，凑成半满的 3d<sup>5</sup>——更稳定，所以排布式里出现了 4s<sup>1</sup> 3d<sup>5</sup>。';
      if (el.z === 29) extra = ' 铜的特例：3d 凑满 10 个电子（全满），把 1 个电子留在 4s，得到 4s<sup>1</sup> 3d<sup>10</sup>——全满构型更稳定。';
      return '✅ 全部放完！' + el.sym + ' 共 ' + el.z + ' 个电子：' + D.fullHTML(el.orbitals) + '。' + extra + '（也可以点“上一步”回看某一步。）';
    }
    if (last.spin === 'down') {
      return '第 ' + step + ' 个电子进入 ' + last.orb + ' 的第 ' + (last.box + 1) + ' 个盒子。因为这个盒子已经住了一个 ↑，只能配自旋相反的 ↓ —— 这就是<strong>泡利不相容原理</strong>：同轨道最多 2 个电子。';
    }
    /* spin up */
    var isFirstInOrb = last.box === 0 && (step === 1 || seq[step - 2].orb !== last.orb);
    if (isFirstInOrb && last.orb === '3d') {
      return '第 ' + step + ' 个电子开始填 <strong>3d</strong>。注意它排在 4s 后面：4s 的能量比 3d 低，所以先填满 4s 再填 3d —— 填充顺序不是按层数 1、2、3、4 老老实实排。';
    }
    if (isFirstInOrb) {
      return '第 ' + step + ' 个电子开始填 <strong>' + last.orb + '</strong> 能级，先在第一个盒子里单占一个 ↑。';
    }
    if (last.type === 's') {
      return '第 ' + step + ' 个电子进入 ' + last.orb + '。s 轨道只有 1 个盒子，它是该盒子里的第' + (last.box === 0 ? '一个' : '二个') + '电子。';
    }
    return '第 ' + step + ' 个电子在 ' + last.orb + ' 里单占第 ' + (last.box + 1) + ' 个空盒子，自旋朝上（↑），与前面盒子里的电子自旋平行—— 这就是<strong>洪特规则</strong>：等能量轨道先单占，轮完了才配对。';
  }

  function renderSim() {
    var el = simElement();
    var seq = simSequence();
    $('simSym').textContent = el.sym;
    $('simName').textContent = el.name;
    $('simZ').textContent = el.z;
    $('simRange').value = el.z;
    document.querySelectorAll('[data-sim-z]').forEach(function (b) {
      b.classList.toggle('active', parseInt(b.getAttribute('data-sim-z'), 10) === el.z);
    });

    var placedSeq = seq.slice(0, simStep);
    var placedMap = {};
    placedSeq.forEach(function (p) {
      if (!placedMap[p.orb]) placedMap[p.orb] = [];
      if (!placedMap[p.orb][p.box]) placedMap[p.orb][p.box] = {};
      placedMap[p.orb][p.box][p.spin] = true;
    });
    var current = simStep < seq.length ? seq[simStep].orb : null;
    var lastP = simStep > 0 ? seq[simStep - 1] : null;
    $('simBoxes').innerHTML = orbitalRowsHTML(el.orbitals, placedMap, current, lastP);

    var counts = {};
    placedSeq.forEach(function (p) { counts[p.orb] = (counts[p.orb] || 0) + 1; });
    var arrText = el.orbitals.filter(function (o) { return counts[o.label] > 0; })
      .map(function (o) { return o.label + '<sup>' + counts[o.label] + '</sup>'; }).join(' ');
    $('simArrText').innerHTML = simStep === 0 ? '—— 还没放任何电子 ——' : arrText;
    $('simNote').innerHTML = simNoteText(el, seq, simStep);
    $('simProgressFill').style.width = (seq.length ? (simStep / seq.length) * 100 : 0) + '%';
    $('simStepLabel').textContent = '已放 ' + simStep + ' / ' + seq.length + ' 个电子';

    if (current) {
      var curOrb = el.orbitals.filter(function (o) { return o.label === current; })[0];
      $('simExtra').innerHTML = '正在填：<strong>' + curOrb.label + '</strong>（' + D.BOXES[curOrb.type] + ' 个盒子，最多 ' + D.CAP[curOrb.type] + ' 个电子）' +
        (counts[current] ? '，本能级已放 ' + counts[current] + ' 个' : '，马上开始放第 1 个');
    } else if (simStep >= seq.length) {
      $('simExtra').innerHTML = '简化排布式：<strong>' + el.simplified + '</strong> · 电子层排布：<strong>' + el.shellStr + '</strong> · 未成对电子 <strong>' + el.unpaired + ' 个</strong>。';
    } else {
      $('simExtra').innerHTML = '';
    }
    $('simPrev').disabled = simStep <= 0;
    $('simNext').disabled = simStep >= seq.length;
  }
  function stopSimPlay() {
    if (simTimer) { clearInterval(simTimer); simTimer = null; }
    $('simPlay').textContent = '▶ 自动播放';
  }
  function setSimZ(z) { stopSimPlay(); simZ = clampZ(z); simStep = 0; renderSim(); }
  $('simRange').addEventListener('input', function (e) { setSimZ(e.target.value); });
  document.querySelectorAll('[data-sim-z]').forEach(function (b) {
    b.addEventListener('click', function () { setSimZ(b.getAttribute('data-sim-z')); });
  });
  $('simReset').addEventListener('click', function () { stopSimPlay(); simStep = 0; renderSim(); });
  $('simPrev').addEventListener('click', function () { stopSimPlay(); if (simStep > 0) { simStep--; renderSim(); } });
  $('simNext').addEventListener('click', function () {
    stopSimPlay();
    if (simStep < simSequence().length) { simStep++; renderSim(); }
  });
  $('simPlay').addEventListener('click', function () {
    if (simTimer) { stopSimPlay(); return; }
    if (simStep >= simSequence().length) simStep = 0;
    $('simPlay').textContent = '⏸ 暂停';
    simTimer = setInterval(function () {
      if (simStep < simSequence().length) { simStep++; renderSim(); }
      if (simStep >= simSequence().length) stopSimPlay();
    }, 620);
    renderSim();
  });
  renderSim();

  /* ================= 离子演示 ================= */
  var IONS = [
    { label: 'Na → Na⁺', z: 11, charge: 1, note: '失去唯一的 3s 电子后只剩 10 个电子，电子层排布与氖原子相同（2·8），但核内仍是 11 号质子。' },
    { label: 'Mg → Mg²⁺', z: 12, charge: 2, note: '两个 3s 电子都失去，剩下完整的内层 1s<sup>2</sup> 2s<sup>2</sup> 2p<sup>6</sup>。' },
    { label: 'Al → Al³⁺', z: 13, charge: 3, note: '先失 3p<sup>1</sup>，再失 3s<sup>2</sup>——最外层的电子先走。' },
    { label: 'Cl → Cl⁻', z: 17, charge: -1, note: '得到 1 个电子补进 3p，3p<sup>6</sup> 填满，达到氩的稳定构型（18 个电子）。' },
    { label: 'S → S²⁻', z: 16, charge: -2, note: '得到 2 个电子，同样补满 3p<sup>6</sup>。' },
    { label: 'Fe → Fe²⁺', z: 26, charge: 2, note: '<strong>先失去最外层的 4s<sup>2</sup> 两个电子</strong>，3d<sup>6</sup> 不动，未成对电子仍为 4 个。常见误解是先失 3d，错在没分清“谁在最外层”。' },
    { label: 'Fe → Fe³⁺', z: 26, charge: 3, note: '在 Fe²⁺ 基础上再失去 1 个 3d 电子，得到半满的 3d<sup>5</sup>（5 个盒子各占 1 个 ↑），未成对电子变为 5 个——半满构型格外稳定。' },
    { label: 'Cu → Cu²⁺', z: 29, charge: 2, note: '先失去 4s<sup>1</sup>（本身就只有 1 个），再失去 1 个 3d 电子，得到 3d<sup>9</sup>，未成对电子 1 个。' }
  ];
  function renderIon(idx) {
    var sp = IONS[idx], base = D.byZ(sp.z);
    var orbs = D.ionOrbitals(base, sp.charge);
    var unpaired = orbs.reduce(function (s, o) { return s + D.unpairedOf(o); }, 0);
    var electrons = orbs.reduce(function (s, o) { return s + o.e; }, 0);
    $('ionResult').innerHTML =
      '<p class="ion-arr">' + base.sym + (sp.charge > 0 ? '<sup>' + sp.charge + '+' + '</sup>' : '<sup>' + (-sp.charge) + '−</sup>') +
      '：' + D.fullHTML(orbs) + '</p>' +
      '<p>电子总数 <strong style="color:var(--text)">' + electrons + '</strong>（失去/得到 ' + Math.abs(sp.charge) + ' 个）· 未成对电子 <strong style="color:var(--text)">' + unpaired + ' 个</strong></p>' +
      '<p>' + sp.note + '</p>';
    document.querySelectorAll('#ionChips button').forEach(function (b, i) {
      b.classList.toggle('active', i === idx);
      b.style.borderColor = i === idx ? 'var(--amber)' : '';
      b.style.color = i === idx ? 'var(--text)' : '';
    });
  }
  (function initIons() {
    var wrap = $('ionChips');
    IONS.forEach(function (sp, i) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'chip'; b.textContent = sp.label;
      b.addEventListener('click', function () { renderIon(i); });
      wrap.appendChild(b);
    });
    renderIon(5); /* 默认 Fe²⁺ */
  })();

  /* ================= 范围选择通用逻辑 ================= */
  function parsePreset(val, fromEl, toEl) {
    if (val === 'custom') {
      var a = clampZ(fromEl.value), b = clampZ(toEl.value);
      return a <= b ? [a, b] : [b, a];
    }
    if (val === 'special') return [21, 30];
    var clean = val.replace(/[^0-9-]/g, '');
    var parts = clean.split('-');
    return [clampZ(parts[0]), clampZ(parts[1])];
  }
  function bindRange(presetId, fromId, toId, wrapId, onChange) {
    var preset = $(presetId), wrap = $(wrapId);
    function sync() {
      wrap.hidden = preset.value !== 'custom';
      onChange(parsePreset(preset.value, $(fromId), $(toId)));
    }
    preset.addEventListener('change', sync);
    [fromId, toId].forEach(function (id) {
      $(id).addEventListener('change', function () { if (preset.value === 'custom') onChange(parsePreset('custom', $(fromId), $(toId))); });
    });
    sync();
    return function () { return parsePreset(preset.value, $(fromId), $(toId)); };
  }

  /* ================= 元素图鉴 ================= */
  var atlasRange = [1, 36], atlasBlock = 'all', selectedZ = 26;

  function renderAtlasGrid() {
    var q = ($('atlasSearch').value || '').trim().toLowerCase();
    var grid = $('atlasGrid');
    grid.innerHTML = D.ELEMENTS.map(function (el) {
      var inRange = el.z >= atlasRange[0] && el.z <= atlasRange[1];
      var inBlock = atlasBlock === 'all' || el.block === atlasBlock;
      var inSearch = !q || el.sym.toLowerCase().indexOf(q) >= 0 || el.name.indexOf(q) >= 0 || String(el.z) === q;
      var visible = inRange && inBlock && inSearch;
      var p = progOf(el.z);
      var badge = '';
      if (isMastered(el.z)) badge = '<span class="t-master full">✓精通</span>';
      else if (p.c + p.w > 0) badge = '<span class="t-master mid">练过 ' + (p.c + p.w) + '</span>';
      return '<button type="button" class="tile b-' + el.block + (el.z === selectedZ ? ' selected' : '') + (visible ? '' : ' out') +
        '" data-z="' + el.z + '" role="option" aria-selected="' + (el.z === selectedZ) + '">' +
        '<span class="t-z">' + el.z + '</span>' +
        (el.isException ? '<span class="t-star" title="电子排布特例">★</span>' : '') +
        '<div class="t-sym">' + el.sym + '</div><div class="t-name">' + el.name + '</div>' + badge + '</button>';
    }).join('');
    grid.querySelectorAll('.tile').forEach(function (t) {
      t.addEventListener('click', function () { selectElement(parseInt(t.getAttribute('data-z'), 10)); });
    });
    $('atlasRangeNote').textContent = '当前范围 ' + atlasRange[0] + '—' + atlasRange[1] + ' 号 · 共 ' + (atlasRange[1] - atlasRange[0] + 1) +
      ' 种元素（半透明卡片为范围/筛选项之外，点开仍可查看）。带 ★ 的是 Cr、Cu 两个特例元素。';
  }

  function lastOrbitalOf(el) { return el.orbitals[el.orbitals.length - 1].label; }
  function explainElement(el) {
    if (el.z === 24) return '铬的特例：按顺序会出现 4s<sup>2</sup> 3d<sup>4</sup>，但试验排布是 3d<sup>5</sup> 4s<sup>1</sup>。3d 半满（5 个电子分占 5 个盒子）能量更低，所以第 24 个电子不是补进 4s，而是去占空着的 3d 盒子。';
    if (el.z === 29) return '铜的特例：按顺序应是 4s<sup>2</sup> 3d<sup>9</sup>，实际为 3d<sup>10</sup> 4s<sup>1</sup>。3d 全满（10 个电子两两配对）更稳定，一个 4s 电子搬进 3d 补满它。';
    var zone = el.block === 'd' ? '最后一个在填的是 3d 轨道，它属于 d 区；价电子要把 (n−1)d 与 ns 一起算。'
      : el.block === 'p' ? '最后一个在填的是 ' + lastOrbitalOf(el) + ' 轨道，它属于 p 区；主族价电子只看最外层的 ns 和 np。'
      : '它在填 s 轨道、属于 s 区；价电子就是最外层的 ns 电子。';
    return '把 ' + el.z + ' 个电子按填充顺序 1s→2s→2p→3s→3p→4s→3d→4p 逐填一遍，第 ' + el.z + ' 个电子落在 ' + lastOrbitalOf(el) + '。' + zone;
  }

  function renderDetail() {
    var el = D.byZ(selectedZ);
    var p = progOf(el.z);
    var shellList = el.shells.map(function (c, i) {
      return '<div><b>' + SHELL_LETTERS[i] + ' 层（n=' + (i + 1) + '）</b>：' + c + ' 个电子</div>';
    }).join('');
    var naiveNote = '';
    if (el.isException) {
      naiveNote = '<div class="exception-flag">★ 特例提醒：若按填充顺序老实填，' + el.sym + ' 会是 ' + D.fullHTML(el.naiveOrbitals) +
        '；但实际排布把一个 4s 电子搬进 3d。考试遇到 24 / 29 要条件反射式地想到这一步。</div>';
    }
    $('atlasDetail').innerHTML =
      '<h3><span class="big-sym">' + el.sym + '</span> ' + el.name +
      '<span class="pill">第 ' + el.z + ' 号</span><span class="pill">第 ' + el.period + ' 周期</span>' +
      '<span class="pill">' + el.block + ' 区</span>' + (el.isException ? '<span class="pill" style="color:var(--amber);border-color:var(--amber)">★ 特例</span>' : '') + '</h3>' +
      '<dl>' +
      '<div class="kv"><dt>核外电子排布式</dt><dd>' + el.full + '</dd></div>' +
      '<div class="kv"><dt>简化排布式</dt><dd>' + el.simplified + '</dd></div>' +
      '<div class="kv"><dt>价电子排布式</dt><dd>' + el.valence + '</dd></div>' +
      '<div class="kv"><dt>电子层排布</dt><dd>' + el.shellStr + '</dd></div>' +
      '<div class="kv"><dt>未成对 / 成对电子</dt><dd>' + el.unpaired + ' 个未成对 · ' + pSafePairs(el) + ' 对成对</dd></div>' +
      '<div class="kv"><dt>练习记录</dt><dd>' + (p.c + p.w > 0 ? '答对 ' + p.c + ' · 答错 ' + p.w + (isMastered(el.z) ? ' · ✓ 已精通' : '') : '还没练过，去闯关里碰碰它') + '</dd></div>' +
      '</dl>' +
      '<p style="color:#c7dcee;margin:.7rem 0">' + explainElement(el) + '</p>' +
      '<p class="muted" style="margin:.4rem 0">未成对电子来源：' + unpairedBreakdown(el.orbitals) + '。</p>' +
      '<div class="detail-boxes">' + orbitalRowsHTML(el.orbitals, fullPlacedMap(el.orbitals), null, null) + '</div>' +
      '<div class="detail-shell">' + shellDiagramSVG(el) + '<div><div class="shell-list">' + shellList + '</div>' +
      '<p class="muted">结构示意图按主壳层汇总电子数；轨道盒则看每个能级的电子怎么占。</p></div></div>' +
      naiveNote +
      '<div style="display:flex;gap:.6rem;flex-wrap:wrap;margin-top:1rem">' +
      '<button type="button" class="btn btn-primary btn-sm" data-goto="sim">▶ 用动画演示它</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" data-goto="only">只练这个元素</button></div>';
    function pSafePairs(e) { return e.pairs; }
  }
  function selectElement(z) {
    selectedZ = clampZ(z);
    renderAtlasGrid();
    renderDetail();
  }
  $('atlasDetail').addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('[data-goto]') : null;
    if (!btn) return;
    var act = btn.getAttribute('data-goto');
    if (act === 'sim') {
      setSimZ(selectedZ);
      scrollToEl($('simulator'));
    } else if (act === 'only') {
      $('gameRangePreset').value = 'custom';
      $('gameCustomRange').hidden = false;
      $('gameFrom').value = selectedZ; $('gameTo').value = selectedZ;
      scrollToEl($('practice'));
      $('startBtn').focus({ preventScroll: true });
    }
  });

  var getAtlasRange = bindRange('atlasRangePreset', 'atlasFrom', 'atlasTo', 'atlasCustomRange', function (r) {
    atlasRange = r; renderAtlasGrid();
  });
  document.querySelectorAll('[data-block]').forEach(function (b) {
    b.addEventListener('click', function () {
      atlasBlock = b.getAttribute('data-block');
      document.querySelectorAll('[data-block]').forEach(function (x) { x.classList.toggle('active', x === b); });
      renderAtlasGrid();
    });
  });
  $('atlasSearch').addEventListener('input', renderAtlasGrid);
  selectElement(26);
  updateHeaderStats();

  /* ================= 游戏引擎 ================= */
  var mode = 'level'; /* level | timed */
  var game = null;

  function setMode(m) {
    mode = m;
    $('tabLevel').classList.toggle('active', m === 'level');
    $('tabTimed').classList.toggle('active', m === 'timed');
    $('tabLevel').setAttribute('aria-selected', m === 'level');
    $('tabTimed').setAttribute('aria-selected', m === 'timed');
    $('levelCountWrap').hidden = m !== 'level';
    $('timedDurationWrap').hidden = m !== 'timed';
    $('startBtn').textContent = m === 'level' ? '开始闯关' : '开始限时挑战';
    $('modeDesc').textContent = m === 'level'
      ? '闯关模式：从所选范围随机抽题，一轮题数选定后答完结算。答对 +10 分，连对越多额外加分越多（最高 +10）；每题答完后都有讲解，先看懂再点下一题。'
      : '限时挑战：时间耗尽自动结算。答对 +10 分并累计连击加分，答错连击清零、并扣 2 秒。选「不限时」可以点右上角「结束本轮」手动结算。';
    /* 题目区域在切换模式时不保留旧对局提示 */
    if (!game || !game.playing) { $('gamePlay').hidden = true; }
  }
  $('tabLevel').addEventListener('click', function () { setMode('level'); });
  $('tabTimed').addEventListener('click', function () { setMode('timed'); });

  var getGameRange = bindRange('gameRangePreset', 'gameFrom', 'gameTo', 'gameCustomRange', function () {});
  setMode('level');

  var QTYPE_LABEL = {
    full: '核外电子排布式', simplified: '简化电子排布式', valence: '价电子排布式',
    shells: '电子层排布', unpaired: '未成对电子数', identify: '由排布认元素'
  };

  function coreOf(el) {
    var core = null;
    D.NOBLES.forEach(function (nb) { if (nb.z < el.z) core = nb; });
    return core;
  }
  function fieldOf(elLike, type) {
    if (type === 'full') return D.fullHTML(elLike.orbitals);
    if (type === 'simplified') return D.simplifiedHTML(elLike);
    if (type === 'valence') return D.valenceHTML(elLike);
    return '';
  }
  function naiveFieldOf(el, type) {
    var fake = { z: el.z, sym: el.sym, name: el.name, block: el.block, period: el.period, orbitals: el.naiveOrbitals };
    return fieldOf(fake, type);
  }
  var EXTRA_NOTES = {
    Ga: '注意：3d<sup>10</sup> 已经填满、属于内层，主族价电子只看最外层的 4s<sup>2</sup> 4p<sup>1</sup>。',
    Zn: '锌在第四周期，但它“正在填”的轨道是 3d，所以归入 d 区：价电子是 (n−1)d 与 ns 一起，即 3d<sup>10</sup> 4s<sup>2</sup>。',
    He: '氦是特例：它只有第一层，1s<sup>2</sup> 填满 2 个电子就稳定了。'
  };

  function makeQuestion(el, type) {
    var q = { el: el, type: type };
    var z = el.z;
    function neighborZs() {
      var cand = [];
      [1, -1, 2, -2, 3, -3, 5, -5].forEach(function (d) { var nz = z + d; if (nz >= 1 && nz <= 36 && nz !== z) cand.push(nz); });
      return shuffle(cand);
    }
    function distractorValues(getVal, count, correctVal) {
      var vals = [], seen = {};
      if (correctVal !== undefined) seen[correctVal] = 1;
      function push(v) { if (v !== undefined && !seen[v]) { seen[v] = 1; vals.push(v); } }
      /* 特例元素把“没搬电子之前”的预期排布放进干扰项 */
      if (el.isException && (type === 'full' || type === 'simplified' || type === 'valence')) push(naiveFieldOf(el, type));
      neighborZs().forEach(function (nz) { push(getVal(D.byZ(nz))); });
      if (vals.length < count) {
        shuffle(D.ELEMENTS).forEach(function (e2) { if (vals.length < count) push(getVal(e2)); });
      }
      return vals.slice(0, count);
    }

    if (type === 'full' || type === 'simplified' || type === 'valence') {
      var correct = fieldOf(el, type);
      var distractors = distractorValues(function (e2) { return fieldOf(e2, type); }, 3, correct);
      q.options = shuffle([{ html: correct, plain: stripHTML(correct), correct: true }]
        .concat(distractors.map(function (d) { return { html: d, plain: stripHTML(d), correct: false }; })));
      q.answerPlain = stripHTML(correct);
      var last = lastOrbitalOf(el);
      if (type === 'full') {
        q.prompt = '写出 <strong>' + el.z + ' 号 · ' + el.sym + '（' + el.name + '）</strong> 的核外电子排布式？';
        q.promptSub = '共 ' + z + ' 个电子，按填充顺序 1s → 2s → 2p → 3s → 3p → 4s → 3d → 4p 逐填。';
        q.explanation = '按填充顺序填满 ' + z + ' 个电子就是：<strong>' + correct + '</strong>。第 ' + z + ' 个电子落在 ' + last + '，加总一遍上标正好是 ' + z + '。' +
          (el.isException ? '这题的陷阱就是“没搬家”的预期排布——' + el.sym + ' 是特例，实际排布中一个 4s 电子搬进了 3d，两个排布只有一字之差，看清上标。' : '') +
          (EXTRA_NOTES[el.sym] || '');
      } else if (type === 'simplified') {
        var core = coreOf(el);
        q.prompt = '写出 <strong>' + el.sym + '（' + el.name + '）</strong> 的简化电子排布式？';
        q.promptSub = core ? ('[' + core.sym + '] 附近藏着与它相同的内层电子——先想想它一共有几个电子。') : '氦的内层无可省略，它的排布式就从 1s 开始。';
        if (core) {
          var restCount = z - core.z;
          q.explanation = '[' + core.sym + '] 这一段代表与 ' + core.sym + ' 完全相同的内层 ' + core.z + ' 个电子；它后面的部分是剩余的 ' + restCount + ' 个电子，按层数由低到高书写（3d 在 4s 前面）：<strong>' + correct + '</strong>。' +
            (el.isException ? el.sym + ' 是特例：剩余部分的 4s 只有 1 个电子。' : '');
        } else {
          q.explanation = '氦的简化排布就是它自已的完整式：<strong>' + correct + '</strong>。';
        }
      } else {
        q.prompt = '写出 <strong>' + el.sym + '（' + el.name + '）</strong> 的价电子排布式？';
        q.promptSub = el.block === 'd' ? '过渡金属的价层是 (n−1)d 与 ns，一起算。' : '主族元素只看最高电子层的 ns 与 np。';
        q.explanation = '从完整排布中把“最外层参与成键”的电子留下就是价电子排布式：<strong>' + correct + '</strong>。' +
          (el.block === 'd' ? 'd 区元素价电子分布在 (n−1)d 与 ns 两个能级组里，写式时 (n−1)d 写在前。' : '本元素在第 ' + el.period + ' 周期，价电子全在第 ' + el.period + ' 层，所以只留该层的 s、p 部分。') +
          (EXTRA_NOTES[el.sym] || '');
      }
    } else if (type === 'shells') {
      var correctShells = el.shellStr;
      var distractors2 = distractorValues(function (e2) { return e2.shellStr; }, 3, correctShells);
      q.options = shuffle([{ html: correctShells, plain: correctShells, correct: true }]
        .concat(distractors2.map(function (d) { return { html: d, plain: d, correct: false }; })));
      q.answerPlain = correctShells;
      q.prompt = el.sym + '（' + el.name + '）的电子层排布（K · L · M · N）是？';
      q.promptSub = '结构示意图只按主壳层汇总：同一 n 的电子相加，不分 s / p / d。';
      var byShell = {};
      el.orbitals.forEach(function (o) { (byShell[o.n] = byShell[o.n] || []).push(o.label + '<sup>' + o.e + '</sup>'); });
      var breakdown = el.shells.map(function (c, i) {
        return SHELL_LETTERS[i] + '层（' + (byShell[i + 1] || []).join(' + ') + '）共 ' + c;
      }).join('；');
      q.explanation = breakdown + '。合计 ' + z + ' 个电子，和原子序数对上。注意 M 层（n=3）最多能装 18 个：' + el.sym + ' 的 3d 电子也算在 M 层里，别误以为 M 层上限是 8。';
    } else if (type === 'unpaired') {
      var correctNum = el.unpaired;
      var nums = {};
      [correctNum, correctNum + 1, correctNum - 1, correctNum + 2, correctNum - 2, correctNum + 3].forEach(function (v) {
        if (v >= 0) nums[v] = 1;
      });
      var numOpts = Object.keys(nums).map(Number);
      while (numOpts.length > 4) numOpts.splice(Math.floor(Math.random() * numOpts.length), 1);
      if (numOpts.indexOf(correctNum) < 0) numOpts[0] = correctNum;
      q.options = shuffle(numOpts.map(function (v) {
        return { html: v + ' 个', plain: v + ' 个', correct: v === correctNum };
      }));
      q.answerPlain = correctNum + ' 个';
      q.prompt = el.sym + '（' + el.name + '）有多少个未成对电子？';
      q.promptSub = '先按洪特规则画轨道盒：能量相同的盒子先单占，再配对，最后数落单的 ↑。';
      /* 取未成对贡献最大的能级组画迷你盒子 */
      var keyOrb = null, keyU = -1;
      el.orbitals.forEach(function (o) { var u = D.unpairedOf(o); if (u > keyU) { keyU = u; keyOrb = o; } });
      q.explanation = '逐盒画一遍：' + unpairedBreakdown(el.orbitals) + '，合计 <strong>' + correctNum + ' 个未成对电子</strong>。' +
        (keyOrb && keyU > 0 ? '以 ' + keyOrb.label + ' 为例：' + miniBoxesHTML(keyOrb) : '') +
        (el.z === 24 ? '注意铬 4s<sup>1</sup> 那一个电子也是未成对的，常被漏数。' : '');
    } else { /* identify */
      var corrLabel = el.sym + '（' + el.name + '）';
      var dLabels = distractorValues(function (e2) { return e2.sym + '（' + e2.name + '）'; }, 3, corrLabel);
      q.options = shuffle([{ html: corrLabel, plain: corrLabel, correct: true }]
        .concat(dLabels.map(function (d) { return { html: d, plain: d, correct: false }; })));
      q.answerPlain = corrLabel;
      var core2 = coreOf(el);
      q.prompt = '电子排布为 <strong>' + el.simplified + '</strong>';
      q.promptSub = '这是哪个元素？把 [稀有气体] 里藏的电子数加上后面的电子数，并与原子序数对一对。';
      q.explanation = (core2 ? '[' + core2.sym + '] 代表 ' + core2.z + ' 个内层电子，后面剩余 ' + (z - core2.z) + ' 个，总数 ' + core2.z + ' + ' + (z - core2.z) + ' = ' + z + '，即 ' + z + ' 号元素 <strong>' + corrLabel + '</strong>。'
        : '没有可省略的内层，上标直接加总就是 ' + z + ' 个电子，所以是 ' + z + ' 号元素 <strong>' + corrLabel + '</strong>。') +
        (el.isException ? '见到 4s<sup>1</sup> 配 3d<sup>5</sup> 或 3d<sup>10</sup> 时，要想到这就是 Cr / Cu 的特例标记。' : '');
    }
    return q;
  }

  function pickType() {
    var types = ['full', 'simplified', 'valence', 'shells', 'unpaired', 'identify'];
    var t, tries = 0;
    do { t = types[Math.floor(Math.random() * types.length)]; tries++; }
    while (game && t === game.lastType && tries < 8);
    return t;
  }

  function updateHUD() {
    if (!game) return;
    $('hudQ').textContent = mode === 'level' ? (game.qIndex + '/' + game.total) : ('第 ' + game.qIndex + ' 题');
    $('hudScore').textContent = game.score;
    $('hudStreak').textContent = game.streak;
    if (mode === 'level') {
      $('progressFill').style.width = (game.total ? (game.answered / game.total) * 100 : 0) + '%';
    }
  }
  function updateTimerUI() {
    if (!game) return;
    if (game.duration > 0) {
      $('hudTimer').textContent = Math.max(0, Math.ceil(game.timeLeft));
      $('hudTimerWrap').classList.toggle('danger', game.timeLeft <= 10);
      $('timerBarFill').style.width = Math.max(0, (game.timeLeft / game.duration) * 100) + '%';
      $('progressFill').style.width = (game.duration ? ((game.duration - game.timeLeft) / game.duration) * 100 : 0) + '%';
    } else {
      $('hudTimer').textContent = '∞';
      $('hudTimerWrap').classList.remove('danger');
    }
  }

  function renderQuestion() {
    if (!game) return;
    if (game.deck.length === 0) game.deck = shuffle(game.pool.slice());
    var z = game.deck.pop();
    var el = D.byZ(z);
    var type = pickType();
    game.lastType = type;
    game.qIndex++;
    var q = makeQuestion(el, type);
    game.current = q;
    game.answeredCurrent = false;

    $('qType').textContent = QTYPE_LABEL[type] + (mode === 'timed' ? '' : ' · 第 ' + game.qIndex + ' / ' + game.total + ' 题');
    $('qPrompt').innerHTML = q.prompt + (q.promptSub ? '<span class="q-sub">' + q.promptSub + '</span>' : '');

    var wrap = $('qOptions');
    wrap.innerHTML = '';
    q.options.forEach(function (opt, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'q-opt';
      b.innerHTML = '<span style="color:var(--faint);font-weight:800;margin-right:.5rem">' + 'ABCD'[i] + '</span>' + opt.html;
      b.addEventListener('click', function () { answerCurrent(opt, b); });
      wrap.appendChild(b);
    });
    var fb = $('qFeedback');
    fb.hidden = true; fb.innerHTML = ''; fb.className = 'q-feedback';
    $('nextBtn').hidden = true;
    updateHUD();
  }

  function answerCurrent(opt, btn) {
    if (!game || game.answeredCurrent) return;
    game.answeredCurrent = true;
    game.answered++;
    var q = game.current;
    var correct = !!opt.correct;
    var gain = 0;
    if (correct) {
      gain = 10 + Math.min(game.streak, 5) * 2;
      game.score += gain;
      game.streak++;
      game.bestStreak = Math.max(game.bestStreak, game.streak);
      game.correct++;
    } else {
      game.streak = 0;
      game.wrong++;
      if (mode === 'timed' && game.duration > 0) game.timeLeft = Math.max(0, game.timeLeft - 2);
    }
    /* 记录到本地进度 */
    var p = progOf(q.el.z); p.c += correct ? 1 : 0; p.w += correct ? 0 : 1; progress[q.el.z] = p; saveProgress();
    updateHeaderStats();
    game.history.push({ el: q.el, type: q.type, correct: correct, chosen: opt.plain, answer: q.answerPlain });

    document.querySelectorAll('.q-opt').forEach(function (b, i) {
      var o = q.options[i];
      b.disabled = true;
      if (o.correct) b.classList.add('correct');
      else if (b === btn) b.classList.add('wrong');
    });
    var fb = $('qFeedback');
    fb.className = 'q-feedback ' + (correct ? 'good' : 'bad');
    fb.innerHTML = '<div class="fb-head">' + (correct ? '✓ 回答正确 +' + gain + ' 分' : '✗ 这题选错了') + '</div>' +
      '<div>' + q.explanation + '</div>' +
      (correct ? '' : '<div style="margin-top:.4rem">正确答案：<strong>' + q.answerPlain + '</strong></div>');
    fb.hidden = false;
    var isLast = mode === 'level' && game.answered >= game.total;
    $('nextBtn').textContent = isLast ? '查看本轮结算 →' : '下一题 →';
    $('nextBtn').hidden = false;
    updateHUD(); updateTimerUI();
  }

  $('nextBtn').addEventListener('click', function () {
    if (!game) return;
    if (mode === 'level' && game.answered >= game.total) { finishGame(false); return; }
    if (mode === 'timed' && game.duration > 0 && game.timeLeft <= 0) { finishGame(true); return; }
    renderQuestion();
  });

  function startGame() {
    var range = getGameRange();
    var pool = [];
    for (var z = range[0]; z <= range[1]; z++) pool.push(z);
    if (!pool.length) pool = [26];
    var duration = mode === 'timed' ? parseInt($('gameDuration').value, 10) : 0;
    var total = mode === 'level' ? parseInt($('gameCount').value, 10) : Infinity;
    game = {
      playing: true, pool: pool, deck: shuffle(pool.slice()),
      total: total, duration: duration, timeLeft: duration,
      score: 0, streak: 0, bestStreak: 0, correct: 0, wrong: 0, answered: 0,
      qIndex: 0, lastType: null, current: null, answeredCurrent: false,
      history: [], startedAt: Date.now(), timer: null
    };
    $('hudTimerWrap').hidden = mode === 'level';
    $('timerBarWrap').hidden = !(mode === 'timed' && duration > 0);
    $('gameSetup').hidden = true;
    $('gameResult').hidden = true;
    $('gamePlay').hidden = false;
    $('tabLevel').disabled = true;
    $('tabTimed').disabled = true;
    renderQuestion();
    updateTimerUI();
    if (mode === 'timed' && duration > 0) {
      game.timer = setInterval(function () {
        if (!game || !game.playing) return;
        game.timeLeft -= 0.2;
        if (game.timeLeft <= 0) { game.timeLeft = 0; updateTimerUI(); finishGame(true); return; }
        updateTimerUI();
      }, 200);
    }
    scrollToEl($('gamePlay'));
  }
  $('startBtn').addEventListener('click', startGame);
  $('againBtn').addEventListener('click', startGame);
  $('backSetupBtn').addEventListener('click', function () {
    $('gameResult').hidden = true;
    $('gameSetup').hidden = false;
  });
  $('quitBtn').addEventListener('click', function () { finishGame(false); });

  function finishGame(timeout) {
    if (!game) return;
    game.playing = false;
    if (game.timer) { clearInterval(game.timer); game.timer = null; }
    var answered = game.answered, correct = game.correct;
    var acc = answered ? Math.round(correct / answered * 100) : 0;
    var elapsedSec = Math.round((Date.now() - game.startedAt) / 1000);
    var isNewBest = false;
    var key = mode;
    if (game.score > (best[key] || 0) && answered > 0) { best[key] = game.score; saveBest(); isNewBest = true; }

    $('gamePlay').hidden = true;
    $('tabLevel').disabled = false;
    $('tabTimed').disabled = false;
    $('gameResult').hidden = false;
    $('resultTitle').textContent = timeout ? '⏱ 时间到！' : (answered === 0 ? '提前结束' : '本轮完成 🎉');
    var stats = [
      [game.score, '得分' + (isNewBest ? '（新纪录!）' : '')],
      [correct + ' / ' + answered, '答对 / 总题数'],
      [acc + '%', '正确率'],
      [game.bestStreak, '最高连对'],
      [mode === 'timed' && game.duration > 0 ? game.duration + ' 秒内完成' : elapsedSec + ' 秒', mode === 'timed' && game.duration > 0 ? '挑战时长' : '用时']
    ];
    $('resultStats').innerHTML = stats.map(function (s) {
      return '<div class="rs"><strong>' + s[0] + '</strong><span>' + s[1] + '</span></div>';
    }).join('');

    var wrongHist = game.history.filter(function (h) { return !h.correct; });
    if (answered === 0) {
      $('resultReview').innerHTML = '<p class="muted">还没答题就结束了。点「再来一轮」开始吧。</p>';
    } else if (wrongHist.length === 0) {
      $('resultReview').innerHTML = '<p style="color:var(--green);font-weight:700">全对！这一轮没有错题，去把范围扩到 19—36 号挑战一下。</p>';
    } else {
      $('resultReview').innerHTML = '<h4>错题复盘（去图鉴里找到这些元素，把五种写法看一遍）</h4><ul class="review-list">' +
        wrongHist.map(function (h) {
          return '<li><strong>' + h.el.sym + '（' + h.el.name + '，' + h.el.z + ' 号）</strong> · ' + QTYPE_LABEL[h.type] +
            '：你选了「<span style="color:var(--red)">' + h.chosen + '</span>」，正确答案「<span style="color:var(--green)">' + h.answer + '</span>」</li>';
        }).join('') + '</ul>';
    }
    renderAtlasGrid();
    updateHeaderStats();
    scrollToEl($('gameResult'));
  }

  /* ================= 教师界面：选元素出答案（四种模式） ================= */
  var TEACHER_FIELDS = [
    { k: 'full', label: '核外电子排布式' },
    { k: 'simplified', label: '简化电子排布式' },
    { k: 'valence', label: '价电子排布式' },
    { k: 'shells', label: '电子层排布' },
    { k: 'unpaired', label: '未成对 / 成对电子数' },
    { k: 'orbitals', label: '轨道表示式' },
    { k: 'structure', label: '结构示意图' }
  ];
  var teacherMode = 'card';
  var teacherCurrentZ = 26;
  var teacherSelected = {};
  teacherSelected[26] = true;
  var teacherQuiz = null;
  var teacherQuizStale = false;
  var teacherDeriveShown = 1;

  function teacherList() {
    return Object.keys(teacherSelected).map(function (k) { return Number(k); }).sort(function (a, b) { return a - b; });
  }
  function teacherSetSelected(list) {
    teacherSelected = {};
    list.forEach(function (z) { teacherSelected[clampZ(z)] = true; });
    if (teacherMode === 'quiz') teacherQuizStale = true;
  }
  function teacherCheckedFields() {
    var set = {};
    document.querySelectorAll('[data-tfield]').forEach(function (c) { if (c.checked) set[c.getAttribute('data-tfield')] = true; });
    return set;
  }
  function teacherFieldDefs() {
    var set = teacherCheckedFields();
    return TEACHER_FIELDS.filter(function (f) { return set[f.k]; });
  }
  function teacherOrbitalCompactHTML(el) {
    return '<div class="t-orb">' + el.orbitals.map(function (o) {
      return '<div class="t-orb-line"><span class="mini-label">' + o.label + '</span>' +
        boxesHTML(o, fullPlacedMap([o]), -1).replace(/class="obox"/g, 'class="mbox"') + '</div>';
    }).join('') + '</div>';
  }
  function teacherOrbitalPlain(el) {
    var map = fullPlacedMap(el.orbitals);
    return el.orbitals.map(function (o) {
      var boxes = D.BOXES[o.type], parts = [], i;
      for (i = 0; i < boxes; i++) {
        var cell = (map[o.label] && map[o.label][i]) || {};
        var t = (cell.up ? '↑' : '') + (cell.down ? '↓' : '');
        parts.push(t || '·');
      }
      return o.label + ': ' + parts.join(' ');
    }).join('；');
  }
  function teacherFieldHTML(el, k) {
    if (k === 'full') return el.full;
    if (k === 'simplified') return el.simplified;
    if (k === 'valence') return el.valence;
    if (k === 'shells') return el.shellStr;
    if (k === 'unpaired') return el.unpaired + ' 个未成对 · ' + el.pairs + ' 对成对';
    if (k === 'orbitals') return teacherOrbitalCompactHTML(el);
    if (k === 'structure') return '<span class="t-shellsvg">' + shellDiagramSVG(el) + '</span>';
    return '';
  }
  function teacherFieldPlain(el, k) {
    if (k === 'unpaired') return el.unpaired + ' 个未成对，' + el.pairs + ' 对成对';
    if (k === 'orbitals') return teacherOrbitalPlain(el);
    if (k === 'structure') return '电子层排布 ' + el.shellStr;
    return stripHTML(el[k]);
  }
  function teacherShellListHTML(el) {
    return el.shells.map(function (c, i) {
      return '<div><b>' + SHELL_LETTERS[i] + ' 层（n=' + (i + 1) + '）</b>：' + c + ' 个电子</div>';
    }).join('');
  }
  function teacherHeadPills(el) {
    return '<span class="pill">第 ' + el.z + ' 号</span><span class="pill">第 ' + el.period + ' 周期</span>' +
      '<span class="pill">' + el.block + ' 区</span>' + (el.isException ? '<span class="pill" style="color:var(--amber);border-color:var(--amber)">★ 特例</span>' : '');
  }
  function teacherTip(msg) {
    var el = $('teacherMsg');
    el.textContent = msg;
    setTimeout(function () { if (el.textContent === msg) el.textContent = ''; }, 4000);
  }

  function renderTeacherGrid() {
    var grid = $('teacherGrid');
    grid.innerHTML = D.ELEMENTS.map(function (el) {
      var sel = !!teacherSelected[el.z];
      var cur = el.z === teacherCurrentZ && (teacherMode === 'card' || teacherMode === 'derive');
      return '<button type="button" class="ttile b-' + el.block + (sel ? ' selected' : '') + (cur ? ' current' : '') + '" data-z="' + el.z + '">' +
        '<span class="tt-z">' + el.z + '</span>' + (el.isException ? '<span class="tt-star">★</span>' : '') +
        '<span class="tt-sym">' + el.sym + '</span><span class="tt-name">' + el.name + '</span></button>';
    }).join('');
    var list = teacherList();
    var info;
    if (teacherMode === 'card' || teacherMode === 'derive') {
      var cur = D.byZ(teacherCurrentZ);
      info = '当前元素：' + cur.z + ' 号 ' + cur.sym + '（' + cur.name + '）' + (cur.isException ? ' ★特例' : '');
    } else if (!list.length) {
      info = '还没选元素——点上方格子多选，或用快捷按钮批量选。';
    } else {
      var syms = list.map(function (z) { return D.byZ(z).sym; });
      info = '已选 ' + list.length + ' 个：' + (syms.length > 14 ? syms.slice(0, 14).join('、') + ' 等' : syms.join('、'));
    }
    $('teacherSelectedInfo').textContent = info;
    $('teacherSelectHint').textContent = (teacherMode === 'card' || teacherMode === 'derive')
      ? '(单选：点任意元素切换当前元素)' : '(多选：答案表/出题按所选多个元素生成)';
    $('teacherCardSelect').value = String(teacherCurrentZ);
    $('teacherDeriveSelect').value = String(teacherCurrentZ);
  }

  function renderTeacherPanels() {
    $('tPanelCard').hidden = teacherMode !== 'card';
    $('tPanelTable').hidden = teacherMode !== 'table';
    $('tPanelQuiz').hidden = teacherMode !== 'quiz';
    $('tPanelDerive').hidden = teacherMode !== 'derive';
    $('tFieldsPanel').hidden = !(teacherMode === 'card' || teacherMode === 'table');
    $('teacherExplainWrap').hidden = teacherMode !== 'card';
    document.querySelectorAll('#teacherModes [data-tmode]').forEach(function (b) {
      var on = b.getAttribute('data-tmode') === teacherMode;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on);
    });
  }

  /* --- 模式一：答案卡 --- */
  function renderTeacherCard(out) {
    var el = D.byZ(teacherCurrentZ);
    var set = teacherCheckedFields();
    var rows = '';
    function kv(label, html) { return '<div class="kv"><dt>' + label + '</dt><dd>' + html + '</dd></div>'; }
    if (set.full) rows += kv('核外电子排布式', el.full);
    if (set.simplified) rows += kv('简化电子排布式', el.simplified);
    if (set.valence) rows += kv('价电子排布式', el.valence);
    if (set.shells) rows += kv('电子层排布', el.shellStr);
    if (set.unpaired) rows += kv('未成对 / 成对电子数', el.unpaired + ' 个未成对 · ' + el.pairs + ' 对成对');
    out.innerHTML = '<div class="card">' +
      '<div class="t-card-head"><span class="big-sym">' + el.sym + '</span><span style="font-size:1.3rem;font-weight:700">' + el.name + '</span>' + teacherHeadPills(el) + '</div>' +
      ($('teacherShowExplain').checked ? '<p style="color:#c7dcee;margin:.4rem 0 .8rem">' + explainElement(el) + '</p>' : '') +
      (rows ? '<dl style="margin:0">' + rows + '</dl>' : '<p class="t-empty">至少勾选一项「显示内容」才能出答案。</p>') +
      (set.orbitals ? '<h4>轨道表示式（洪特规则：先单占，后配对）</h4><div class="detail-boxes">' + orbitalRowsHTML(el.orbitals, fullPlacedMap(el.orbitals), null, null) + '</div>' : '') +
      (set.structure ? '<div class="detail-shell"><div class="t-shellsvg">' + shellDiagramSVG(el) + '</div><div><div class="shell-list"><b>结构示意图（电子层排布）</b>' + teacherShellListHTML(el) + '</div></div></div>' : '') +
      (el.isException ? '<div class="exception-flag">★ 特例提醒：若按填充顺序老实填，' + el.sym + ' 会是 ' + D.fullHTML(el.naiveOrbitals) + '；实际排布把一个 4s 电子搬进 3d。板书时建议把这一步单独圈出来。</div>' : '') +
      '</div>';
  }

  /* --- 模式二：答案表 --- */
  function renderTeacherTable(out) {
    var list = teacherList();
    var defs = teacherFieldDefs();
    if (!list.length) { out.innerHTML = '<div class="card t-empty">还没选元素。请点上方元素网格多选，或用快捷按钮（如「选 19—36 号」）批量选择。</div>'; return; }
    if (!defs.length) { out.innerHTML = '<div class="card t-empty">至少勾选一项「显示内容」，表格才会包含对应列。</div>'; return; }
    var head = '<tr><th>序数</th><th>符号</th><th>名称</th>' + defs.map(function (f) { return '<th>' + f.label + '</th>'; }).join('') + '</tr>';
    var body = list.map(function (z) {
      var el = D.byZ(z);
      return '<tr><td>' + el.z + '</td><td><strong>' + el.sym + '</strong>' + (el.isException ? ' ★' : '') + '</td><td>' + el.name + '</td>' +
        defs.map(function (f) { return '<td>' + teacherFieldHTML(el, f.k) + '</td>'; }).join('') + '</tr>';
    }).join('');
    out.innerHTML = '<div class="t-headrow"><h3>答案表 · 共 ' + list.length + ' 个元素</h3><span class="muted">' +
      defs.map(function (f) { return f.label; }).join('、') + '</span></div>' +
      '<div class="card" style="padding:.6rem"><div class="table-wrap"><table class="data-table t-table"><thead>' + head + '</thead><tbody>' + body + '</tbody></table></div></div>';
  }

  /* --- 模式三：出题模式 --- */
  function generateTeacherQuiz() {
    var types = [];
    document.querySelectorAll('#teacherQuizTypes input:checked').forEach(function (c) { types.push(c.value); });
    var pool = teacherList();
    if (!pool.length) { teacherTip('先选至少一个元素（在上方元素网格点选，或用快捷按钮）。'); return; }
    if (!types.length) { teacherTip('请至少勾选一种题型。'); return; }
    var count = parseInt($('teacherQuizCount').value, 10) || 10;
    var doShuffle = $('teacherQuizShuffle').checked;
    var order = [];
    while (order.length < count) {
      order = order.concat(doShuffle ? shuffle(pool) : pool.slice());
    }
    order = order.slice(0, count);
    var items = [], lastType = null, i;
    for (i = 0; i < order.length; i++) {
      var t, tries = 0;
      do { t = types[Math.floor(Math.random() * types.length)]; tries++; } while (t === lastType && types.length > 1 && tries < 8);
      lastType = t;
      items.push(makeQuestion(D.byZ(order[i]), t));
    }
    teacherQuiz = { items: items, showAnswers: false, withOptions: $('teacherQuizOptions').checked };
    teacherQuizStale = false;
    renderTeacher();
    teacherTip('已生成 ' + items.length + ' 道题，答案在输出区按需显示。');
  }
  function renderTeacherQuiz(out) {
    if (!teacherQuiz) {
      var n = teacherList().length;
      out.innerHTML = '<div class="card t-empty">已选 ' + n + ' 个元素。点上方「生成题目（含答案）」，题目会按所选元素与题型生成，参考答案可单独显示/隐藏，适合课堂提问与课后小测。</div>';
      return;
    }
    var qz = teacherQuiz;
    var html = '<div class="t-headrow"><h3>测验卷 · 共 ' + qz.items.length + ' 题' + (qz.withOptions ? '（选择题）' : '（填空题）') + '</h3>' +
      '<button type="button" class="btn btn-ghost btn-sm" id="tToggleAnswers">' + (qz.showAnswers ? '隐藏参考答案' : '显示参考答案') + '</button>' +
      '<button type="button" class="btn btn-primary btn-sm" id="tRegenQuiz">换一组题目</button>' +
      (teacherQuizStale ? '<span style="color:var(--amber)">⚠ 元素选择已变化，点「换一组题目」按新选择重新生成</span>' : '') + '</div>';
    qz.items.forEach(function (q, i) {
      html += '<div class="card t-qitem"><p class="q-type">第 ' + (i + 1) + ' 题 · ' + QTYPE_LABEL[q.type] + '</p>' +
        '<div class="q-prompt">' + q.prompt + (q.promptSub ? '<span class="q-sub">' + q.promptSub + '</span>' : '') + '</div>';
      if (qz.withOptions) {
        html += '<div class="t-qopts">' + q.options.map(function (opt, oi) {
          return '<div class="t-qopt' + (qz.showAnswers && opt.correct ? ' correct' : '') + '">' + 'ABCD'[oi] + '. ' + opt.html + '</div>';
        }).join('') + '</div>';
      } else {
        html += '<div class="t-blank">答：＿＿＿＿＿＿＿＿＿＿' + (qz.showAnswers ? '　<span style="color:var(--green);font-weight:700">' + q.answerPlain + '</span>' : '') + '</div>';
      }
      html += '</div>';
    });
    if (qz.showAnswers && qz.withOptions) {
      html += '<div class="t-answers"><h4 style="margin-top:0;color:var(--green)">参考答案</h4><ol>' +
        qz.items.map(function (q, i) {
          return '<li>第 ' + (i + 1) + ' 题（' + QTYPE_LABEL[q.type] + '）' + q.el.sym + '：<strong>' + q.answerPlain + '</strong></li>';
        }).join('') + '</ol></div>';
    }
    out.innerHTML = html;
  }

  /* --- 模式四：推导讲评 --- */
  function buildTeacherDeriveSteps(el) {
    var steps = [];
    steps.push({ title: '数清电子', html: el.z + ' 号 ' + el.sym + '（' + el.name + '），中性原子的电子数 = 质子数 = <strong>' + el.z + ' 个</strong>，接下来要把这 ' + el.z + ' 个电子安排进轨道。' });
    var cum = 0;
    var segs = el.orbitals.map(function (o) { cum += o.e; return o.label + '<sup>' + o.e + '</sup>（累计 ' + cum + '）'; });
    steps.push({ title: '按填充顺序逐项填', html: segs.join(' → ') + '。<br>顺序口诀：1s → 2s → 2p → 3s → 3p → 4s → 3d → 4p。每个能级组里，电子先单占空盒子、最后才配对（洪特规则）。' });
    if (el.isException) {
      steps.push({ title: '★ 特例这一步别漏', html: (el.z === 24
        ? '按顺序填到 3d 时会出现 4s<sup>2</sup> 3d<sup>4</sup>，但铬把 1 个 4s 电子搬进 3d，凑成<strong>半满的 3d<sup>5</sup></strong>（5 个盒子各占 1 个、全部平行），更稳定，所以实际排布是 4s<sup>1</sup> 3d<sup>5</sup>。'
        : '按顺序填到 3d 时会出现 4s<sup>2</sup> 3d<sup>9</sup>，但铜把 1 个 4s 电子搬进 3d，凑成<strong>全满的 3d<sup>10</sup></strong>（10 个电子两两配对），更稳定，所以实际排布是 4s<sup>1</sup> 3d<sup>10</sup>。') });
    }
    steps.push({ title: '写出核外电子排布式', html: '<strong>' + el.full + '</strong><br>验算：把上标全部加起来 = ' + el.z + '，必须与原子序数相等。' });
    var core = coreOf(el);
    steps.push({ title: '改写简化排布式', html: core
      ? '[' + core.sym + '] 这一段代表与 ' + core.sym + ' 相同的 ' + core.z + ' 个内层电子；剩下的 ' + (el.z - core.z) + ' 个按层数由低到高书写（3d 写在 4s 前）：<strong>' + el.simplified + '</strong>。'
      : '氦的排布没有内层可以省略，它自已就是完整式：<strong>' + el.simplified + '</strong>。' });
    steps.push({ title: '只留价电子', html: (el.block === 'd'
      ? el.sym + ' 属于 d 区，价层是 (n−1)d 与 ns：<strong>' + el.valence + '</strong>。'
      : el.sym + ' 在第 ' + el.period + ' 周期，价电子只看该层 ns、np：<strong>' + el.valence + '</strong>。') + (EXTRA_NOTES[el.sym] || '') });
    var byShell = {};
    el.orbitals.forEach(function (o) { (byShell[o.n] = byShell[o.n] || []).push(o.label + '<sup>' + o.e + '</sup>'); });
    steps.push({ title: '换算电子层排布', html: el.shells.map(function (c, i) {
      return SHELL_LETTERS[i] + ' 层：' + (byShell[i + 1] || []).join(' + ') + ' = ' + c;
    }).join('；') + '。结构示意图是在每个电子层圆圈上放相应数目的电子点（见下一步的轨道盒只是换了一种画法）。' });
    steps.push({ title: '画轨道盒，数未成对电子', html: unpairedBreakdown(el.orbitals) + '，合计 <strong>' + el.unpaired + ' 个未成对电子 · ' + el.pairs + ' 对成对电子</strong>。<div class="step-boxes detail-boxes">' + orbitalRowsHTML(el.orbitals, fullPlacedMap(el.orbitals), null, null) + '</div>' });
    steps.push({ title: '最后画结构示意图', html: '<span class="t-shellsvg">' + shellDiagramSVG(el) + '</span><div class="shell-list">' + teacherShellListHTML(el) + '</div>' });
    return steps;
  }
  function renderTeacherDerive(out) {
    var el = D.byZ(teacherCurrentZ);
    var steps = buildTeacherDeriveSteps(el);
    if (teacherDeriveShown > steps.length) teacherDeriveShown = steps.length;
    if (teacherDeriveShown < 1) teacherDeriveShown = 1;
    var html = '<div class="card"><div class="t-card-head"><span class="big-sym">' + el.sym + '</span><span style="font-size:1.3rem;font-weight:700">' + el.name + '</span>' + teacherHeadPills(el) + '</div>' +
      '<p class="muted">（板书推导）已显示 ' + teacherDeriveShown + ' / ' + steps.length + ' 步，点上方「显示下一步」逐步展开。</p><ol class="t-derive-steps">';
    steps.slice(0, teacherDeriveShown).forEach(function (st, i) {
      html += '<li><strong>第 ' + (i + 1) + ' 步 · ' + st.title + '</strong><div>' + st.html + '</div></li>';
    });
    html += '</ol>' + (teacherDeriveShown < steps.length
      ? '<p class="muted">还有 ' + (steps.length - teacherDeriveShown) + ' 步没显示。</p>'
      : '<p style="color:var(--green);font-weight:700">推导完毕：五种表示法至此齐了（排布式、简化式、价电子、轨道盒、电子层）。</p>') + '</div>';
    out.innerHTML = html;
  }

  function renderTeacher() {
    renderTeacherPanels();
    renderTeacherGrid();
    var out = $('teacherOutput');
    out.classList.toggle('large', $('teacherLarge').checked);
    if (teacherMode === 'card') renderTeacherCard(out);
    else if (teacherMode === 'table') renderTeacherTable(out);
    else if (teacherMode === 'quiz') renderTeacherQuiz(out);
    else renderTeacherDerive(out);
  }
  function teacherSetCurrent(z) {
    teacherCurrentZ = clampZ(z);
    teacherSelected = {};
    teacherSelected[teacherCurrentZ] = true;
    teacherDeriveShown = 1;
    renderTeacher();
  }
  function teacherCycle(dir) {
    teacherSetCurrent(((teacherCurrentZ - 1 + dir + 36) % 36) + 1);
  }

  /* 教师界面事件绑定 */
  (function initTeacherSelects() {
    var opts = D.ELEMENTS.map(function (el) {
      return '<option value="' + el.z + '">' + el.z + ' ' + el.sym + '（' + el.name + '）' + (el.isException ? ' ★' : '') + '</option>';
    }).join('');
    $('teacherCardSelect').innerHTML = opts;
    $('teacherDeriveSelect').innerHTML = opts;
  })();
  $('teacherGrid').addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('.ttile') : null;
    if (!t) return;
    var z = parseInt(t.getAttribute('data-z'), 10);
    if (teacherMode === 'card' || teacherMode === 'derive') {
      teacherSetCurrent(z);
    } else {
      if (teacherSelected[z]) delete teacherSelected[z]; else teacherSelected[z] = true;
      if (teacherMode === 'quiz') teacherQuizStale = true;
      renderTeacher();
    }
  });
  $('teacherPresets').addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-tpreset]') : null;
    if (!b) return;
    var mode = b.getAttribute('data-tpreset');
    var list = [];
    var i;
    if (mode === 'all') { for (i = 1; i <= 36; i++) list.push(i); }
    else if (mode === 'r1') { for (i = 1; i <= 18; i++) list.push(i); }
    else if (mode === 'r2') { for (i = 19; i <= 36; i++) list.push(i); }
    else if (mode === 's' || mode === 'p' || mode === 'd') {
      D.ELEMENTS.forEach(function (el) { if (el.block === mode) list.push(el.z); });
    }
    else if (mode === 'special') list = [24, 29];
    else if (mode === 'random') list = shuffle([1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36]).slice(0, 5);
    else if (mode === 'clear') list = (teacherMode === 'card' || teacherMode === 'derive') ? [teacherCurrentZ] : [];
    teacherSetSelected(list);
    if ((teacherMode === 'card' || teacherMode === 'derive') && list.length) teacherCurrentZ = list[0];
    teacherDeriveShown = 1;
    renderTeacher();
  });
  $('teacherRangeApply').addEventListener('click', function () {
    var a = clampZ($('teacherFrom').value), b = clampZ($('teacherTo').value);
    if (a > b) { var t = a; a = b; b = t; }
    var list = [];
    for (var i = a; i <= b; i++) list.push(i);
    teacherSetSelected(list);
    if ((teacherMode === 'card' || teacherMode === 'derive') && list.length) teacherCurrentZ = list[0];
    teacherDeriveShown = 1;
    renderTeacher();
  });
  document.querySelectorAll('#teacherModes [data-tmode]').forEach(function (b) {
    b.addEventListener('click', function () {
      teacherMode = b.getAttribute('data-tmode');
      if (teacherMode === 'derive') teacherDeriveShown = 1;
      renderTeacher();
    });
  });
  $('teacherCardSelect').addEventListener('change', function () { teacherSetCurrent(this.value); });
  $('teacherDeriveSelect').addEventListener('change', function () { teacherSetCurrent(this.value); });
  $('teacherPrev').addEventListener('click', function () { teacherCycle(-1); });
  $('teacherNext').addEventListener('click', function () { teacherCycle(1); });
  $('teacherDerivePrevEl').addEventListener('click', function () { teacherCycle(-1); });
  $('teacherDeriveNextEl').addEventListener('click', function () { teacherCycle(1); });
  $('teacherDeriveRestart').addEventListener('click', function () { teacherDeriveShown = 1; renderTeacher(); });
  $('teacherDeriveNextStep').addEventListener('click', function () {
    teacherDeriveShown = Math.min(teacherDeriveShown + 1, buildTeacherDeriveSteps(D.byZ(teacherCurrentZ)).length);
    renderTeacher();
  });
  $('teacherDeriveShowAll').addEventListener('click', function () {
    teacherDeriveShown = buildTeacherDeriveSteps(D.byZ(teacherCurrentZ)).length;
    renderTeacher();
  });
  document.querySelectorAll('[data-tfield]').forEach(function (c) {
    c.addEventListener('change', function () { if (teacherMode === 'card' || teacherMode === 'table') renderTeacher(); });
  });
  $('teacherShowExplain').addEventListener('change', function () { if (teacherMode === 'card') renderTeacher(); });
  $('teacherLarge').addEventListener('change', function () { renderTeacher(); });
  $('teacherGenQuiz').addEventListener('click', generateTeacherQuiz);
  $('teacherOutput').addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('#tToggleAnswers,#tRegenQuiz') : null;
    if (!t) return;
    if (t.id === 'tToggleAnswers' && teacherQuiz) { teacherQuiz.showAnswers = !teacherQuiz.showAnswers; renderTeacher(); }
    if (t.id === 'tRegenQuiz') generateTeacherQuiz();
  });

  /* 复制 / 下载教师答案文本 */
  function teacherPlainText() {
    var i, el;
    if (teacherMode === 'card') {
      el = D.byZ(teacherCurrentZ);
      var lines = [el.z + '号 ' + el.sym + '（' + el.name + '） 第' + el.period + '周期 ' + el.block + '区' + (el.isException ? ' ★特例元素' : '')];
      teacherFieldDefs().forEach(function (f) { lines.push(f.label + '：' + stripHTML(teacherFieldPlain(el, f.k))); });
      if ($('teacherShowExplain').checked) lines.push('讲解：' + stripHTML(explainElement(el)));
      return lines.join('\n');
    }
    if (teacherMode === 'table') {
      var defs = teacherFieldDefs();
      var rows = [['原子序数', '符号', '名称'].concat(defs.map(function (f) { return f.label; })).join('\t')];
      teacherList().forEach(function (z) {
        el = D.byZ(z);
        rows.push([String(el.z), el.sym, el.name].concat(defs.map(function (f) { return stripHTML(teacherFieldPlain(el, f.k)); })).join('\t'));
      });
      return rows.join('\n');
    }
    if (teacherMode === 'quiz') {
      if (!teacherQuiz) return '（还没有生成题目，请先点「生成题目（含答案）」）';
      var lines2 = ['排布大师 · 小测（共 ' + teacherQuiz.items.length + ' 题）'];
      teacherQuiz.items.forEach(function (q, qi) {
        lines2.push('');
        lines2.push((qi + 1) + '. [' + QTYPE_LABEL[q.type] + '] ' + stripHTML(q.prompt) + (q.promptSub ? '（' + stripHTML(q.promptSub) + '）' : ''));
        if (teacherQuiz.withOptions) {
          q.options.forEach(function (opt, oi) { lines2.push('   ' + 'ABCD'[oi] + '. ' + stripHTML(opt.html)); });
        }
      });
      lines2.push('', '—— 参考答案 ——');
      teacherQuiz.items.forEach(function (q, qi) {
        lines2.push((qi + 1) + '. [' + QTYPE_LABEL[q.type] + '] ' + q.el.sym + '：' + q.answerPlain);
      });
      return lines2.join('\n');
    }
    el = D.byZ(teacherCurrentZ);
    var dl = [el.z + '号 ' + el.sym + '（' + el.name + '）板书推导：'];
    buildTeacherDeriveSteps(el).forEach(function (st, si) {
      dl.push((si + 1) + '. ' + st.title + '：' + stripHTML(st.html));
    });
    return dl.join('\n');
  }
  function teacherCopyFallback(txt) {
    var ta = document.createElement('textarea');
    ta.value = txt;
    ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus(); ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    teacherTip(ok ? '✓ 答案文本已复制，可粘贴到 Word / Excel / 微信。' : '复制失败：请长按或点开输出区手动选中文字复制。');
  }
  $('teacherCopy').addEventListener('click', function () {
    var txt = teacherPlainText();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(function () {
        teacherTip('✓ 答案文本已复制，可粘贴到 Word / Excel / 微信。');
      }, function () { teacherCopyFallback(txt); });
    } else {
      teacherCopyFallback(txt);
    }
  });
  $('teacherDownload').addEventListener('click', function () {
    try {
      var txt = teacherPlainText();
      var blob = new Blob(['﻿' + txt], { type: 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = '排布大师-教师答案.txt';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 600);
      teacherTip('✓ 已开始下载答案文本（.txt，含参考答案）。');
    } catch (e) {
      teacherTip('下载失败：请改用「复制答案文本」。');
    }
  });
  $('teacherPrint').addEventListener('click', function () {
    teacherTip('正在调起打印（只打印下方「输出结果」区域）…');
    setTimeout(function () { try { window.print(); } catch (e) {} }, 60);
  });
  renderTeacher();

})();
