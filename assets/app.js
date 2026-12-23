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

  /* ================= 本地进度：闯关星级 / 错题本 / 挑战登记 / 练习范围 ================= */
  var STORE_KEY = 'paibu_master_1_36_v1';
  var OLD_PROGRESS_KEY = 'paibu.progress.v1';
  var PB_KEYS = ['z', 'sym', 'full', 'simp', 'fullOrb', 'val', 'valOrb', 'unpaired', 'paired', 'shell'];
  var store = { progress: {}, mistakes: {}, stu: {}, stuForm: { cls: '', sid: '', name: '' }, range: { from: 1, to: 36 } };
  function saveStore() { try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch (e) {} }
  function loadStore() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && typeof o === 'object') {
          if (o.progress && typeof o.progress === 'object') {
            Object.keys(o.progress).forEach(function (z) {
              var s = Math.max(0, Math.min(3, Math.round(+((o.progress[z] || {}).stars) || 0)));
              if (s > 0 && +z >= 1 && +z <= 36) store.progress[z] = { stars: s };
            });
          }
          if (o.mistakes && typeof o.mistakes === 'object') {
            Object.keys(o.mistakes).forEach(function (k) {
              var parts = k.split(':'), z = +parts[0], key = parts[1];
              var v = Math.min(9, Math.max(0, Math.round(+o.mistakes[k] || 0)));
              if (v > 0 && z >= 1 && z <= 36 && PB_KEYS.indexOf(key) >= 0) store.mistakes[z + ':' + key] = v;
            });
          }
          if (o.stu && typeof o.stu === 'object') {
            Object.keys(o.stu).forEach(function (tag) {
              var r = o.stu[tag] || {};
              var best = Math.max(0, Math.min(100, Math.round(+r.best || 0)));
              var tries = Math.max(0, Math.min(999, Math.round(+r.tries || 0)));
              if (best > 0 || tries > 0) store.stu[tag] = { best: best, tries: tries, name: String(r.name || '') };
            });
          }
          if (o.stuForm && typeof o.stuForm === 'object') {
            store.stuForm = {
              cls: String(o.stuForm.cls || ''),
              sid: String(o.stuForm.sid || '').replace(/\D/g, '').slice(0, 4),
              name: String(o.stuForm.name || '')
            };
          }
          if (o.range && +o.range.from >= 1 && +o.range.to <= 36 && +o.range.from <= +o.range.to) {
            store.range = { from: +o.range.from, to: +o.range.to };
          }
        }
      }
    } catch (e) {}
    /* 旧版进度迁移：精通过的元素记 3 星、练过记 1 星 */
    try {
      if (!Object.keys(store.progress).length) {
        var old = JSON.parse(localStorage.getItem(OLD_PROGRESS_KEY) || '{}');
        Object.keys(old).forEach(function (z) {
          var p = old[z] || {};
          var stars = (p.c >= 3 && (p.c - p.w) >= 2) ? 3 : ((p.c + p.w) > 0 ? 1 : 0);
          if (stars > 0) store.progress[z] = { stars: stars };
        });
      }
    } catch (e) {}
    saveStore();
  }
  function progOf(z) { return store.progress[z] || { stars: 0 }; }
  function starsOf(z) { return progOf(z).stars || 0; }
  function isMastered(z) { return starsOf(z) === 3; }
  function updateHeaderStats() {
    var mastered = 0, seen = 0;
    D.ELEMENTS.forEach(function (el) {
      var s = starsOf(el.z);
      if (s > 0) seen++;
      if (s === 3) mastered++;
    });
    var sm = $('statMastered'), ss = $('statSeen');
    if (sm) sm.textContent = mastered;
    if (ss) ss.textContent = seen;
  }
  loadStore();


  /* ================= 原子结构示意图 (SVG) ================= */
  var SHELL_LETTERS = ['K', 'L', 'M', 'N'];
  var SHELL_COLORS = ['#38d6f5', '#2dd4bf', '#fbbf24', '#fb7185'];
  function shellDiagramSVG(el) {
    var cx = 130, cy = 130, shells = el.shells, parts = [], i, k;
    parts.push('<svg viewBox="0 0 260 260" role="img" aria-label="原子结构示意图：' + el.shellStr + '">');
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
    parts.push('<text x="' + cx + '" y="' + (cy + 6) + '" text-anchor="middle" fill="#fff" font-size="14" font-weight="800">+' + el.z + '</text>');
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
  var atlasRange = [store.range.from, store.range.to], atlasBlock = 'all', selectedZ = 26;

  function renderAtlasGrid() {
    var q = ($('atlasSearch').value || '').trim().toLowerCase();
    var grid = $('atlasGrid');
    grid.innerHTML = D.ELEMENTS.map(function (el) {
      var inRange = el.z >= atlasRange[0] && el.z <= atlasRange[1];
      var inBlock = atlasBlock === 'all' || el.block === atlasBlock;
      var inSearch = !q || el.sym.toLowerCase().indexOf(q) >= 0 || el.name.indexOf(q) >= 0 || String(el.z) === q;
      var visible = inRange && inBlock && inSearch;
      var stStars = starsOf(el.z);
      var badge = '';
      if (stStars === 3) badge = '<span class="t-master full">✓精通</span>';
      else if (stStars > 0) badge = '<span class="t-master mid">' + (stStars === 2 ? '★★' : '★') + ' 已通关</span>';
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
      ' 种元素（半透明卡片为范围/筛选项之外，点开仍可查看）。卡片右下角星数是闯关成绩：3 星即精通。带 ★ 角标的是 Cr、Cu 两个特例元素。范围在下方「练习」区的闯关设置里统一调整。';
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
      '<div class="kv"><dt>闯关记录</dt><dd>' + (starsOf(el.z) === 3 ? '✓ 已精通（3 星）' : (starsOf(el.z) > 0 ? '已通关 · ' + starsOf(el.z) + (starsOf(el.z) === 1 ? ' 星' : ' 星') : '还没练过，去闯关里挑战它')) + '</dd></div>' +
      '</dl>' +
      '<p style="color:#c7dcee;margin:.7rem 0">' + explainElement(el) + '</p>' +
      '<p class="muted" style="margin:.4rem 0">未成对电子来源：' + unpairedBreakdown(el.orbitals) + '。</p>' +
      '<div class="detail-boxes">' + orbitalRowsHTML(el.orbitals, fullPlacedMap(el.orbitals), null, null) + '</div>' +
      '<div class="detail-shell">' + shellDiagramSVG(el) + '<div><div class="shell-list">' + shellList + '</div>' +
      '<p class="muted">结构示意图按主壳层汇总电子数；轨道盒则看每个能级的电子怎么占。</p></div></div>' +
      naiveNote +
      '<div style="display:flex;gap:.6rem;flex-wrap:wrap;margin-top:1rem">' +
      '<button type="button" class="btn btn-primary btn-sm" data-goto="sim">▶ 用动画演示它</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" data-goto="round">开始闯关练习</button></div>';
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
    } else if (act === 'round') {
      startRound(selectedZ);
    }
  });

  pbSyncAtlasControls();
  var getAtlasRange = bindRange('atlasRangePreset', 'atlasFrom', 'atlasTo', 'atlasCustomRange', function (r) {
    applyPbRange(r[0], r[1]);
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


  /* ================= 答题音效（可选开关，WebAudio，无外部音频） ================= */
  var soundOn = false;
  try { soundOn = localStorage.getItem('paibu.sound') === '1'; } catch (e) {}
  function refreshSoundBtns() {
    var t = soundOn ? '🔊' : '🔇';
    document.querySelectorAll('.pb-sound-btn').forEach(function (b) { b.textContent = t; });
  }
  function tone(freq, dur, delay, type) {
    if (!soundOn) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!tone.ctx) tone.ctx = new AC();
      var ctx = tone.ctx;
      if (ctx.state === 'suspended') ctx.resume();
      var o = ctx.createOscillator(), g = ctx.createGain();
      var t0 = ctx.currentTime + (delay || 0);
      o.type = type || 'sine';
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.12, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      o.connect(g); g.connect(ctx.destination);
      o.start(t0); o.stop(t0 + dur + 0.02);
    } catch (e) {}
  }
  function playAnswerSound(ok) {
    if (ok) { tone(660, 0.09, 0); tone(880, 0.13, 0.09); }
    else tone(180, 0.2, 0, 'triangle');
  }
  function playAllSound() {
    [523, 659, 784, 1046].forEach(function (f, i) { tone(f, 0.13, i * 0.09); });
  }
  document.querySelectorAll('.pb-sound-btn').forEach(function (b) {
    b.addEventListener('click', function () {
      soundOn = !soundOn;
      try { localStorage.setItem('paibu.sound', soundOn ? '1' : '0'); } catch (e) {}
      refreshSoundBtns();
      if (soundOn) playAnswerSound(true);
    });
  });
  refreshSoundBtns();

  /* ================= 排布大师主玩法：元素闯关 / 综合挑战 / 错题重练 =================
     元素闯关：三步过关（认符号 → 装电子 → 判价电子），按失误次数给 1—3 星；
     综合挑战：五个区间各抽 1 题共 5 道综合题，45 项按对错折算 100 分；
     错题重练：按「元素:题项」记账的错题本，答对逐项消账。 */

  /* ---- 综合题的 10 个量 ---- */
  var PB_ITEMS = [
    { k: 'z',        label: '原子序数',           kind: 'num' },
    { k: 'sym',      label: '元素符号',           kind: 'sym' },
    { k: 'full',     label: '基态原子核外排布式',     kind: 'arr' },
    { k: 'simp',     label: '基态原子核外简化排布式', kind: 'arr' },
    { k: 'fullOrb',  label: '基态原子核外排布图',     kind: 'diagram' },
    { k: 'val',      label: '价电子排布式',          kind: 'arr' },
    { k: 'valOrb',   label: '价电子排布图',          kind: 'diagram' },
    { k: 'unpaired', label: '未成对电子数',          kind: 'num' },
    { k: 'paired',   label: '成对电子数（对）',      kind: 'num' },
    { k: 'shell',    label: '原子结构示意图',        kind: 'diagram' }
  ];
  var PB_TYPE_ORDER = { s: 0, p: 1, d: 2 };
  var PB_SUP_MAP = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9' };
  var PB_SUB_MAP = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9' };

  function pbClosest(el, sel) {
    var n = el;
    while (n && n.nodeType === 1) {
      if (n.matches && n.matches(sel)) return n;
      n = n.parentElement;
    }
    return null;
  }
  function pbShake(el) {
    if (!el || !el.classList) return;
    el.classList.remove('pb-shake');
    void el.offsetWidth;
    el.classList.add('pb-shake');
    setTimeout(function () { el.classList.remove('pb-shake'); }, 460);
  }
  var pbToastTimer = null;
  function pbToast(msg) {
    var t = $('pbToast');
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    t.classList.add('show');
    clearTimeout(pbToastTimer);
    pbToastTimer = setTimeout(function () { t.classList.remove('show'); t.hidden = true; }, 1900);
  }
  function pbShowHint(id, html) {
    var el = $(id);
    if (!el) return;
    el.innerHTML = html;
    el.classList.remove('pb-pulse');
    void el.offsetWidth;
    el.classList.add('pb-pulse');
  }

  /* 排布式归一化：去掉空格与括号写法、上下标数字转回普通数字、统一小写 */
  function pbNormCfg(s) {
    return String(s == null ? '' : s)
      .replace(/[\s　]+/g, '')
      .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, function (ch) { return PB_SUP_MAP[ch]; })
      .replace(/[₀₁₂₃₄₅₆₇₈₉]/g, function (ch) { return PB_SUB_MAP[ch]; })
      .replace(/[\[\]［］()（）]/g, '')
      .toLowerCase();
  }
  function pbPlain(html) { return stripHTML(html); }

  /* 每个量在该元素上取的规范值（用于判唯一、作干扰图、判分对照） */
  function pbItemValue(el, k) {
    if (k === 'z') return String(el.z);
    if (k === 'sym') return el.sym;
    if (k === 'full' || k === 'fullOrb') return pbNormCfg(pbPlain(el.full));
    if (k === 'simp') return pbNormCfg(pbPlain(el.simplified));
    if (k === 'val' || k === 'valOrb') return pbNormCfg(pbPlain(el.valence));
    if (k === 'unpaired') return String(el.unpaired);
    if (k === 'paired') return String(el.pairs);
    if (k === 'shell') return el.shells.join(',');
    return '';
  }

  /* 已知量必须在 3—36 号里唯一对应一个元素，否则题目无法反推出元素 */
  var pbUniqCache = {};
  function pbUniqSet(k) {
    if (pbUniqCache[k]) return pbUniqCache[k];
    var counts = {}, z, v;
    for (z = 3; z <= 36; z++) {
      v = pbItemValue(D.byZ(z), k);
      counts[v] = (counts[v] || 0) + 1;
    }
    var set = {};
    for (z = 3; z <= 36; z++) {
      if (counts[pbItemValue(D.byZ(z), k)] === 1) set[z] = true;
    }
    pbUniqCache[k] = set;
    return set;
  }
  function pbKnownCandidates(el) {
    return PB_ITEMS.filter(function (it) { return pbUniqSet(it.k)[el.z]; });
  }
  function pbRandomKnown(el) {
    var cands = pbKnownCandidates(el);
    return cands[Math.floor(Math.random() * cands.length)] || PB_ITEMS[1];
  }

  /* 稀有气体核心与简化式剩余轨道（按层序 n 由低到高写） */
  function pbCoreOf(el) {
    var core = null;
    D.NOBLES.forEach(function (nb) { if (nb.z < el.z) core = nb; });
    return core;
  }
  function pbLayerSort(orbs) {
    return orbs.slice().sort(function (a, b) {
      return (a.n - b.n) || (PB_TYPE_ORDER[a.type] - PB_TYPE_ORDER[b.type]);
    });
  }
  function pbSimpParts(el) {
    var core = pbCoreOf(el);
    var rest = el.orbitals.filter(function (o) {
      return !core || D.FILL_ORDER.indexOf(o.label) > D.FILL_ORDER.indexOf(core.lastOrbital);
    });
    return { core: core, rest: pbLayerSort(rest) };
  }
  function compValenceOrbitals(el) {
    var sel;
    if (el.block === 'd') {
      sel = el.orbitals.filter(function (o) {
        return (o.n === el.period - 1 && o.type === 'd') || (o.n === el.period && o.type === 's');
      });
      sel.sort(function (a, b) { return a.n - b.n; });
    } else {
      sel = el.orbitals.filter(function (o) { return o.n === el.period; });
      sel.sort(function (a, b) { return PB_TYPE_ORDER[a.type] - PB_TYPE_ORDER[b.type]; });
    }
    return sel.length ? sel : el.orbitals.slice(-1);
  }

  /* ---- 错题本（键：元素序数:题项，总次数封顶 9） ---- */
  function recordMistake(z, key) {
    var mk = z + ':' + key;
    store.mistakes[mk] = Math.min(9, (store.mistakes[mk] || 0) + 1);
    saveStore();
  }
  function pbDecrementMistake(z, key) {
    var mk = z + ':' + key;
    if (!store.mistakes[mk]) return false;
    store.mistakes[mk]--;
    if (store.mistakes[mk] <= 0) delete store.mistakes[mk];
    saveStore();
    return true;
  }
  function pbMistakeTotal() {
    var n = 0, k;
    for (k in store.mistakes) {
      if (store.mistakes[k] > 0) n += store.mistakes[k];
    }
    return n;
  }

  /* ---- 练习范围 ---- */
  function pbRangeList() {
    var list = [], z;
    for (z = store.range.from; z <= store.range.to; z++) list.push(D.byZ(z));
    return list;
  }
  function pbRangeText(a, b) { return a === b ? String(a) : a + '—' + b; }
  function pbRenderRangeUI() {
    var r = store.range;
    var label = $('pbRangeLabel');
    if (label) label.textContent = pbRangeText(r.from, r.to) + ' 号 · 共 ' + (r.to - r.from + 1) + ' 种元素';
    var fromEl = $('pbRangeFrom'), toEl = $('pbRangeTo');
    if (fromEl) fromEl.value = String(r.from);
    if (toEl) toEl.value = String(r.to);
    document.querySelectorAll('#pbRangePresets .rp').forEach(function (b) {
      b.classList.toggle('on', +b.getAttribute('data-a') === r.from && +b.getAttribute('data-b') === r.to);
    });
  }
  function pbSyncAtlasControls() {
    var preset = $('atlasRangePreset');
    if (!preset) return;
    var table = { '1-36': '1-36a', '1-10': '1-10', '11-18': '11-18', '19-36': '19-36' };
    var key = store.range.from + '-' + store.range.to;
    if (table[key]) {
      preset.value = table[key];
      $('atlasCustomRange').hidden = true;
    } else {
      preset.value = 'custom';
      $('atlasCustomRange').hidden = false;
      $('atlasFrom').value = store.range.from;
      $('atlasTo').value = store.range.to;
    }
  }
  function applyPbRange(a, b) {
    a = Math.max(1, Math.min(36, a | 0));
    b = Math.max(1, Math.min(36, b | 0));
    if (a > b) { var t = a; a = b; b = t; }
    store.range = { from: a, to: b };
    saveStore();
    if (typeof atlasRange !== 'undefined') atlasRange = [a, b];
    pbRenderRangeUI();
    pbSyncAtlasControls();
    renderAtlasGrid();
    refreshPbHome();
  }
  function pbBuildRangeSelects() {
    ['pbRangeFrom', 'pbRangeTo'].forEach(function (id) {
      var sel = $(id);
      if (!sel) return;
      sel.innerHTML = D.ELEMENTS.map(function (el) {
        return '<option value="' + el.z + '">' + el.z + ' ' + el.sym + '</option>';
      }).join('');
    });
  }

  /* ---- 挑战登记 ---- */
  function pbStudentTag(st) { return st.cls + '|' + st.sid; }
  function pbReadStudent() {
    var cls = (($('pbStuCls') || {}).value || '').trim();
    var sid = ((($('pbStuId') || {}).value || '').replace(/\D/g, '')).slice(0, 4);
    var name = (($('pbStuName') || {}).value || '').trim();
    return { cls: cls, sid: sid, name: name, ok: !!(cls && /^\d{4}$/.test(sid) && name) };
  }
  function pbStuRecord(st) {
    var r = (st && store.stu && store.stu[pbStudentTag(st)]) || null;
    return r && r.best ? r : { best: 0, tries: 0 };
  }
  function pbSyncStudent() {
    var st = pbReadStudent();
    store.stuForm = { cls: st.cls, sid: st.sid, name: st.name };
    saveStore();
    var who = $('pbStuWho'), tip = $('pbStuTip'), clr = $('pbStuClear'), sidEl = $('pbStuId');
    if (who) who.textContent = st.ok ? (st.cls + ' · ' + st.sid + ' · ' + st.name) : (st.sid ? '还没填完' : '未填学号');
    if (clr) clr.hidden = !st.sid;
    if (tip) {
      tip.classList.remove('ok', 'bad');
      if (st.ok) {
        tip.classList.add('ok');
        tip.textContent = '已确认：' + st.cls + ' · ' + st.sid + ' · ' + st.name + '，可以开始综合挑战（5 题 · 满分 100，成绩取本机最高分）。';
      } else if (st.sid.length === 4) {
        tip.classList.add('bad');
        tip.textContent = '学号已填好，还差' + (!st.cls ? '班级' : '') + (!st.cls && !st.name ? '和' : '') + (!st.name ? '姓名' : '') + '，补上才能开始挑战。';
      } else {
        tip.textContent = '综合挑战共 5 道题、满分 100 分；填好班级、学号和姓名才能开始，成绩会按人保存到本机并取最高分。';
      }
    }
    if (sidEl) sidEl.classList.toggle('bad', st.sid.length === 4 && !st.ok);
    refreshPbHome();
    return st;
  }
  function refreshPbHome() {
    var list = pbRangeList(), n = list.length;
    var mastered = 0, cleared = 0, hasSpecial = false;
    list.forEach(function (el) {
      var s = starsOf(el.z);
      if (s === 3) mastered++;
      if (s > 0) cleared++;
      if (el.z === 24 || el.z === 29) hasSpecial = true;
    });
    var hm = $('pbHomeMastered'); if (hm) hm.textContent = mastered + '/' + n;
    var st = pbReadStudent(), rec = pbStuRecord(st);
    var hb = $('pbHomeBest');
    if (hb) hb.innerHTML = '5 题 · 满分 100' + (st.ok && rec.best ? '<br>最高 ' + rec.best + ' 分' : '');
    var mt = pbMistakeTotal();
    var hmk = $('pbHomeMistakes');
    if (hmk) hmk.textContent = mt ? mt + ' 处待巩固' : '暂无错题';
    var gr = $('pbGoReview');
    if (gr) gr.classList.toggle('dim', mt === 0);
    var hg = $('pbHomeGallerySub');
    if (hg) hg.textContent = '已通关 ' + cleared + '/' + n;
    var tip = $('pbHomeTip');
    if (tip) {
      tip.textContent = mastered === n && n > 0
        ? '当前范围的 ' + n + ' 种元素已全部精通，去综合挑战刷新纪录吧。'
        : (hasSpecial
          ? '小提示：Cr、Cu 的电子排布是“特例”，闯关时会遇到它们。'
          : '小提示：装电子先按能量顺序填满低能级，再核对洪特规则与特例。');
    }
  }
  function pbRecommendedZ() {
    var list = pbRangeList();
    for (var i = 0; i < list.length; i++) {
      if (starsOf(list[i].z) < 3) return list[i].z;
    }
    return list.length ? list[0].z : 1;
  }
  function pbNextToLearn(z) {
    var list = pbRangeList(), i, el;
    for (i = 0; i < list.length; i++) {
      el = list[i];
      if (el.z > z && starsOf(el.z) < 3) return el;
    }
    for (i = 0; i < list.length; i++) {
      el = list[i];
      if (el.z !== z && starsOf(el.z) < 3) return el;
    }
    return null;
  }
  function pbRoundKicker(el) {
    var list = pbRangeList(), i;
    for (i = 0; i < list.length; i++) {
      if (list[i].z === el.z) return '第 ' + (i + 1) + ' 关 · 共 ' + list.length + ' 关';
    }
    return '单元素专练 · 范围外';
  }

  /* ---- 弹层（通关结算 / 成绩单 / 元素小卡 / 速查表） ---- */
  var pbOverlayOnClose = null;
  function pbOpenOverlay(html, onClose) {
    var ov = $('pbOverlay'), panel = $('pbOverlayPanel');
    if (!ov || !panel) return;
    panel.innerHTML = html;
    ov.hidden = false;
    pbOverlayOnClose = onClose || null;
    panel.scrollTop = 0;
  }
  function pbCloseOverlay() {
    var ov = $('pbOverlay');
    if (ov) ov.hidden = true;
    var cb = pbOverlayOnClose;
    pbOverlayOnClose = null;
    if (cb) cb();
  }
  function pbElNote(el) {
    if (el.z === 24) return 'Cr 是特例：实际排布写成 3d5 4s1，3d 半充满（5 个电子各占一个轨道）更稳定。';
    if (el.z === 29) return 'Cu 是特例：实际排布写成 3d10 4s1，3d 全充满（10 个电子两两配对）更稳定。';
    if (el.block === 'd') return '价电子要把 (n−1)d 与 ns 两部分的电子一起数，别只看最外层。';
    if (el.block === 'p' && el.period === 4) return '31—36 号是主族元素，3d10 是内层电子，不写进价电子排布式。';
    if (el.z === 2 || el.z === 10 || el.z === 18 || el.z === 36) return '最外层已经排满，化学性质很不活泼，想想它的价电子排布为什么特殊。';
    if (el.block === 'p') return '主族元素的价电子只看最外层的 ns 和 np，数一数各放了几个。';
    return '先把电子按填充顺序排满，再从最外层挑出价电子，就得到价电子排布式。';
  }
  function pbStarsHTML(st) {
    return [0, 1, 2].map(function (i) {
      return '<i class="pb-star' + (i < st ? ' on' : '') + '">★</i>';
    }).join('');
  }
  function pbOpenElementModal(z) {
    var el = D.byZ(z);
    if (!el) return;
    var st = starsOf(z);
    var core = pbCoreOf(el);
    var status = st === 3 ? '已精通' : (st > 0 ? '已通关' : '未练习');
    pbOpenOverlay(
      '<div class="pb-el-modal">' +
        '<button type="button" class="pb-modal-x" data-pb-act="close" aria-label="关闭">✕</button>' +
        '<div class="pb-el-top">' +
          '<div class="pb-el-badge b-' + el.block + '"><span class="eb-z">' + el.z + '</span><span class="eb-sym">' + el.sym + '</span><span class="eb-name">' + el.name + '</span></div>' +
          '<div class="pb-el-side">' +
            '<div class="pb-el-title">' + el.name + '</div>' +
            '<div class="pb-el-sub">第 ' + el.period + ' 周期 · 第 ' + el.group + ' 族 · ' + el.block + ' 区' + (el.z >= store.range.from && el.z <= store.range.to ? '' : ' · 当前范围外') + '</div>' +
            '<div class="pb-el-stars">' + pbStarsHTML(st) + '<span>' + status + '</span></div>' +
          '</div>' +
        '</div>' +
        '<div class="pb-kv"><span>排布式</span><div>' + el.full + '</div></div>' +
        (core ? '<div class="pb-kv"><span>简化排布式</span><div>' + el.simplified + '</div></div>' : '') +
        '<div class="pb-kv"><span>价电子排布式</span><div>' + el.valence + '</div></div>' +
        '<div class="pb-note-box">' + pbElNote(el) + '</div>' +
        '<button type="button" class="btn btn-primary pb-wide" data-pb-act="el-practice" data-z="' + el.z + '">开始练习 ' + el.sym + '</button>' +
      '</div>',
      null
    );
  }
  function pbOpenRefTable() {
    var rows = D.ELEMENTS.map(function (el) {
      return '<tr data-pb-act="ref-row" data-z="' + el.z + '"><td class="pb-el-cell"><b>' + el.sym + '</b><small>' + el.name + '</small></td>' +
        '<td>' + el.simplified + '</td><td>' + el.valence + '</td></tr>';
    }).join('');
    pbOpenOverlay(
      '<div class="pb-ref">' +
        '<div class="pb-ref-head"><div class="pb-ref-title">排布式速查表</div><button type="button" class="pb-modal-x" data-pb-act="close" aria-label="关闭">✕</button></div>' +
        '<p class="muted">1—36 号元素 · 共 36 种 · 点任意一行，查看完整排布式与要点。</p>' +
        '<div class="pb-ref-scroll"><table class="pb-ref-table"><thead><tr><th>元素</th><th>简化排布式</th><th>价电子排布式</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '</div>',
      null
    );
  }

  /* ================= 元素闯关（三步） ================= */
  var pbRound = null;

  function pbBadSymbols(el) {
    var pool = [], seen = {};
    function add(z) {
      if (z >= 1 && z <= 36 && z !== el.z && !seen[z]) {
        seen[z] = 1;
        pool.push(D.byZ(z).sym);
      }
    }
    [el.z - 1, el.z + 1, el.z - 2, el.z + 2, el.z - 3, el.z + 3].forEach(add);
    D.ELEMENTS.forEach(function (x) { if (x.sym.charAt(0) === el.sym.charAt(0)) add(x.z); });
    D.ELEMENTS.forEach(function (x) { if (x.period === el.period) add(x.z); });
    return shuffle(pool).slice(0, 3);
  }
  function pbValTokens(el) {
    return compValenceOrbitals(el).map(function (o) { return { label: o.label, e: o.e }; });
  }
  function pbTokStr(toks) {
    return toks.map(function (t) { return t.label + t.e; }).join(' ');
  }
  function pbTokHTML(toks) {
    return toks.map(function (t) { return t.label + '<sup>' + t.e + '</sup>'; }).join(' ');
  }
  function pbBadValences(el) {
    var toks = pbValTokens(el);
    var correct = pbTokStr(toks);
    var out = [], seen = {};
    function clone() { return toks.map(function (t) { return { label: t.label, e: t.e }; }); }
    function tryAdd(list) {
      if (!list.length) return;
      for (var i = 0; i < list.length; i++) {
        var cap = D.CAP[list[i].label.charAt(1)] || 0;
        if (list[i].e < 1 || list[i].e > cap) return;
      }
      var s = pbTokStr(list);
      if (s !== correct && !seen[s]) { seen[s] = 1; out.push(list); }
    }
    toks.forEach(function (t, i) {
      var a = clone(); a[i].e -= 1; tryAdd(a);
      var b = clone(); b[i].e += 1; tryAdd(b);
      var c = clone(); c[i].label = t.label.charAt(0) + (t.label.charAt(1) === 's' ? 'p' : 's'); tryAdd(c);
      var d = clone(); d[i].label = (parseInt(t.label.charAt(0), 10) + 1) + t.label.charAt(1); tryAdd(d);
    });
    if (toks.length > 1) { tryAdd(toks.slice(1)); tryAdd(toks.slice(0, -1)); }
    if (el.block === 'p' && el.period === 4) tryAdd([{ label: '3d', e: 10 }].concat(clone()));
    if (toks[0] && parseInt(toks[0].label.charAt(0), 10) > 1) {
      tryAdd([{ label: (parseInt(toks[0].label.charAt(0), 10) - 1) + 's', e: 2 }].concat(clone()));
    }
    return shuffle(out).slice(0, 3);
  }
  function pbParseValToks(str) {
    var toks = [], re = /([1-4])([spd])(\d+)/g, m;
    while ((m = re.exec(str))) toks.push({ label: m[1] + m[2], e: +m[3] });
    return toks;
  }

  function pbSimpOrbitals(el) {
    return pbSimpParts(el).rest.map(function (o) {
      return { id: o.label, type: o.type, n: o.n, target: o.e, nOrb: D.BOXES[o.type], cap: D.CAP[o.type] };
    });
  }
  function startRound(z) {
    var el = D.byZ(clampZ(z));
    if (!el) return;
    pbEndQuiz();
    $('pbSetup').hidden = true;
    $('compPlay').hidden = true;
    $('roundPlay').hidden = false;
    pbRound = { e: el, step: 1, errs: 0, lock: false, t0: Date.now(), orbitals: pbSimpOrbitals(el), parts: {}, lastFill: null };
    pbRound.orbitals.forEach(function (o) { pbRound.parts[o.id] = 0; });
    try { selectElement(el.z); } catch (e) {}
    pbRenderStep();
    scrollToEl($('practice'));
  }
  function pbShowSetup() {
    $('roundPlay').hidden = true;
    $('compPlay').hidden = true;
    $('pbSetup').hidden = false;
    refreshPbHome();
    updateHeaderStats();
    renderAtlasGrid();
  }
  function pbRenderStepsBar() {
    var labels = ['符号', '排布', '价电子'];
    $('roundSteps').innerHTML = labels.map(function (l, i) {
      var n = i + 1;
      var cls = n < pbRound.step ? 'done' : (n === pbRound.step ? 'active' : '');
      var sn = n < pbRound.step ? '✓' : n;
      return '<div class="pb-step ' + cls + '"><span class="pb-step-n">' + sn + '</span><span>' + l + '</span></div>' + (i < 2 ? '<i class="pb-step-line"></i>' : '');
    }).join('');
  }
  function pbRenderStep() {
    if (!pbRound) return;
    pbRound.lock = false;
    pbRenderStepsBar();
    if (pbRound.step === 1) pbRenderStepSymbol();
    else if (pbRound.step === 2) pbRenderStepAssemble();
    else if (pbRound.step === 3) pbRenderStepValence();
  }
  function pbRenderStepSymbol() {
    var el = pbRound.e;
    var opts = shuffle([el.sym].concat(pbBadSymbols(el)));
    $('roundBody').innerHTML =
      '<div class="pb-step-card" id="pbStepCard">' +
        '<div class="pb-kicker">' + pbRoundKicker(el) + '</div>' +
        '<div class="pb-zcard"><span class="pb-znum">' + el.z + '</span></div>' +
        '<div class="pb-zlabel">原子序数</div>' +
        '<div class="pb-ask">它是哪种元素？选出正确的元素符号</div>' +
        '<div class="pb-opt-grid">' +
          opts.map(function (s) { return '<button type="button" class="pb-opt pb-sym-opt" data-sym="' + s + '">' + s + '</button>'; }).join('') +
        '</div>' +
        '<div class="pb-hint" id="roundHint"></div>' +
      '</div>';
  }
  function pbAsmBoxesHTML(o, count) {
    var html = '', i, up, dn;
    for (i = 0; i < o.nOrb; i++) {
      up = i < count;
      dn = (i + o.nOrb) < count;
      html += '<div class="pb-orb-box' + (up ? ' has' : '') + '">' +
        (up ? '<span class="arw up">↑</span>' : '') +
        (dn ? '<span class="arw dn">↓</span>' : '') +
      '</div>';
    }
    return html;
  }
  function pbRenderStepAssemble() {
    var el = pbRound.e;
    var core = pbCoreOf(el);
    pbRound.orbitals.forEach(function (o) { pbRound.parts[o.id] = 0; });
    pbRound.lastFill = null;
    var coreChip = core ? '<span class="pb-chip core">[' + core.sym + '] 核心</span><span class="pb-op">+</span>' : '';
    var line2 = core
      ? '共 <b>' + el.z + '</b> 个电子。核心用 [' + core.sym + '] 简写，只需把核心以外的电子排进下面轨道。'
      : '共 <b>' + el.z + '</b> 个电子，从最内层开始把电子排进下面轨道。';
    var panels = pbRound.orbitals.map(function (o) {
      return '<div class="pb-orb-panel" data-sub="' + o.id + '">' +
        '<div class="pb-orb-label"><b>' + o.id + '</b><span>' + o.nOrb + ' 轨道</span></div>' +
        '<div class="pb-orbitals" data-sub="' + o.id + '" title="点击给该能级加一个电子"></div>' +
        '<div class="pb-stepper">' +
          '<button type="button" class="pb-st-btn" data-act="dec" data-sub="' + o.id + '" aria-label="减少一个电子">−</button>' +
          '<span class="pb-st-cnt" data-sub="' + o.id + '">0</span>' +
          '<button type="button" class="pb-st-btn" data-act="inc" data-sub="' + o.id + '" aria-label="增加一个电子">+</button>' +
        '</div>' +
      '</div>';
    }).join('');
    $('roundBody').innerHTML =
      '<div class="pb-step-card pb-asm-card" id="pbStepCard">' +
        '<div class="pb-kicker">' + pbRoundKicker(el) + '</div>' +
        '<div class="asm-info">' +
          '<div class="asm-line1">' + coreChip + '<span class="pb-chip need">共 ' + el.z + ' 个电子</span></div>' +
          '<p class="asm-line2">' + line2 + '</p>' +
        '</div>' +
        panels +
        '<div class="asm-foot"><span class="muted">点 + 或轨道框加电子，装好后提交检查</span><span class="asm-count" id="asmCount">已放 0 个</span></div>' +
        '<div class="pb-hint" id="roundHint"></div>' +
        '<button type="button" class="btn btn-primary pb-wide" id="asmSubmit">检查排布</button>' +
      '</div>';
    pbRenderAssemble();
  }
  function pbRenderAssemble() {
    if (!pbRound) return;
    var placed = 0;
    pbRound.orbitals.forEach(function (o) {
      var c = pbRound.parts[o.id] || 0;
      placed += c;
      var area = document.querySelector('.pb-orb-panel[data-sub="' + o.id + '"] .pb-orbitals');
      if (area) area.innerHTML = pbAsmBoxesHTML(o, c);
      var cnt = document.querySelector('.pb-st-cnt[data-sub="' + o.id + '"]');
      if (cnt) cnt.textContent = c;
    });
    var pc = $('asmCount');
    if (pc) pc.innerHTML = '已放 <b>' + placed + '</b> 个';
  }
  function pbChangePart(sub, dir) {
    if (!pbRound || pbRound.lock) return;
    var o = null, i;
    for (i = 0; i < pbRound.orbitals.length; i++) {
      if (pbRound.orbitals[i].id === sub) { o = pbRound.orbitals[i]; break; }
    }
    if (!o) return;
    var prev = pbRound.parts[sub] || 0;
    var next = Math.max(0, Math.min(o.cap, prev + dir));
    if (next === prev) return;
    pbRound.parts[sub] = next;
    pbRound.lastFill = dir > 0 ? { sub: sub, idx: prev } : null;
    if (dir > 0) {
      var placed = pbRound.orbitals.reduce(function (s, x) { return s + (pbRound.parts[x.id] || 0); }, 0);
      tone(Math.min(720, 300 + placed * 26), 0.06, 0);
    } else {
      tone(210, 0.07, 0, 'triangle');
    }
    pbRenderAssemble();
  }
  function pbAsmHint(el, parts) {
    var total = pbRound.orbitals.reduce(function (s, o) { return s + (parts[o.id] || 0); }, 0);
    var need = pbRound.orbitals.reduce(function (s, o) { return s + o.target; }, 0);
    var coreTxt = pbCoreOf(el) ? '核心外' : '';
    if (total !== need) {
      if (total < need) return '还不对：' + coreTxt + '应排 ' + need + ' 个电子，现在只放了 ' + total + ' 个，还差 ' + (need - total) + ' 个。';
      return '放多了：' + coreTxt + '只需排 ' + need + ' 个电子，现在已经放了 ' + total + ' 个，减掉 ' + (total - need) + ' 个。';
    }
    if (el.z === 24) return '电子总数对了！但 Cr 是特例：3d 放 5 个、4s 只放 1 个才是实际排布，调整这两个轨道再试。';
    if (el.z === 29) return '电子总数对了！但 Cu 是特例：3d 放满 10 个、4s 只放 1 个才是实际排布，调整这两个轨道再试。';
    var inFillOrder = pbRound.orbitals.slice().sort(function (a, b) {
      return D.FILL_ORDER.indexOf(a.id) - D.FILL_ORDER.indexOf(b.id);
    });
    var i, oi, later;
    for (i = 0; i < inFillOrder.length; i++) {
      oi = inFillOrder[i];
      if ((parts[oi.id] || 0) < oi.target) {
        later = null;
        for (var j = i + 1; j < inFillOrder.length; j++) {
          if ((parts[inFillOrder[j].id] || 0) > 0) { later = inFillOrder[j]; break; }
        }
        if (later) return oi.id + ' 轨道还没放满（应放 ' + oi.target + ' 个），先把它放满，再填 ' + later.id + '。';
      }
    }
    for (i = 0; i < pbRound.orbitals.length; i++) {
      oi = pbRound.orbitals[i];
      if ((parts[oi.id] || 0) !== oi.target) {
        var cur = parts[oi.id] || 0;
        var extra = oi.type === 'p' ? ' p 能级有 3 个轨道：先各占 1 个，再配对。' : '';
        return cur < oi.target
          ? oi.id + ' 轨道应放 ' + oi.target + ' 个电子（现在放了 ' + cur + ' 个）。' + extra
          : oi.id + ' 轨道应该只放 ' + oi.target + ' 个电子（现在放了 ' + cur + ' 个），多了。' + extra;
      }
    }
    return '再检查一下各轨道的电子数。';
  }
  function pbSubmitAssemble() {
    if (!pbRound || pbRound.lock) return;
    var el = pbRound.e, p = pbRound.parts;
    var ok = pbRound.orbitals.every(function (o) { return (p[o.id] || 0) === o.target; });
    if (ok) {
      pbRound.lock = true;
      playAnswerSound(true);
      var btn = $('asmSubmit');
      if (btn) { btn.disabled = true; btn.innerHTML = '排布正确 ✓ ' + el.simplified; }
      pbRound.step = 3;
      var r = pbRound;
      setTimeout(function () { if (pbRound === r) pbRenderStep(); }, 900);
    } else {
      pbRound.errs++;
      recordMistake(el.z, 'full');
      playAnswerSound(false);
      pbShake($('pbStepCard'));
      pbShowHint('roundHint', pbAsmHint(el, p));
      pbRound.lock = true;
      var r2 = pbRound;
      setTimeout(function () { if (pbRound === r2 && pbRound.step === 2) pbRound.lock = false; }, 380);
    }
  }
  function pbValHint(el, chosenStr) {
    var toks = pbParseValToks(chosenStr);
    var outerN = el.period;
    var hasInner = toks.some(function (t) { return parseInt(t.label.charAt(0), 10) < outerN; });
    if (el.block === 'p') {
      if (el.z >= 31 && chosenStr.indexOf('3d') >= 0) return 'Ga—Kr 是主族元素，价电子只看最外层 4s、4p；3d10 属于内层电子，不能写进价电子排布式。';
      if (hasInner) return '主族元素的价电子排布式只写最外层电子，内层电子不要写进去。';
      return '主族元素的价电子排布式就是最外层电子排布：ns 和 np 各放几个，数一数 ' + el.sym + ' 最外层。';
    }
    if (el.block === 's') {
      if (hasInner) return '价电子排布式只写最外层电子，不需要写内层电子或稀有气体核心。';
      if (toks.length > 1) return el.sym + ' 的价电子只在最外层 ' + outerN + 's 轨道上，不会写到别的轨道去。';
      return el.sym + ' 是 s 区主族元素，价电子就是最外层 ' + outerN + 's 轨道上的电子，再数一数放了几个。';
    }
    if (el.z === 30 && chosenStr.indexOf('3d') < 0) return 'Zn 的价电子包括 3d10 和 4s2 两部分，3d 全充满的电子也算价电子。';
    if (el.z === 24) return 'Cr 是特例：价电子排布式是 3d5 4s1（半充满更稳定）。';
    if (el.z === 29) return 'Cu 是特例：价电子排布式是 3d10 4s1（全充满更稳定）。';
    return '过渡元素的价电子 = (n−1)d 电子 + ns 电子，再检查一下各自的数量。';
  }
  function pbRenderStepValence() {
    var el = pbRound.e;
    var correct = pbTokStr(pbValTokens(el));
    var opts = shuffle([correct].concat(pbBadValences(el).map(pbTokStr)));
    $('roundBody').innerHTML =
      '<div class="pb-step-card" id="pbStepCard">' +
        '<div class="pb-kicker">' + pbRoundKicker(el) + '</div>' +
        '<div class="pb-ask"><b class="pb-hl">' + el.sym + '</b> 的价电子排布式是？</div>' +
        '<div class="pb-opt-list">' +
          opts.map(function (v) { return '<button type="button" class="pb-opt" data-v="' + v + '">' + pbTokHTML(pbParseValToks(v)) + '</button>'; }).join('') +
        '</div>' +
        '<div class="pb-hint" id="roundHint"></div>' +
      '</div>';
  }
  function pbFinishRound() {
    if (!pbRound) return;
    var el = pbRound.e;
    var errs = pbRound.errs;
    var stars = errs === 0 ? 3 : (errs === 1 ? 2 : 1);
    if (stars > starsOf(el.z)) {
      store.progress[el.z] = { stars: stars };
      saveStore();
    }
    var secs = Math.max(1, Math.round((Date.now() - pbRound.t0) / 1000));
    var next = pbNextToLearn(el.z);
    var listN = pbRangeList().length;
    if (stars === 3) playAllSound(); else playAnswerSound(true);
    var core = pbCoreOf(el);
    pbOpenOverlay(
      '<div class="pb-result">' +
        '<div class="pb-res-kicker">' + pbRoundKicker(el) + ' · 通关</div>' +
        '<div class="pb-res-el b-' + el.block + '"><span class="re-z">' + el.z + '</span><span class="re-sym">' + el.sym + '</span><span class="re-name">' + el.name + '</span></div>' +
        '<div class="pb-res-stars">' + [0, 1, 2].map(function (i) {
          return '<span class="pb-rstar' + (i < stars ? ' on' : '') + '" style="animation-delay:' + (0.15 + i * 0.18).toFixed(2) + 's">★</span>';
        }).join('') + '</div>' +
        '<div class="pb-res-meta">用时 ' + secs + ' 秒 · 失误 ' + errs + ' 次' + (stars < 3 ? ' · 零失误可得 3 星' : '') + '</div>' +
        '<div class="pb-know">' +
          '<div class="pb-know-row"><span>排布式</span><div>' + el.full + '</div></div>' +
          (core ? '<div class="pb-know-row"><span>简化排布式</span><div>' + el.simplified + '</div></div>' : '') +
          '<div class="pb-know-row"><span>价电子排布式</span><div>' + el.valence + '</div></div>' +
        '</div>' +
        '<div class="pb-note-box">' + pbElNote(el) + '</div>' +
        '<div class="pb-res-btns">' +
          (next
            ? '<button type="button" class="btn btn-primary pb-wide" data-pb-act="round-next" data-z="' + next.z + '">下一关 · ' + next.sym + ' ' + next.name + '</button>'
            : '<div class="pb-res-all">当前范围的 ' + listN + ' 种元素已全部精通！</div>') +
          '<div class="pb-btn-row">' +
            '<button type="button" class="btn btn-ghost" data-pb-act="round-retry" data-z="' + el.z + '">再练一次</button>' +
            '<button type="button" class="btn btn-ghost" data-pb-act="round-gallery">返回图鉴</button>' +
          '</div>' +
        '</div>' +
      '</div>',
      function () {
        pbRound = null;
        pbShowSetup();
        scrollToEl($('atlas'));
      }
    );
    updateHeaderStats();
    renderAtlasGrid();
  }

  /* ================= 综合题（综合挑战 / 错题重练） ================= */
  var pbQuiz = null;
  var PB_ZONES = [
    { label: '第二周期', a: 3, b: 10 },
    { label: '第三周期', a: 11, b: 18 },
    { label: '19—25 号', a: 19, b: 25 },
    { label: '26—30 号', a: 26, b: 30 },
    { label: '31—36 号', a: 31, b: 36 }
  ];
  var PB_CHALLENGE_N = 5;
  var PB_CHALLENGE_FULL = 100;
  var PB_CHALLENGE_ITEMS = PB_CHALLENGE_N * 9;

  function compOrbitalCompactHTML(orbs) {
    return '<div class="t-orb">' + orbs.map(function (o) {
      return '<div class="t-orb-line"><span class="mini-label">' + o.label + '</span>' +
        boxesHTML(o, fullPlacedMap([o]), -1).replace(/class="obox"/g, 'class="mbox"') + '</div>';
    }).join('') + '</div>';
  }
  function compDiagramHTML(targetEl, kind, sourceEl) {
    if (kind === 'fullOrb') return compOrbitalCompactHTML(sourceEl.orbitals);
    if (kind === 'valOrb') return compOrbitalCompactHTML(compValenceOrbitals(sourceEl));
    return shellDiagramSVG(sourceEl);
  }
  function compMakeDiagramField(el, kind) {
    if (Math.random() < 0.5) return { source: el, isCorrect: true };
    var target = pbItemValue(el, kind);
    var cands = D.ELEMENTS.filter(function (x) { return x.z >= 3 && x.z <= 36 && x.z !== el.z; });
    cands.sort(function (a, b) {
      return (Math.abs(a.z - el.z) - Math.abs(b.z - el.z)) + Math.random() * 1.2;
    });
    for (var i = 0; i < cands.length; i++) {
      if (pbItemValue(cands[i], kind) !== target) return { source: cands[i], isCorrect: false };
    }
    return { source: cands[0], isCorrect: false };
  }
  function compDiagramShort(kind) {
    return kind === 'fullOrb' ? '核外排布图' : (kind === 'valOrb' ? '价电子排布图' : '原子结构示意图');
  }
  function compDiagramExplain(field, el) {
    var src = field.source;
    if (field.isCorrect) {
      return '所给图确实是 ' + el.sym + ' 的' + compDiagramShort(field.kind) + '，与已知量能对上。';
    }
    if (field.kind === 'valOrb') {
      var srcVal = compValenceOrbitals(src).reduce(function (s, o) { return s + o.e; }, 0);
      var tgtVal = compValenceOrbitals(el).reduce(function (s, o) { return s + o.e; }, 0);
      return '这张图实际是 ' + src.sym + ' 的价电子排布图（价电子共 ' + srcVal + ' 个），和 ' + el.sym + ' 的价电子（' + tgtVal + ' 个）不符，所以图是错的。';
    }
    return '这张图实际对应的是 ' + src.sym + '（' + src.z + ' 号）的' + compDiagramShort(field.kind) + '，所以图是错的。数一数图里的电子箭头或核电荷数就能验出来。';
  }
  function compAnswerHTML(el, k) {
    if (k === 'sym') return el.sym;
    if (k === 'z') return String(el.z);
    if (k === 'unpaired') return el.unpaired + ' 个';
    if (k === 'paired') return el.pairs + ' 对';
    if (k === 'full' || k === 'fullOrb') return el.full;
    if (k === 'simp') return el.simplified;
    if (k === 'val' || k === 'valOrb') return el.valence;
    return '';
  }
  function compAnswerPlain(el, k) { return pbPlain(compAnswerHTML(el, k)); }
  function pbGrade(el, field, rawValue, judgment) {
    if (field.kind === 'diagram') return judgment === (field.isCorrect ? 'correct' : 'wrong');
    var v = String(rawValue == null ? '' : rawValue);
    if (field.k === 'sym') {
      var t = v.trim();
      return t !== '' && t.toLowerCase() === el.sym.toLowerCase();
    }
    if (field.kind === 'num') {
      var t2 = v.trim();
      var expected = field.k === 'z' ? el.z : (field.k === 'unpaired' ? el.unpaired : el.pairs);
      return /^\d+$/.test(t2) && parseInt(t2, 10) === expected;
    }
    var nv = pbNormCfg(v);
    return nv !== '' && nv === pbNormCfg(compAnswerPlain(el, field.k));
  }
  function pbSymCandidates(el) {
    var pool = D.ELEMENTS.filter(function (x) { return x.z >= 3 && x.z <= 36 && x.sym !== el.sym; });
    pool.sort(function (a, b) {
      return (Math.abs(a.z - el.z) - Math.abs(b.z - el.z)) + (Math.random() - 0.5) * 2.6;
    });
    var near = pool.slice(0, 4).map(function (x) { return x.sym; });
    var far = shuffle(pool.slice(4)).slice(0, 4).map(function (x) { return x.sym; });
    return shuffle(near.concat(far, [el.sym]));
  }
  function pbMakeComposite(el, zoneLabel) {
    var known = pbRandomKnown(el);
    var asks = PB_ITEMS.filter(function (it) { return it.k !== known.k; }).map(function (it) {
      var f = { k: it.k, label: it.label, kind: it.kind, el: el, judgment: null };
      if (it.kind === 'diagram') {
        var made = compMakeDiagramField(el, it.k);
        f.source = made.source;
        f.isCorrect = made.isCorrect;
      }
      return f;
    });
    return { z: el.z, e: el, known: known, asks: asks, zoneLabel: zoneLabel || '' };
  }
  function pbPickZone(zone, avoidZ) {
    var zs = [], z;
    for (z = zone.a; z <= zone.b; z++) if (z !== avoidZ) zs.push(z);
    return D.byZ(zs[Math.floor(Math.random() * zs.length)] || zone.a);
  }
  function pbFillQueue() {
    if (!pbQuiz || pbQuiz.mode !== 'sprint') return;
    var prevZ = 0, i;
    pbQuiz.queue = [];
    for (i = 0; i < PB_CHALLENGE_N; i++) {
      var zone = PB_ZONES[i % PB_ZONES.length];
      var el = pbPickZone(zone, prevZ);
      prevZ = el.z;
      pbQuiz.queue.push(pbMakeComposite(el, zone.label));
    }
  }
  function pbKnownHTML(q) {
    var it = q.known, el = q.e, inner;
    if (it.kind === 'diagram') {
      inner = '<div class="comp-known-diameter"><div class="comp-known-diagram">' + compDiagramHTML(el, it.k, el) + '</div></div>';
    } else if (it.kind === 'arr') {
      inner = '<div class="comp-known-arr">' + compAnswerHTML(el, it.k) + '</div>';
    } else if (it.k === 'sym') {
      inner = '<div class="comp-known-big">' + el.sym + '</div>';
    } else if (it.k === 'z') {
      inner = '<div class="comp-known-big">' + el.z + '</div>';
    } else {
      inner = '<div class="comp-known-big">' + pbItemValue(el, it.k) + '</div><div class="comp-known-sub">' + (it.k === 'paired' ? '对成对电子' : '个未成对电子') + '</div>';
    }
    return '<div class="comp-known-label">已知 · ' + it.label + '</div>' + inner;
  }
  var PB_TOOLBAR = ['1s', '2s', '2p', '3s', '3p', '4s', '3d', '4p', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹', '⁰', '[He]', '[Ne]', '[Ar]'];
  function compFieldCardHTML(field, q) {
    var head = '<div class="comp-field-head"><span>' + field.label + '</span><span class="comp-field-status"></span></div>';
    var body = '';
    if (field.kind === 'diagram') {
      body = '<div class="comp-diagram">' + compDiagramHTML(field.el, field.k, field.source) + '</div>' +
        '<div class="comp-judge">' +
        '<button type="button" class="comp-judge-btn" data-judge="correct">✓ 图正确</button>' +
        '<button type="button" class="comp-judge-btn" data-judge="wrong">✗ 图错误</button></div>';
    } else if (field.k === 'sym') {
      body = '<input class="comp-input sym-in" data-comp-input="sym" type="text" readonly autocomplete="off" placeholder="点下方符号选一个">' +
        '<div class="pb-symchips">' +
        pbSymCandidates(field.el).map(function (s) {
          return '<button type="button" class="pb-symchip" data-pick="' + s + '">' + s + '</button>';
        }).join('') +
        '</div>';
    } else {
      var isNum = field.kind === 'num';
      body = '<input class="comp-input' + (isNum ? ' num' : '') + '" data-comp-input="' + field.k + '" type="text" ' +
        'inputmode="' + (isNum ? 'numeric' : 'text') + '" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="' +
        (isNum ? '填数字' : '如 1s2 2s2 … 或 [Ar]3d6 4s2') + '">';
      if (!isNum) {
        body += '<div class="comp-toolbar">' + PB_TOOLBAR.map(function (t) {
          return '<button type="button" class="comp-tool" data-insert="' + t + '">' + t + '</button>';
        }).join('') +
        '<button type="button" class="comp-tool" data-insert="__BACK__" aria-label="退格">⌫</button>' +
        '<button type="button" class="comp-tool" data-insert="__CLEAR__">清空</button></div>';
      }
    }
    return '<div class="comp-field" data-field="' + field.k + '">' + head + body +
      '<div class="comp-feedback" hidden></div></div>';
  }
  function compFieldEl(k) {
    return document.querySelector('.comp-field[data-field="' + k + '"]');
  }
  function pbUpdateHud() {
    if (!pbQuiz) return;
    var q = pbQuiz.queue[pbQuiz.idx];
    $('pbHudProg').textContent = (pbQuiz.idx + 1) + '/' + pbQuiz.queue.length;
    if (pbQuiz.mode === 'sprint') {
      $('pbHudMainLbl').textContent = '已对';
      $('pbHudMain').textContent = pbQuiz.correct;
      $('pbHudTimeWrap').hidden = false;
      $('pbHudTime').textContent = Math.floor((Date.now() - pbQuiz.startAt) / 1000);
    } else {
      $('pbHudMainLbl').textContent = '已清错题';
      $('pbHudMain').textContent = pbQuiz.fixed;
      $('pbHudTimeWrap').hidden = true;
    }
    $('pbTimerFill').style.width = (pbQuiz.queue.length ? (pbQuiz.idx / pbQuiz.queue.length) * 100 : 0) + '%';
    if (q) $('compQType').textContent = '综合题 · ' + q.zoneLabel + ' · 第 ' + (pbQuiz.idx + 1) + ' 题';
  }
  function pbRenderQuizQ() {
    if (!pbQuiz) return;
    var q = pbQuiz.queue[pbQuiz.idx];
    if (!q) return;
    $('compKnown').innerHTML = pbKnownHTML(q);
    $('compFields').innerHTML = q.asks.map(function (f) { return compFieldCardHTML(f, q); }).join('');
    $('compActionBtn').textContent = '提交答案';
    $('compTip').textContent = '';
    pbQuiz.locked = false;
    pbUpdateHud();
  }
  function pbSubmitQuiz() {
    if (!pbQuiz || pbQuiz.finished || pbQuiz.locked) return;
    var q = pbQuiz.queue[pbQuiz.idx];
    if (!q) return;
    var el = q.e;
    var missing = [];
    q.asks.forEach(function (f) {
      var card = compFieldEl(f.k);
      card.classList.remove('missing');
      if (f.kind === 'diagram') {
        if (!f.judgment) missing.push({ f: f, card: card });
      } else {
        var input = card.querySelector('[data-comp-input]');
        if (!input.value.trim()) missing.push({ f: f, card: card });
      }
    });
    if (missing.length) {
      missing.forEach(function (m) { m.card.classList.add('missing'); });
      $('compTip').textContent = '还有 ' + missing.length + ' 项没有完成（已标出），补上后再提交。';
      try { missing[0].card.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
      return;
    }
    pbQuiz.locked = true;
    var correctCount = 0;
    q.asks.forEach(function (f) {
      var card = compFieldEl(f.k);
      var raw = '', ok = false;
      if (f.kind === 'diagram') {
        ok = pbGrade(el, f, null, f.judgment);
      } else {
        var input = card.querySelector('[data-comp-input]');
        raw = input.value;
        ok = pbGrade(el, f, raw, null);
        input.disabled = true;
      }
      if (f.kind === 'diagram') {
        card.querySelectorAll('.comp-judge-btn').forEach(function (b) {
          b.disabled = true;
          if (b.getAttribute('data-judge') === f.judgment) b.classList.add(ok ? 'is-right' : 'is-wrong');
        });
      } else {
        card.querySelectorAll('.pb-symchip').forEach(function (b) { b.disabled = true; });
      }
      if (ok) {
        correctCount++;
        if (pbDecrementMistake(q.z, f.k) && pbQuiz.mode === 'review') pbQuiz.fixed++;
      } else {
        recordMistake(q.z, f.k);
        if (pbQuiz.mode === 'sprint') pbQuiz.wrongList.push({ z: q.z, key: f.k, label: f.label });
      }
      card.classList.add(ok ? 'correct' : 'wrong');
      card.querySelector('.comp-field-status').textContent = ok ? '✓' : '✗';
      var fb = card.querySelector('.comp-feedback');
      fb.hidden = false;
      if (f.kind === 'diagram') {
        fb.innerHTML = (ok ? '<strong>✓ 判断正确。</strong>' : '<strong>✗ 判断错误。</strong>') + compDiagramExplain(f, el) +
          (!ok ? '<div class="comp-correct-diagram"><span class="muted">正确的图应为：</span>' + compDiagramHTML(el, f.k, el) + '</div>' : '');
      } else if (ok) {
        fb.innerHTML = '<strong>✓ 回答正确。</strong>';
      } else {
        fb.innerHTML = '<strong>✗ 不对。</strong>你填的：「' + stripHTML(raw) + '」<br>正确答案：<strong>' + compAnswerHTML(el, f.k) + '</strong>';
      }
    });
    if (correctCount === q.asks.length) playAllSound();
    else playAnswerSound(correctCount > 0);
    var isLast = pbQuiz.idx >= pbQuiz.queue.length - 1;
    if (pbQuiz.mode === 'sprint') {
      pbQuiz.correct += correctCount;
      pbQuiz.total += q.asks.length;
      pbQuiz.perQ.push({ z: q.z, ok: correctCount, n: q.asks.length });
      $('compActionBtn').textContent = isLast ? '查看成绩' : '下一题 →';
      $('compTip').textContent = '本题答对 ' + correctCount + ' / ' + q.asks.length + ' 项。' +
        (isLast ? '5 题已答完，正在自动出分…' : '看完每项反馈再点下一题。');
      if (isLast) {
        pbQuiz.autoTimer = setTimeout(function () {
          if (pbQuiz && !pbQuiz.finished) pbFinishQuiz();
        }, 1500);
      }
    } else {
      $('compActionBtn').textContent = isLast ? '完成重练' : '下一题 →';
      $('compTip').textContent = '本题答对 ' + correctCount + ' / ' + q.asks.length + ' 项，错题本还剩 ' + pbMistakeTotal() + ' 处。';
    }
    pbUpdateHud();
    refreshPbHome();
    try { $('compActionBtn').scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
  }
  function pbNextQuiz() {
    if (!pbQuiz || pbQuiz.finished) return;
    if (pbQuiz.mode === 'sprint' && pbQuiz.idx >= pbQuiz.queue.length - 1) { pbFinishQuiz(); return; }
    pbQuiz.idx++;
    if (pbQuiz.idx >= pbQuiz.queue.length) { pbFinishQuiz(); return; }
    pbRenderQuizQ();
    scrollToEl($('compPlay'));
  }
  function pbEndQuiz() {
    if (pbQuiz) {
      if (pbQuiz.timer) clearInterval(pbQuiz.timer);
      if (pbQuiz.autoTimer) clearTimeout(pbQuiz.autoTimer);
    }
    pbQuiz = null;
  }
  function pbShowQuiz() {
    $('pbSetup').hidden = true;
    $('roundPlay').hidden = true;
    $('compPlay').hidden = false;
  }
  function startPbQuiz(mode) {
    if (mode === 'review') {
      var seen = {}, zs = [], k;
      for (k in store.mistakes) {
        if (!(store.mistakes[k] > 0)) continue;
        var z = parseInt(k.split(':')[0], 10);
        if (!D.byZ(z) || seen[z]) continue;
        seen[z] = 1;
        zs.push(z);
      }
      if (!zs.length) { pbToast('暂无错题'); return false; }
      shuffle(zs);
      var queue = zs.slice(0, 10).map(function (z) { return pbMakeComposite(D.byZ(z), '错题巩固'); });
      pbQuiz = { mode: 'review', queue: queue, idx: 0, locked: false, fixed: 0, finished: false, timer: null, autoTimer: null };
      $('compHudTitle').textContent = '错题重练';
    } else {
      var st = pbReadStudent();
      if (!st.ok) {
        pbToast('请先在「挑战登记」里填好班级、学号和姓名，再开始综合挑战');
        pbShake($('pbStuBlock'));
        scrollToEl($('pbStuBlock'));
        var si = $('pbStuId');
        if (si) { try { si.focus({ preventScroll: true }); } catch (e) { try { si.focus(); } catch (e2) {} } }
        return false;
      }
      var rec = pbStuRecord(st);
      pbQuiz = {
        mode: 'sprint', queue: [], idx: 0, locked: false,
        correct: 0, total: 0, perQ: [], wrongList: [], finished: false,
        timer: null, autoTimer: null, startAt: Date.now(),
        student: { cls: st.cls, sid: st.sid, name: st.name },
        attempt: Math.min(999, (rec.tries || 0) + 1)
      };
      pbFillQueue();
      $('compHudTitle').textContent = '综合挑战 · ' + PB_CHALLENGE_N + ' 题 / ' + PB_CHALLENGE_FULL + ' 分';
    }
    pbRound = null;
    pbShowQuiz();
    pbRenderQuizQ();
    if (pbQuiz.mode === 'sprint') {
      var myQuiz = pbQuiz;
      pbQuiz.timer = setInterval(function () {
        if (!pbQuiz || pbQuiz !== myQuiz || pbQuiz.finished) return;
        $('pbHudTime').textContent = Math.floor((Date.now() - pbQuiz.startAt) / 1000);
      }, 250);
    }
    scrollToEl($('compPlay'));
    return true;
  }
  function pbLeaveQuiz() {
    if (pbQuiz && pbQuiz.mode === 'sprint' && !pbQuiz.finished && pbQuiz.total > 0) {
      if (!window.confirm('挑战共 ' + PB_CHALLENGE_N + ' 题，现在退出本次成绩不保存，确定退出？')) return;
    }
    pbEndQuiz();
    pbShowSetup();
  }
  function pbFinishQuiz() {
    if (!pbQuiz || pbQuiz.finished) return;
    pbQuiz.finished = true;
    if (pbQuiz.timer) { clearInterval(pbQuiz.timer); pbQuiz.timer = null; }
    if (pbQuiz.autoTimer) { clearTimeout(pbQuiz.autoTimer); pbQuiz.autoTimer = null; }
    if (pbQuiz.mode === 'sprint') {
      playAllSound();
      var elapsedSec = Math.max(1, Math.round((Date.now() - pbQuiz.startAt) / 1000));
      var score = Math.round(pbQuiz.correct / PB_CHALLENGE_ITEMS * PB_CHALLENGE_FULL);
      var stu = pbQuiz.student, tag = pbStudentTag(stu);
      var prevBest = pbStuRecord(stu).best || 0;
      var isBest = score > prevBest;
      var bestScore = Math.max(prevBest, score);
      store.stu[tag] = { best: bestScore, tries: Math.min(999, (pbStuRecord(stu).tries || 0) + 1), name: stu.name };
      saveStore();
      var rank = score >= 100 ? '满分 · 排布宗师' : (score >= 85 ? '排布高手' : (score >= 60 ? '排布学徒' : '排布新手'));
      var acc = Math.round(pbQuiz.correct / PB_CHALLENGE_ITEMS * 100);
      var seen = {}, chips = [];
      pbQuiz.wrongList.forEach(function (w) {
        var key = w.z + ':' + w.key;
        if (seen[key]) return;
        seen[key] = true;
        chips.push({ sym: D.byZ(w.z).sym, label: w.label });
      });
      var qChips = pbQuiz.perQ.map(function (p, i) {
        return '<span class="' + (p.ok === p.n ? 'ok' : 'bad') + '">第' + (i + 1) + '题 ' + p.ok + '/' + p.n + '</span>';
      }).join('');
      var fullCount = pbQuiz.perQ.filter(function (p) { return p.ok === p.n; }).length;
      pbOpenOverlay(
        '<div class="pb-result">' +
          '<div class="pb-res-kicker">综合挑战 · ' + PB_CHALLENGE_N + ' 题完成</div>' +
          '<div class="pb-score-big">' + score + '<small>/ ' + PB_CHALLENGE_FULL + ' 分</small></div>' +
          '<div class="pb-rank-pill">' + rank + (isBest ? ' · 新纪录' : ' · 本机最高 ' + bestScore + ' 分') + '</div>' +
          '<div class="pb-res-meta">' + stu.cls + ' ' + stu.sid + ' ' + stu.name + ' · 用时 ' + elapsedSec + ' 秒 · 答对 ' + pbQuiz.correct + '/' + PB_CHALLENGE_ITEMS + ' 项</div>' +
          '<div class="pb-stat-grid">' +
            '<div><b>' + fullCount + '/' + PB_CHALLENGE_N + '</b><span>全对题数</span></div>' +
            '<div><b>' + pbQuiz.correct + '/' + PB_CHALLENGE_ITEMS + '</b><span>答对项数</span></div>' +
            '<div><b>' + acc + '%</b><span>正确率</span></div>' +
            '<div><b>' + bestScore + '</b><span>本机最高</span></div>' +
          '</div>' +
          '<div class="pb-res-qs">' + qChips + '</div>' +
          '<div class="pb-res-upload ok">✓ 成绩已保存到本机（' + stu.cls + ' ' + stu.sid + ' ' + stu.name + ' ' + score + ' 分，按人取最高分）</div>' +
          (chips.length
            ? '<div class="pb-wrong-box"><div class="pb-wb-title">本轮错题 · 已存入错题本</div><div class="pb-wb-chips">' +
              chips.slice(0, 10).map(function (c) { return '<span class="pb-wb-chip"><b>' + c.sym + '</b>' + c.label + '</span>'; }).join('') +
              '</div></div>'
            : '<div class="pb-wrong-box"><div class="pb-wb-title">全对！本轮没有错题</div></div>') +
          '<div class="pb-res-btns">' +
            '<button type="button" class="btn btn-primary pb-wide" data-pb-act="quiz-again">再来一局</button>' +
            '<div class="pb-btn-row">' +
              (pbMistakeTotal() ? '<button type="button" class="btn btn-ghost" data-pb-act="quiz-review">错题重练 (' + pbMistakeTotal() + ')</button>' : '') +
              '<button type="button" class="btn btn-ghost" data-pb-act="quiz-home">返回首页</button>' +
            '</div>' +
          '</div>' +
        '</div>',
        function () { pbEndQuiz(); pbShowSetup(); }
      );
    } else {
      playAllSound();
      var fixed = pbQuiz.fixed, left = pbMistakeTotal();
      pbOpenOverlay(
        '<div class="pb-result">' +
          '<div class="pb-res-kicker">错题重练 · 完成</div>' +
          '<div class="pb-score-big">' + fixed + '<small>处错题已清</small></div>' +
          '<div class="pb-rank-pill">' + (left ? '错题本还剩 ' + left + ' 处易错' : '错题本已清空，漂亮！') + '</div>' +
          '<div class="pb-res-btns">' +
            (left ? '<button type="button" class="btn btn-primary pb-wide" data-pb-act="rev-again">再刷一轮错题</button>' : '') +
            '<div class="pb-btn-row">' +
              '<button type="button" class="btn btn-ghost" data-pb-act="rev-sprint">去综合挑战</button>' +
              '<button type="button" class="btn btn-ghost" data-pb-act="quiz-home">返回首页</button>' +
            '</div>' +
          '</div>' +
        '</div>',
        function () { pbEndQuiz(); pbShowSetup(); }
      );
    }
    refreshPbHome();
  }

  /* ---- 交互绑定 ---- */
  $('pbRangePresets').addEventListener('click', function (e) {
    var b = pbClosest(e.target, '.rp');
    if (!b) return;
    applyPbRange(+b.getAttribute('data-a'), +b.getAttribute('data-b'));
    pbToast('练习范围：' + pbRangeText(store.range.from, store.range.to) + ' 号（共 ' + (store.range.to - store.range.from + 1) + ' 种元素）');
  });
  ['pbRangeFrom', 'pbRangeTo'].forEach(function (id) {
    $(id).addEventListener('change', function () {
      applyPbRange(+$('pbRangeFrom').value, +$('pbRangeTo').value);
    });
  });
  ['pbStuCls', 'pbStuId', 'pbStuName'].forEach(function (id) {
    var el = $(id);
    if (!el) return;
    el.addEventListener('input', function () {
      if (id === 'pbStuId') {
        var v = el.value.replace(/\D/g, '').slice(0, 4);
        if (v !== el.value) el.value = v;
      }
      pbSyncStudent();
    });
    el.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Enter') return;
      ev.preventDefault();
      if (id === 'pbStuId') {
        if (pbReadStudent().ok) startPbQuiz('sprint');
        else { try { $('pbStuName').focus(); } catch (e) {} }
      } else if (id === 'pbStuCls') {
        try { $('pbStuId').focus(); } catch (e) {}
      } else if (pbReadStudent().ok) {
        startPbQuiz('sprint');
      }
    });
  });
  $('pbStuClear').addEventListener('click', function () {
    $('pbStuId').value = '';
    $('pbStuName').value = '';
    pbSyncStudent();
    try { $('pbStuId').focus(); } catch (e) {}
  });
  var pbResetArmed = false, pbResetTimer = null;
  $('pbReset').addEventListener('click', function () {
    var btn = $('pbReset');
    if (!pbResetArmed) {
      pbResetArmed = true;
      btn.textContent = '再点一次确认清除（不可恢复）';
      btn.classList.add('warn');
      clearTimeout(pbResetTimer);
      pbResetTimer = setTimeout(function () {
        pbResetArmed = false;
        btn.textContent = '清除本机练习记录';
        btn.classList.remove('warn');
      }, 3000);
      return;
    }
    clearTimeout(pbResetTimer);
    pbResetArmed = false;
    btn.textContent = '清除本机练习记录';
    btn.classList.remove('warn');
    store.progress = {};
    store.mistakes = {};
    store.stu = {};
    store.stuForm = { cls: '', sid: '', name: '' };
    store.range = { from: 1, to: 36 };
    saveStore();
    $('pbStuCls').value = '';
    $('pbStuId').value = '';
    $('pbStuName').value = '';
    applyPbRange(1, 36);
    pbSyncStudent();
    updateHeaderStats();
    pbToast('已清除本机练习记录');
  });
  $('pbGoRound').addEventListener('click', function () { startRound(pbRecommendedZ()); });
  $('pbGoSprint').addEventListener('click', function () { startPbQuiz('sprint'); });
  $('pbGoReview').addEventListener('click', function () {
    if (pbMistakeTotal() === 0) {
      pbToast('暂无错题，先去闯关或综合挑战吧');
      pbShake($('pbGoReview'));
      return;
    }
    startPbQuiz('review');
  });
  var pbRefBtn = $('pbRefBtn');
  if (pbRefBtn) pbRefBtn.addEventListener('click', pbOpenRefTable);
  $('roundBackBtn').addEventListener('click', function () {
    pbRound = null;
    pbShowSetup();
  });
  $('compQuitBtn').addEventListener('click', pbLeaveQuiz);
  $('compActionBtn').addEventListener('click', function () {
    if (!pbQuiz || pbQuiz.finished) return;
    if (!pbQuiz.locked) { pbSubmitQuiz(); return; }
    if (pbQuiz.autoTimer) { clearTimeout(pbQuiz.autoTimer); pbQuiz.autoTimer = null; }
    pbNextQuiz();
  });
  $('roundBody').addEventListener('click', function (e) {
    if (!pbRound || pbRound.lock) return;
    var el = pbRound.e;
    var symBtn = pbClosest(e.target, '[data-sym]');
    if (symBtn && !symBtn.disabled) {
      if (symBtn.getAttribute('data-sym') === el.sym) {
        symBtn.classList.add('ok');
        pbRound.lock = true;
        playAnswerSound(true);
        pbRound.step = 2;
        pbRound.orbitals.forEach(function (o) { pbRound.parts[o.id] = 0; });
        pbRound.lastFill = null;
        var r = pbRound;
        setTimeout(function () { if (pbRound === r) pbRenderStep(); }, 420);
      } else {
        symBtn.classList.add('bad');
        symBtn.disabled = true;
        pbRound.errs++;
        recordMistake(el.z, 'sym');
        playAnswerSound(false);
        pbShake($('pbStepCard'));
        pbShowHint('roundHint', '不对哦。提示：它位于第 ' + el.period + ' 周期、第 ' + el.group + ' 族。');
        refreshPbHome();
      }
      return;
    }
    var valBtn = pbClosest(e.target, '[data-v]');
    if (valBtn && !valBtn.disabled) {
      var correct = pbTokStr(pbValTokens(el));
      if (valBtn.getAttribute('data-v') === correct) {
        valBtn.classList.add('ok');
        pbRound.lock = true;
        playAnswerSound(true);
        pbRound.step = 4;
        var r2 = pbRound;
        setTimeout(function () { if (pbRound === r2) pbFinishRound(); }, 520);
      } else {
        valBtn.classList.add('bad');
        valBtn.disabled = true;
        pbRound.errs++;
        recordMistake(el.z, 'val');
        playAnswerSound(false);
        pbShake($('pbStepCard'));
        pbShowHint('roundHint', pbValHint(el, valBtn.getAttribute('data-v')));
        refreshPbHome();
      }
      return;
    }
    var asmBtn = pbClosest(e.target, '#asmSubmit');
    if (asmBtn) { pbSubmitAssemble(); return; }
    var stBtn = pbClosest(e.target, '.pb-st-btn');
    if (stBtn) {
      pbChangePart(stBtn.getAttribute('data-sub'), stBtn.getAttribute('data-act') === 'inc' ? 1 : -1);
      return;
    }
    var orbArea = pbClosest(e.target, '.pb-orbitals');
    if (orbArea) pbChangePart(orbArea.getAttribute('data-sub'), 1);
  });
  $('compFields').addEventListener('click', function (e) {
    if (!pbQuiz || pbQuiz.locked || pbQuiz.finished) return;
    var pickBtn = pbClosest(e.target, '[data-pick]');
    if (pickBtn && !pickBtn.disabled) {
      var pcard = pbClosest(pickBtn, '.comp-field');
      var pinput = pcard ? pcard.querySelector('[data-comp-input]') : null;
      if (pinput) {
        pinput.value = pickBtn.getAttribute('data-pick');
        pcard.classList.remove('missing');
        pcard.querySelectorAll('.pb-symchip').forEach(function (b) {
          b.classList.toggle('selected', b === pickBtn);
        });
      }
      return;
    }
    var toolBtn = pbClosest(e.target, '[data-insert]');
    if (toolBtn) {
      var card = pbClosest(toolBtn, '.comp-field');
      var input = card ? card.querySelector('[data-comp-input]') : null;
      if (!input || input.disabled) return;
      var t = toolBtn.getAttribute('data-insert');
      var start = (typeof input.selectionStart === 'number' && input.selectionStart != null) ? input.selectionStart : input.value.length;
      var end = (typeof input.selectionEnd === 'number' && input.selectionEnd != null) ? input.selectionEnd : input.value.length;
      if (t === '__BACK__') {
        var delFrom = Math.max(0, start - 1);
        input.value = input.value.slice(0, delFrom) + input.value.slice(end);
        try { input.setSelectionRange(delFrom, delFrom); } catch (err) {}
      } else if (t === '__CLEAR__') {
        input.value = '';
      } else {
        input.value = input.value.slice(0, start) + t + input.value.slice(end);
        var pos = start + t.length;
        try { input.setSelectionRange(pos, pos); } catch (err) {}
      }
      input.focus();
      return;
    }
    var judgeBtn = pbClosest(e.target, '[data-judge]');
    if (judgeBtn && !judgeBtn.disabled) {
      var jcard = pbClosest(judgeBtn, '.comp-field');
      var key = jcard.getAttribute('data-field');
      var q = pbQuiz.queue[pbQuiz.idx];
      q.asks.forEach(function (f) { if (f.k === key) f.judgment = judgeBtn.getAttribute('data-judge'); });
      jcard.querySelectorAll('.comp-judge-btn').forEach(function (b) {
        b.classList.toggle('selected', b.getAttribute('data-judge') === judgeBtn.getAttribute('data-judge'));
      });
      jcard.classList.remove('missing');
    }
  });
  $('compFields').addEventListener('input', function (e) {
    var card = pbClosest(e.target, '.comp-field');
    if (card) card.classList.remove('missing');
  });
  $('compFields').addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return;
    var inp = e.target;
    if (!inp.getAttribute || !inp.getAttribute('data-comp-input')) return;
    e.preventDefault();
    var inputs = Array.prototype.slice.call(document.querySelectorAll('#compFields [data-comp-input]'));
    var idx = inputs.indexOf(inp);
    if (idx >= 0 && idx < inputs.length - 1) inputs[idx + 1].focus();
    else pbSubmitQuiz();
  });
  $('pbOverlayPanel').addEventListener('click', function (e) {
    var btn = pbClosest(e.target, '[data-pb-act]');
    if (!btn) return;
    var act = btn.getAttribute('data-pb-act');
    if (act === 'close') { pbCloseOverlay(); return; }
    if (act === 'el-practice') {
      var z1 = +btn.getAttribute('data-z');
      pbCloseOverlay();
      startRound(z1);
      return;
    }
    if (act === 'ref-row') { pbOpenElementModal(+btn.getAttribute('data-z')); return; }
    if (act === 'round-next' || act === 'round-retry') {
      var z2 = +btn.getAttribute('data-z');
      pbCloseOverlay();
      startRound(z2);
      return;
    }
    if (act === 'round-gallery') { pbCloseOverlay(); return; }
    if (act === 'quiz-again') { pbCloseOverlay(); startPbQuiz('sprint'); return; }
    if (act === 'quiz-review') { pbCloseOverlay(); startPbQuiz('review'); return; }
    if (act === 'rev-again') { pbCloseOverlay(); startPbQuiz('review'); return; }
    if (act === 'rev-sprint') { pbCloseOverlay(); startPbQuiz('sprint'); return; }
    if (act === 'quiz-home') { pbCloseOverlay(); return; }
  });
  $('pbOverlay').addEventListener('click', function (e) {
    if (e.target === $('pbOverlay')) pbCloseOverlay();
  });

  /* 初始化：范围控件、登记回填、首页卡片数字 */
  pbBuildRangeSelects();
  pbRenderRangeUI();
  if (store.stuForm) {
    if ($('pbStuCls')) $('pbStuCls').value = store.stuForm.cls || '';
    if ($('pbStuId')) $('pbStuId').value = store.stuForm.sid || '';
    if ($('pbStuName')) $('pbStuName').value = store.stuForm.name || '';
  }
  pbSyncStudent();
  refreshPbHome();
  updateHeaderStats();
  window.__pbState = function () { return { quiz: pbQuiz, round: pbRound, store: store, makeComposite: pbMakeComposite }; };

  function coreOf(el) { return pbCoreOf(el); } /* 教师推导讲评复用 */
  var EXTRA_NOTES = {}; /* 元素补充要点（预留，可按元素填写） */
  /* ---- 教师出题模式的题型生成（供教师界面的出题模式调用） ---- */
  var QTYPE_LABEL = { full: '核外排布式', simplified: '简化排布式', valence: '价电子排布式', shells: '电子层排布', unpaired: '未成对电子数', identify: '由排布认元素' };
  function makeQuestion(el, type) {
    var q = { type: type, el: el, prompt: '', promptSub: '', options: [], answerPlain: '' };
    function neighborHTMLs(getter, count) {
      var out = [], seen = {}, tries = 0;
      var candZs = [el.z - 2, el.z - 1, el.z + 1, el.z + 2, el.z - 3, el.z + 3, el.z - 5, el.z + 5];
      while (out.length < count && tries < 40) {
        tries++;
        var z = candZs[Math.floor(Math.random() * candZs.length)];
        if (z < 1 || z > 36 || z === el.z) continue;
        var h = getter(D.byZ(z));
        var p = stripHTML(h);
        if (!seen[p]) { seen[p] = 1; out.push(h); }
      }
      return out;
    }
    function buildOpts(correctHTML, disHTMLs) {
      var list = [{ html: correctHTML, correct: true }];
      var seen = {};
      seen[stripHTML(correctHTML)] = 1;
      shuffle(disHTMLs.slice()).forEach(function (h) {
        var p = stripHTML(h);
        if (!seen[p] && list.length < 4) { seen[p] = 1; list.push({ html: h, correct: false }); }
      });
      return shuffle(list);
    }
    if (type === 'full') {
      q.prompt = '写出 ' + el.sym + '（' + el.name + '）的核外电子排布式。';
      q.promptSub = '按电子层由内到外书写，上标数字之和应等于原子序数 ' + el.z + '。';
      q.answerPlain = stripHTML(el.full);
      var dis = neighborHTMLs(function (x) { return x.full; }, 3);
      if (el.isException) dis.unshift(D.fullHTML(el.naiveOrbitals));
      q.options = buildOpts(el.full, dis);
    } else if (type === 'simplified') {
      q.prompt = '写出 ' + el.sym + '（' + el.name + '）的简化排布式（用稀有气体核心表示内层）。';
      q.answerPlain = stripHTML(el.simplified);
      var dis2 = neighborHTMLs(function (x) { return x.simplified; }, 3);
      if (stripHTML(el.full) !== stripHTML(el.simplified)) dis2.unshift(el.full);
      q.options = buildOpts(el.simplified, dis2);
    } else if (type === 'valence') {
      q.prompt = '写出 ' + el.sym + '（' + el.name + '）的价电子排布式。';
      q.promptSub = el.block === 'd' ? 'd 区元素：(n−1)d 与 ns 两部分都要写。' : '主族元素：只看最外层的 ns、np。';
      q.answerPlain = stripHTML(el.valence);
      var dis3 = pbBadValences(el).map(pbTokHTML).concat(neighborHTMLs(function (x) { return x.valence; }, 2));
      q.options = buildOpts(el.valence, dis3);
    } else if (type === 'shells') {
      q.prompt = el.sym + '（' + el.name + '）的电子层排布是怎样的？';
      q.promptSub = '按 K、L、M、N 的顺序写出各层电子数。';
      q.answerPlain = el.shellStr;
      q.options = buildOpts(el.shellStr, neighborHTMLs(function (x) { return x.shellStr; }, 3));
    } else if (type === 'unpaired') {
      q.prompt = el.sym + '（' + el.name + '）有多少个未成对电子？';
      q.promptSub = '先画轨道盒：每个轨道先单占，再配对。';
      q.answerPlain = el.unpaired + ' 个';
      q.options = buildOpts(el.unpaired + ' 个', neighborHTMLs(function (x) { return x.unpaired + ' 个'; }, 3));
    } else { /* identify：由排布认元素 */
      q.prompt = '排布式 ' + el.simplified + ' 对应的是哪种元素？';
      q.promptSub = '先数上标求出电子总数，再到周期表里对号入座。';
      q.answerPlain = el.sym;
      q.options = buildOpts(el.sym, neighborHTMLs(function (x) { return x.sym; }, 3));
    }
    return q;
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
