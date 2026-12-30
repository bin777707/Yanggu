/* 13K 街机厅 — 主程序 */
(function () {
  'use strict';

  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };

  var LS = {
    fav: 'yk.fav', set: 'yk.set', last: 'yk.last'
  };
  function store(key, val) {
    try {
      if (val === undefined) { var v = localStorage.getItem(key); return v ? JSON.parse(v) : null; }
      localStorage.setItem(key, JSON.stringify(val));
    } catch (e) { return null; }
  }

  var S = {
    games: [],
    filter: 'all',
    fav: store(LS.fav) || {},
    set: store(LS.set) || { opacity: 0.92, scale: 1, visible: true },
    layout: store('yk.layout') || {},
    autoq: store('yk.autoq') || {},   /* 每款游戏实测出来的画质档（掉帧才会降，不预先砍） */
    cur: null,
    frame: null,
    errors: [],
    pendingSnap: null,
    loading: false,
    prelude: null,
    gmG: null,
    sheet: null,
    held: null,         /* 自动续玩：停在后台的那一局 */
    slots: { 1: null, 2: null, 3: null }
  };

  /* 设置项默认值：省电开关默认关（先保手感），帧预算会自己往下降；
   * 老用户的旧设置里没有新字段，这里补齐。 */
  (function () {
    var d = { opacity: 0.92, scale: 1, visible: true, hires: true, flow: false, eco: false, mute: false };
    for (var k in d) { if (!(k in S.set)) S.set[k] = d[k]; }
  })();

  /* ---------------- 工具 ---------------- */
  function toast(msg, ms) {
    var t = $('#toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove('on'); }, ms || 2200);
  }
  function hint(msg, ms) {
    var h = $('#hint');
    if (!msg) { h.classList.remove('on'); return; }
    h.textContent = msg;
    h.classList.add('on');
    clearTimeout(hint._t);
    hint._t = setTimeout(function () { h.classList.remove('on'); }, ms || 3000);
  }
  /* ---------------- 存档：进度快照的读写工具 ----------------
   * 一局的「进度」可能有两份：
   *   1) 内存里的那一局（iframe 原样留着，任何游戏都能原样续上）
   *   2) 游戏自己写进 localStorage 的数据（只有部分游戏会写）
   * 两条都尽量收：能留内存快照的一定留，能落盘的也落盘。 */
  var SLOT_META = 'yk.slots';     /* 槽的落盘副本：本地进度 + 局面快照，重启后靠它接着玩 */
  var RESUME = 'yk.resume';       /* 上次玩到哪儿（冷启动后的「继续」条） */
  function lsDump(win) {
    var out = {};
    try {
      var L = win.localStorage;
      for (var i = 0; i < L.length; i++) {
        var k = L.key(i);
        if (k && k.indexOf('yk.') !== 0) out[k] = L.getItem(k);
      }
    } catch (e) {}
    return out;
  }
  function lsApply(win, obj) {
    try {
      var L = win.localStorage, del = [];
      for (var i = 0; i < L.length; i++) {
        var k = L.key(i);
        if (k && k.indexOf('yk.') !== 0) del.push(k);
      }
      for (var j = 0; j < del.length; j++) L.removeItem(del[j]);
      for (var k2 in obj) { if (Object.prototype.hasOwnProperty.call(obj, k2)) L.setItem(k2, obj[k2]); }
      return true;
    } catch (e) { return false; }
  }

  /* 上次玩到哪儿：冷启动后靠这条把「继续」条点亮 */
  function resumeOf(rec) {
    if (!rec || !rec.id) return null;
    return { id: rec.id, at: rec.at, ls: rec.ls || null, snap: rec.snap || null };
  }
  function parkSnapOnly() {
    if (!S.frame || !S.cur) return;
    try {
      var w = S.frame.contentWindow;
      store(RESUME, { id: S.cur.id, at: Date.now(), ls: lsDump(w), snap: Snap.capture(w, S.cur.snap) });
    } catch (e) {}
  }
  /* 重建时写回局面：游戏启动后还会再写一次自己的初始值，所以写两遍 */
  function applySnapSoon(frame, game, snap) {
    var n = Snap.count(snap);
    if (!n) return;
    var pass = function () {
      var got = 0;
      try { if (S.frame === frame) got = Snap.apply(frame.contentWindow, snap); } catch (e) {}
      return got;
    };
    var first = 0;
    setTimeout(function () { first = pass(); }, 420);
    setTimeout(function () {
      var again = pass();
      try { if (S.frame === frame && frame.contentWindow.__Y) frame.contentWindow.__Y.fit(); } catch (e) {}
      var best = Math.max(first, again);
      if (best) toast('已把上次的局面写回《' + (game.zh || game.title) + '》：' + best + '/' + n + ' 项', 3400);
    }, 1500);
  }
  function bootResume() {
    if (S.held) return;
    var r = store(RESUME);
    if (!r || !r.id || !r.at) return;
    if (Date.now() - (r.at || 0) > 7 * 86400000) { store(RESUME, null); return; }
    var g = S.games.filter(function (x) { return x.id === r.id; })[0];
    if (!g) return;
    S.held = {
      key: 'auto', id: r.id, game: g, frame: null, at: r.at,
      ls: r.ls || null, snap: r.snap || null, cold: true
    };
  }

  function bridge(fn) {
    try {
      if (window.App && window.App[fn]) return window.App[fn].apply(window.App, Array.prototype.slice.call(arguments, 1));
    } catch (e) {}
    return null;
  }

  /* ---------------- 游戏库 ---------------- */
  /* 分类是固定的一套（顺序也是展示顺序）：比每款游戏自带的一堆标签好扫，
     顶栏胶囊和卡片墙共用同一份，切换时分组标题也会跟着变。 */
  var CATS = ['动作', '平台', '射击', '解谜', '策略', '棋牌', '休闲', '其它'];

  function catOf(g) {
    var c = g.cat;
    if (c && CATS.indexOf(c) >= 0) return c;
    var tags = g.tags || [];
    for (var i = 0; i < tags.length; i++) if (CATS.indexOf(tags[i]) >= 0) return tags[i];
    return '其它';
  }

  function renderChips() {
    var el = $('#chips');
    var counts = {};
    S.games.forEach(function (g) { var c = catOf(g); counts[c] = (counts[c] || 0) + 1; });
    var chips = [{ id: 'all', label: '全部' }];
    CATS.forEach(function (c) { if (counts[c]) chips.push({ id: c, label: c }); });
    chips.push({ id: '★', label: '★ 收藏' });
    el.innerHTML = chips.map(function (c) {
      return '<button class="chip' + (S.filter === c.id ? ' on' : '') + '" data-tag="' + c.id + '">' +
        c.label + '</button>';
    }).join('');
    el.querySelectorAll('.chip').forEach(function (c) {
      c.addEventListener('click', function () {
        if (S.filter === c.dataset.tag) return;
        S.filter = c.dataset.tag;
        renderChips();
        renderGrid();
        $('#grid').scrollTop = 0;
      });
    });
  }

  /* 卡片：封面用 padding-bottom 撑比例（老 WebView 也认），
   * 中文名 + 一句话都画在卡片里，避免出现“只有一句灰字”的空卡。 */
  function hexA(hex, alpha) {
    var h = String(hex || '#6ee7d7').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + alpha + ')';
  }

  function cardArt(g) {
    var a = (g.accent && g.accent[0]) || '#6ee7d7';
    var b = (g.accent && g.accent[1]) || '#1b3a44';
    var glyph = g.glyph || '◆';
    /* 封面走「近黑底 + 一点点主色光」，文字在卡片下方 */
    var style = 'background:' +
      'radial-gradient(120% 90% at 22% 0%,' + hexA(a, 0.22) + ' 0%,transparent 64%),' +
      'radial-gradient(90% 70% at 100% 100%,' + hexA(b, 0.30) + ' 0%,transparent 60%),' +
      'linear-gradient(180deg,#1c1d20 0%,#141518 100%)';
    return '<div class="art" style="' + style + '">' +
      '<div class="grain"></div>' +
      '<div class="scrim"></div>' +
      '<div class="glyph">' + glyph + '</div>' +
      '</div>';
  }

  function cardHtml(g) {
    return '<div class="card" data-id="' + g.id + '">' +
      cardArt(g) +
      '<div class="badges">' +
      (g.gm ? '<span class="badge gm">GM</span>' : '') +
      (g.orient === 'portrait' ? '<span class="badge">竖</span>' : '') +
      '</div>' +
      '<button class="fav-btn' + (S.fav[g.id] ? ' on' : '') + '" data-fav="' + g.id + '">' +
      (S.fav[g.id] ? '★' : '☆') + '</button>' +
      '<div class="meta">' +
      '<b>' + (g.zh || g.title) + '</b>' +
      '<span>' + (g.tagline || g.title || '') + '</span>' +
      '</div>' +
      '</div>';
  }

  function bindCards(grid) {
    grid.querySelectorAll('.card').forEach(function (c) {
      c.addEventListener('click', function (e) {
        if (e.target.closest('[data-fav]')) return;
        var g = S.games.filter(function (x) { return x.id === c.dataset.id; })[0];
        if (g) openGame(g);
      });
    });
    grid.querySelectorAll('[data-fav]').forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        var id = b.dataset.fav;
        if (S.fav[id]) delete S.fav[id]; else S.fav[id] = 1;
        store(LS.fav, S.fav);
        renderGrid();
      });
    });
  }

  /* 分组渲染：全部/收藏时按类型分段（段标题吸顶），选了某个类型就只出一段。
     每段内收藏在前，其余保持 games.json 的顺序（顺序是人工排过的，别打乱）。 */
  function renderGrid() {
    var grid = $('#grid');
    var list = S.games.filter(function (g) {
      if (S.filter === 'all') return true;
      if (S.filter === '★') return !!S.fav[g.id];
      return catOf(g) === S.filter;
    });
    var byFav = function (a, b) { return (S.fav[b.id] ? 1 : 0) - (S.fav[a.id] ? 1 : 0); };
    var groups = [];
    if (S.filter === 'all') {
      CATS.forEach(function (c) {
        var sub = list.filter(function (g) { return catOf(g) === c; });
        if (sub.length) groups.push([c, sub.sort(byFav)]);
      });
    } else if (S.filter === '★') {
      if (list.length) groups.push(['我的收藏', list]);
    } else {
      groups.push([S.filter, list.sort(byFav)]);
    }

    if (!groups.length) {
      grid.innerHTML = '<div class="sec"><p class="lib-empty"><b>' +
        (S.filter === '★' ? '还没有收藏' : '这个分类下还没有游戏') + '</b>' +
        (S.filter === '★' ? '点卡片左上角的 ☆ 收藏，常用的会排到最前面' : '换个分类看看') + '</p></div>';
      return;
    }
    grid.innerHTML = groups.map(function (grp) {
      return '<div class="sec-h"><h2>' + grp[0] + '</h2><span>' + grp[1].length + ' 款</span></div>' +
        '<div class="sec">' + grp[1].map(cardHtml).join('') + '</div>';
    }).join('');
    bindCards(grid);
  }

  /* 每款游戏实际用的像素比：默认按屏幕（上限 2×），
   * 只有在真机上实测「撑不住」的那些游戏才会自动降到 1×，写进 yk.autoq。 */
  function gameDpr(game) {
    var base = S.set.hires ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    if (!game) return base;
    var aq = S.autoq[game.id];
    if (aq && aq.dpr) return Math.min(base, aq.dpr);
    return base;
  }

  /* 退出 / 暂停一局时顺手记一下这局的性能表现：
   * 帧预算已经降到 30 帧还压不住，才把这款游戏的像素比降一档（下次进游戏生效）。
   * 反过来，一直稳在满帧的，就把降档记录清掉，画质自己涨回来。 */
  function notePerf(game, win) {
    if (!game || !win) return;
    /* 进游戏瞬间的加载抖动不算数，至少玩够 12 秒再下结论 */
    if (!S.curAt || Date.now() - S.curAt < 12000) return;
    try {
      var p = win.__Y && win.__Y.perf && win.__Y.perf();
      if (!p || !S.set.hires) return;
      var aq = S.autoq[game.id] || {};
      var changed = false;
      if (p.level >= 2 && (!aq.dpr || aq.dpr > 1)) { aq.dpr = 1; changed = true; }
      else if (p.level === 0 && p.cost < 7 && aq.dpr) { aq.dpr = 0; changed = true; }
      if (!changed) return;
      if (aq.dpr) S.autoq[game.id] = aq; else delete S.autoq[game.id];
      store('yk.autoq', S.autoq);
      if (aq.dpr) hint('这款游戏实测偏重，已自动把渲染降到 1× 保帧数（⚙ 里可以改回来）', 4200);
    } catch (e) {}
  }

  /* ---------------- 打开游戏 ---------------- */
  function loadPrelude(cb) {
    if (S.prelude) { cb(S.prelude); return; }
    fetch('host/prelude.js').then(function (r) { return r.text(); }).then(function (txt) {
      S.prelude = txt;
      cb(txt);
    }).catch(function () { cb(''); });
  }

  function buildDoc(game, prelude) {
    return fetch('games/' + game.id + '/' + (game.entry || 'index.html'))
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.text();
      })
      .then(function (orig) {
        var base = new URL('games/' + game.id + '/', location.href).href;
        var cfg = {
          id: game.id,
          desktop: !(game.pad && game.pad.keepTouch),
          touch: !!(game.pad && game.pad.keepTouch),
          dpr: gameDpr(game),
          fps: S.set.eco ? 30 : 60,   /* 默认 60 帧封顶：120Hz 屏不会白跑两倍 */
          muted: !!S.set.mute,
          fit: game.fit || ''        /* 'page'：固定宽度桌面布局整页缩放（spartan） */
        };
        var head = '<base href="' + base + '">' +
          '<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">' +
          '<style>html{margin:0;width:100%;height:100%;background:#000}' +
          'body{margin:0;width:100%;height:100%;background:transparent;overflow:hidden;-webkit-tap-highlight-color:transparent}' +
          'canvas{touch-action:none}img,video,svg{max-width:100vw;max-height:100vh}' +
          '</style>' +
          '<script>window.__Y_CFG=' + JSON.stringify(cfg) + ';<\/script>' +
          '<script>' + prelude + '<\/script>';
        var html = orig;
        (game.patch || []).forEach(function (p) {
          try {
            if (p.all) html = html.split(p.from).join(p.to);
            else html = html.replace(p.from, p.to);
          } catch (e) {}
        });
        if (game.boot) {
          var b = '<script>try{' + game.boot + '}catch(e){}<\/script>';
          if (/<\/body>/i.test(html)) html = html.replace(/<\/body>/i, function () { return b + '</body>'; });
          else html = html + b;
        }
        if (/<head[^>]*>/i.test(html)) html = html.replace(/<head[^>]*>/i, function (m) { return m + head; });
        else if (/<html[^>]*>/i.test(html)) html = html.replace(/<html[^>]*>/i, function (m) { return m + '<head>' + head + '</head>'; });
        else html = '<!doctype html><html><head>' + head + '</head><body>' + html + '</body></html>';
        return html;
      });
  }

  /* 降分辨率渲染：把 iframe 的布局尺寸缩小再拉伸回来，
   * canvas 实际填充的像素按比例减少 —— 重游戏最省算力的一招。
   * 只对没有指针层/指针盘的按键类游戏启用（触屏坐标由浏览器换算，安全）。 */
  function framePerf(game) {
    var p = game.perf || 1;
    if (S.set.flow && !hasPointerPad(game)) p *= 0.8;
    return Math.max(0.5, Math.min(1, p));
  }

  function hasPointerPad(game) {
    var list = (game.pad && game.pad.controls) || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].t === 'layer' || list[i].t === 'cursor') return true;
    }
    return false;
  }

  function applyFrameScale(frame, game) {
    var p = framePerf(game);
    if (p >= 0.999) {
      frame.style.width = '';
      frame.style.height = '';
      frame.style.transform = '';
      frame.style.transformOrigin = '';
      return;
    }
    frame.style.width = (p * 100).toFixed(2) + '%';
    frame.style.height = (p * 100).toFixed(2) + '%';
    frame.style.transformOrigin = '0 0';
    frame.style.transform = 'scale(' + (1 / p).toFixed(4) + ')';
  }

  function openGame(game) {
    // 防连点：4 秒内不重复进入；超过就当上一次卡死了，允许重新开
    if (S.loading && Date.now() - (S.loadingAt || 0) < 4000 && S.cur && S.cur.id === game.id) return;
    if (!S.frame && S.held && S.held.id === game.id) { recRestore(S.held); return; }
    /* 手动槽不自动吞：那是「存档点」，要在存档面板里主动读取才生效 */
    if (S.held && S.held.id !== game.id) { recRelease(S.held); S.held = null; saveSlotMeta(); }
    /* 槽里只剩本地进度的那种读档：先把数据写回存储，再正常开一局 */
    if (S.pendingLs) { lsApply(window, S.pendingLs); S.pendingLs = null; }
    /* 局面快照只对这一局有效：取出来就地清掉，免得漏给下一款游戏 */
    var snapIn = S.pendingSnap || null;
    S.pendingSnap = null;
    S.loading = true;
    S.loadingAt = Date.now();
    S.cur = game;
    S.curAt = Date.now();
    S.lastId = game.id;
    S.errors = [];
    store(LS.last, game.id);
    $('#loading').hidden = false;
    $('#loadRetry').hidden = true;
    $('#loadTxt').textContent = '正在载入 ' + (game.zh || game.title) + ' …';
    clearTimeout(S.loadTimer);
    S.loadTimer = setTimeout(function () {
      if (!S.loading) return;
      $('#loadRetry').hidden = false;
      $('#loadTxt').textContent = '载入有点久：' + (game.zh || game.title);
    }, 6000);
    $('#player').hidden = false;
    $('#lib').style.display = 'none';
    $('#menuTitle').textContent = game.zh || game.title;
    bridge('setOrientation', game.orient || 'any');
    if (S.showHud) S.showHud();

    var DIRECT = /[?&]direct=1/.test(location.search);
    if (DIRECT) { openDirect(game); return; }

    loadPrelude(function (prelude) {
      buildDoc(game, prelude).then(function (html) {
        teardownFrame();
        var frame = document.createElement('iframe');
        frame.id = 'gameFrame';
        frame.setAttribute('allow', 'autoplay; fullscreen');
        frame.setAttribute('scrolling', 'no');
        frame.srcdoc = html;
        $('#stage').appendChild(frame);
        S.frame = frame;
        applyFrameScale(frame, game);
        try { frame.contentWindow.__Y && frame.contentWindow.__Y.setPaused(false); } catch (e) {}
        var done = false;
        var finish = function () {
          if (done) return;
          done = true;
          clearTimeout(S.loadTimer);
          $('#loadRetry').hidden = true;
          $('#loading').hidden = true;
          S.loading = false;
          setupPad(game);
          if (snapIn) applySnapSoon(frame, game, snapIn);
          var errs = S.errors.filter(Boolean);
          if (errs.length) {
            toast('画面报错：' + errs[0].slice(0, 46), 4200);
          }
          // 万一 srcdoc 没跑起来，退回兼容模式，别让用户卡在黑屏
          setTimeout(function () {
            var alive = false;
            try {
              var cw = frame.contentWindow;
              alive = !!(cw && (cw.__Y_READY || (cw.document && (cw.document.querySelector('canvas') || (cw.document.body && cw.document.body.children.length > 0)))));
            } catch (e) { alive = false; }
            if (!alive && S.frame === frame) {
              S.errors.push('预置模式未初始化，已切换兼容模式');
              openDirect(game, false);
            }
          }, 3200);

          var need = game.orient;
          var land = window.innerWidth > window.innerHeight;
          var msg = [];
          if (need === 'landscape' && !land) msg.push('建议横屏游玩');
          if (need === 'portrait' && land) msg.push('建议竖屏游玩');
          if (game.note) msg.push(game.note);
          if (msg.length) hint(msg.join('\n'), 5600);
        };
        frame.onload = function () {
          setTimeout(finish, 120);
          try {
            frame.contentWindow.__Y_ON_GAME_ERROR = null;
          } catch (e) {}
        };
        setTimeout(finish, 5000);
      }).catch(function (e) {
        S.loading = false;
        $('#loading').hidden = true;
        toast('载入失败：' + e.message);
        closeGame(true);   /* 载入都失败了，没有进度可留 */
      });
    });
  }

  /* 兼容模式：直接把游戏页当 iframe src 打开（不注入预置脚本） */
  function openDirect(game, quiet) {
    teardownFrame();
    if (S.showHud) S.showHud();
    var f = document.createElement('iframe');
    f.id = 'gameFrame';
    f.setAttribute('allow', 'autoplay; fullscreen');
    f.setAttribute('scrolling', 'no');
    f.src = 'games/' + game.id + '/' + (game.entry || 'index.html');
    $('#stage').appendChild(f);
    S.frame = f;
    var fin = function () {
      clearTimeout(S.loadTimer);
      $('#loadRetry').hidden = true;
      $('#loading').hidden = true;
      S.loading = false;
      setupPad(game);
      if (!quiet) toast('已切换到兼容模式运行');
    };
    f.onload = function () { setTimeout(fin, 120); };
    setTimeout(fin, 4000);
  }

  function setupPad(game) {
    Pad.acc = (game.accent && game.accent[0]) || '#6ee7d7';
    Pad.settings.opacity = S.set.opacity;
    Pad.settings.scale = S.set.scale;
    Pad.settings.visible = S.set.visible;
    Pad.build($('#pad'), game.pad || { controls: [] }, function () {
      return S.frame ? S.frame.contentWindow : null;
    }, {
      layout: S.layout[game.id],
      onLayout: function (l) {
        S.layout[game.id] = l;
        store('yk.layout', S.layout);
      }
    });
    Pad.applySettings();
    if (!(game.pad && game.pad.controls && game.pad.controls.length)) {
      $('#pad').style.display = 'none';
    } else {
      $('#pad').style.display = '';
    }
  }

  function teardownFrame() {
    Pad.setEditing(false);
    var eb = $('#editBar');
    if (eb) eb.hidden = true;
    Pad.destroy();
    if (S.frame) {
      try { YK.releaseAll(S.frame.contentWindow); } catch (e) {}
      try { S.frame.parentNode.removeChild(S.frame); } catch (e) {}
      S.frame = null;
    }
    if (S.cur && GM.G) { try { GM.allOff(S.cur.id); } catch (e) {} }
  }

  /* ---------- 存档槽（自动 + 3 格手动） ----------
   * 关键点：存的是「运行中的那一局」本身 —— 那个 iframe 原地留着，只是隐藏 + 暂停。
   *
   * 注意：iframe 绝对不能在 DOM 里搬家。早期版本把它 appendChild 进一个隐藏容器，
   * 浏览器只要把 iframe 重新插入文档，就会把里面的文档重新加载一遍 ——
   * 游戏进度当场清零，于是「存档」看起来完全无效（还会顺带重开一局）。
   * 现在存档 = 同一个 iframe 上 display:none + __Y.setPaused(true)/setIdle(true) + 挂起音频；
   * 读档 = 把 display 打开、恢复暂停状态。内容从头到尾没挪窝，进度自然还在。
   * 游戏自己写了本地进度的，顺带把那份数据也抄一份。 */
  function slotStore() { return S.slots; }
  function saveSlotMeta() {
    var meta = { auto: null, 1: null, 2: null, 3: null };
    var put = function (k, r) {
      if (r) meta[k] = {
        id: r.id, zh: r.game.zh || r.game.title, at: r.at,
        ls: Object.keys(r.ls || {}).length, live: !!r.frame,
        data: r.ls || null,     /* 游戏自己写的本地进度，跨重启有效 */
        snap: Snap.count(r.snap),
        sdata: r.snap || null   /* 局面快照（全局叶子值），跨重启写回去 */
      };
    };
    put('auto', S.held);
    [1, 2, 3].forEach(function (n) { put(String(n), S.slots[n]); });
    store(SLOT_META, meta);
  }
  function recRelease(rec) {
    if (!rec) return;
    if (rec.frame) {
      try { if (rec.frame.contentWindow.__Y) rec.frame.contentWindow.__Y.setPaused(true); } catch (e) {}
      try { rec.frame.parentNode.removeChild(rec.frame); } catch (e) {}
      rec.frame = null;
    }
  }
  function parkCurrent(key) {
    if (!S.frame || !S.cur) return null;
    var f = S.frame, g = S.cur;
    notePerf(g, f.contentWindow);
    var ls = lsDump(f.contentWindow);
    var snap = null;
    try { snap = Snap.capture(f.contentWindow, g.snap); } catch (e) {}
    if (GM.G) { try { GM.allOff(g.id); } catch (e) {} }
    try { YK.releaseAll(f.contentWindow); } catch (e) {}
    try { Pad.destroy(); } catch (e) {}
    Pad.setEditing(false);
    var eb = $('#editBar'); if (eb) eb.hidden = true;
    try {
      var y = f.contentWindow.__Y;
      if (y) { y.setPaused(true); y.setIdle(true); y.setMuted(true); }
    } catch (e) {}
    /* 原地隐藏：不动 DOM 位置，浏览器就不会重载 iframe 里的文档 */
    try {
      f.style.display = 'none';
      f.setAttribute('data-parked', String(key));
    } catch (e) { return null; }
    S.frame = null;
    var rec = { key: key, id: g.id, game: g, frame: f, at: Date.now(), ls: ls, snap: snap };
    if (key === 'auto') S.held = rec; else S.slots[key] = rec;
    saveSlotMeta();
    store(RESUME, resumeOf(rec));
    return rec;
  }
  function recRestore(rec) {
    if (!rec) return false;
    var g = rec.game || S.games.filter(function (x) { return x.id === rec.id; })[0];
    if (!g) { toast('这款游戏已经不在库里了'); return false; }
    S.cur = g;
    S.curAt = Date.now();
    S.lastId = g.id;
    store(LS.last, g.id);
    S.errors = [];
    S.loading = false;
    $('#loading').hidden = true;
    $('#loadRetry').hidden = true;
    $('#player').hidden = false;
    $('#lib').style.display = 'none';
    $('#menuTitle').textContent = g.zh || g.title;
    bridge('setOrientation', g.orient || 'any');
    if (S.showHud) S.showHud();
    /* 先把它从槽里摘掉：冷启动那条路会走 openGame，openGame 看到同一个 held 会再进来一次 */
    if (rec.key === 'auto') S.held = null; else S.slots[rec.key] = null;
    saveSlotMeta();
    if (rec.frame) {
      var fr = rec.frame;
      try {
        fr.style.display = '';
        fr.removeAttribute('data-parked');
      } catch (e) {}
      S.frame = fr;
      applyFrameScale(fr, g);
      try {
        var y = fr.contentWindow.__Y;
        if (y) { y.setIdle(false); y.setPaused(false); y.setMuted(!!S.set.mute); y.kick(); }
      } catch (e) {}
      setTimeout(function () {
        try { var y2 = fr.contentWindow.__Y; if (y2 && y2.fit) y2.fit(); } catch (e) {}
      }, 160);
      setupPad(g);
      rec.frame = null;
    } else {
      /* 只有落盘的本地进度（应用重启过）：先写回存储，再正常开一局 */
      S.pendingLs = rec.ls || null;
      S.pendingSnap = rec.snap || null;
      openGame(g);
    }
    syncResumeBar();
    renderSlots();
    return true;
  }
  function saveToSlot(n) {
    if (!S.cur || !S.frame) { toast('先进入一款游戏再存'); return; }
    var g = S.cur;
    var old = S.slots[n];
    if (old) recRelease(old);
    var rec = parkCurrent(n);
    if (!rec) { toast('存档失败：画面还没准备好'); return; }
    var cnt = Object.keys(rec.ls || {}).length;
    closeSheet();
    S.cur = null;
    S.loading = false;
    $('#player').hidden = true;
    $('#lib').style.display = '';
    bridge('setOrientation', 'portrait');
    renderGrid();
    syncResumeBar();
    renderSlots();
    toast('已存入槽 ' + n + '：' + (g.zh || g.title) +
      '（整局保留在内存，读取即可接着打' + (cnt ? '；另有 ' + cnt + ' 项本地进度' : '') + '）', 3600);
  }
  function loadFromSlot(n) {
    var rec = S.slots[n];
    if (!rec) {
      var meta = store(SLOT_META);
      var m = meta && meta[String(n)];
      if (m) { toast('槽 ' + n + ' 是关 App 前存的：正在重开《' + m.zh + '》并写回局面', 3600); }
      else { toast('槽 ' + n + ' 是空的'); return; }
      rec = { key: n, id: m.id, at: m.at, ls: m.data || null, snap: m.sdata || null };
    }
    if (S.cur && S.frame) parkCurrent('auto');   /* 当前这局先收进自动槽，别丢 */
    if (recRestore(rec)) { closeSheet(); toast('已读取槽 ' + n, 2200); }
  }
  function loadLsFromSlot(n) {
    var rec = S.slots[n];
    if (!rec) {
      var meta = store(SLOT_META);
      var m = meta && meta[String(n)];
      if (!m) { toast('槽 ' + n + ' 是空的'); return; }
      rec = { key: n, id: m.id, at: m.at, ls: m.data || null, snap: m.sdata || null };
    }
    var g = S.games.filter(function (x) { return x.id === rec.id; })[0];
    if (!g) { toast('这款游戏已经不在库里了'); return; }
    if (!rec.ls || !Object.keys(rec.ls).length) { toast('这一槽没有本地进度可回'); return; }
    if (S.cur && S.frame && S.cur.id !== g.id) parkCurrent('auto');
    S.pendingLs = rec.ls;
    closeSheet();
    if (S.cur && S.cur.id === g.id && S.frame) {
      reloadFrame();
      toast('已写入槽 ' + n + ' 的本地进度并重开', 2600);
    } else {
      openGame(g);
      toast('正在用槽 ' + n + ' 的本地进度重开《' + (g.zh || g.title) + '》', 2800);
    }
  }
  function clearSlot(n) {
    var rec = S.slots[n];
    if (!rec) { toast('槽 ' + n + ' 已经是空的'); return; }
    recRelease(rec);
    S.slots[n] = null;
    saveSlotMeta();
    renderSlots();
    toast('已清空槽 ' + n);
  }
  function whenText(ts) {
    var d = new Date(ts);
    var pad2 = function (v) { return (v < 10 ? '0' : '') + v; };
    var sameDay = new Date().toDateString() === d.toDateString();
    return (sameDay ? '' : (d.getMonth() + 1) + '-' + d.getDate() + ' ') + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function slotRowHtml(key, rec, metaRec) {
    var title = key === 'auto' ? '自动（退出游戏时留下）' : ('槽 ' + key);
    var body;
    if (rec) {
      var cnt = Object.keys(rec.ls || {}).length;
      var sn = Snap.count(rec.snap);
      body = '<b>' + (rec.game.zh || rec.game.title) + '</b>' +
        '<span>' + whenText(rec.at) + ' · ' + (rec.frame ? '整局保留（关 App 前有效）' : '关 App 前的存档') +
        (sn ? ' · 局面快照 ' + sn + ' 项' : '') + (cnt ? ' · 本地进度 ' + cnt + ' 项' : '') + '</span>';
    } else if (metaRec) {
      body = '<b>' + (metaRec.zh || metaRec.id) + '</b><span>' + whenText(metaRec.at) +
        ' · 关 App 前的存档：重建即可接着打' +
        (metaRec.snap ? '（局面快照 ' + metaRec.snap + ' 项' : (metaRec.ls ? '（本地进度 ' + metaRec.ls + ' 项' : '（没有可搬的进度')) +
        (metaRec.snap && metaRec.ls ? ' + 本地进度 ' + metaRec.ls + ' 项）' : '）') +
        '</span>';
    } else {
      body = '<b>空</b><span>点「存到这里」保存当前这一局</span>';
    }
    var btns = '';
    if (rec) {
      btns = (key === 'auto' ? '<button class="primary" data-slot-act="resume" data-slot="' + key + '">继续</button>' : '') +
        '<button' + (key !== 'auto' ? ' class="primary"' : '') + ' data-slot-act="load" data-slot="' + key + '">接着打</button>' +
        (Object.keys(rec.ls || {}).length ? '<button data-slot-act="loadls" data-slot="' + key + '">只回本地进度</button>' : '') +
        '<button data-slot-act="clear" data-slot="' + key + '">清空</button>';
    } else if (metaRec) {
      btns = '<button class="primary" data-slot-act="load" data-slot="' + key + '">重建</button>';
    }
    var canSave = (key !== 'auto') && S.cur && S.frame;
    if (canSave) btns += '<button class="primary" data-slot-act="save" data-slot="' + key + '">存到这里</button>';
    return '<div class="slot' + (rec ? ' on' : '') + '">' +
      '<div class="slot-h"><i>' + title + '</i></div>' +
      '<div class="slot-b">' + body + '</div>' +
      '<div class="slot-a">' + btns + '</div></div>';
  }
  function renderSlots() {
    var box = $('#slotBody');
    if (!box) return;
    var meta = store(SLOT_META) || {};
    var html = slotRowHtml('auto', S.held, meta.auto);
    [1, 2, 3].forEach(function (n) { html += slotRowHtml(String(n), S.slots[n], meta[String(n)]); });
    html += '<p class="slot-tip">「接着打」= 这一局的画面还在后台暂停着，点开就是原样继续（这一槽会被腾空，之后可以再存）。' +
      '「只回本地进度」= 用游戏自己写的分数/关卡重开一次，槽位保留、可以反复回。' +
      '关掉 App 再打开：内存里的画面会没，但存的「局面快照」（关卡/血量/金钱/分数/计时）会写回去，' +
      '库顶的「继续玩」就是它。</p>';
    box.innerHTML = html;
  }
  function syncResumeBar() {
    var bar = $('#resumeBar');
    if (!bar) return;
    if (!S.held) { bar.hidden = true; return; }
    var mins = Math.round((Date.now() - S.held.at) / 60000);
    var name = $('#resumeName');
    var when = $('#resumeWhen');
    if (name) name.textContent = S.held.game.zh || S.held.game.title;
    if (when) when.textContent = S.held.cold ? (whenText(S.held.at) + ' 关 App 前停在')
      : (mins < 1 ? '刚刚暂停' : (mins + ' 分钟前暂停'));
    bar.hidden = false;
  }

  function closeGame(discard) {
    if (discard) store(RESUME, null);
    var kept = !discard && parkCurrent('auto');
    if (!kept) teardownFrame();
    S.cur = null;
    S.loading = false;
    $('#player').hidden = true;
    $('#lib').style.display = '';
    bridge('setOrientation', 'portrait');
    renderGrid();
    syncResumeBar();
    renderSlots();
  }

  function restartGame() {
    if (!S.cur) return;
    if (S.held) { recRelease(S.held); S.held = null; saveSlotMeta(); }
    var g = S.cur;
    if (GM.G) { try { GM.allOff(g.id); } catch (e) {} }
    S.loading = false;
    openGame(g);
    toast('已重新开始');
  }

  /* 画面白屏/卡死时：整体重建当前游戏 */
  function reloadFrame() {
    if (!S.cur) return;
    if (S.held) { recRelease(S.held); S.held = null; saveSlotMeta(); }
    clearTimeout(S.loadTimer);
    S.loading = false;
    S.loadingAt = 0;
    openGame(S.cur);
    toast('正在重新载入');
  }

  /* ---------------- 暂停 ---------------- */
  /* 打开任何面板（菜单 / 修改器 / 诊断）都把游戏冻住：
   * 1) __Y.setPaused 让 rAF 的时间不再前进 —— 所有游戏通吃；
   * 2) 顺手把 iframe 失焦，很多 js13k 游戏是 blur 即暂停（greeble 会自己显示 PAUSED）。
   * 关面板时再恢复。 */
  function pauseCur(v) {
    var w = S.frame && S.frame.contentWindow;
    var stage = $('#stage');
    if (stage) stage.classList.toggle('paused', !!v);
    if (!w) return;
    try { if (w.__Y && w.__Y.setPaused) w.__Y.setPaused(!!v); } catch (e) {}
    /* 只冻结时间，不派发 blur / 不抢焦点：
     * 斯巴达这类游戏 blur 会自己进暂停画面，而它的暂停画面只认 P 键，
     * 我们关面板时没法通用地把它弄回来（上一版就是这么卡在 [P] to Resume 的）。 */
  }

  /* ---------------- 面板 ---------------- */
  function qualityText() {
    var now = S.cur ? gameDpr(S.cur) : (S.set.hires ? Math.min(window.devicePixelRatio || 1, 2) : 1);
    var p = S.cur ? framePerf(S.cur) : 1;
    return '渲染 ' + now.toFixed(2) + '× · 分辨率 ' + Math.round(p * 100) + '%';
  }
  function syncSetLabels() {
    var hi = S.set.hires
      ? '开（渲染 ' + Math.min(window.devicePixelRatio || 1, 2).toFixed(2) + '×，更清晰更吃性能）'
      : '关（渲染 1.00×，最省性能）';
    ['#hiresState', '#hiresState2'].forEach(function (sel) { var el = $(sel); if (el) el.textContent = hi; });
    ['#flowState', '#flowState2'].forEach(function (sel) {
      var el = $(sel);
      if (el) el.textContent = S.set.flow ? '开（分辨率再降 20%）' : '关';
    });
    ['#ecoState', '#ecoState2'].forEach(function (sel) {
      var el = $(sel); if (el) el.textContent = S.set.eco ? '开（锁 30 帧，最省电）' : '关（不锁帧）';
    });
    ['#muteState', '#muteState2'].forEach(function (sel) {
      var el = $(sel); if (el) el.textContent = S.set.mute ? '开（音频已挂起）' : '关';
    });
    var q = $('#qualityNow');
    if (q) q.textContent = qualityText() + (S.set.eco ? ' · 30fps' : '');
    var kd = $('#kvDpr');
    if (kd) kd.textContent = (S.cur ? gameDpr(S.cur) : (S.set.hires ? Math.min(window.devicePixelRatio || 1, 2) : 1)).toFixed(2) + '×';
    var kf = $('#kvFps');
    if (kf) kf.textContent = S.set.eco ? '30 帧' : '60 帧';
  }

  function openSheet(id) {
    closeSheet(true);
    var s = document.getElementById(id);
    if (!s) return;
    s.hidden = false;
    $('#scrim').hidden = false;
    S.sheet = id;
    if (S.cur) pauseCur(true);
    requestAnimationFrame(function () { s.classList.add('on'); });
    if (id === 'sheetMenu' || id === 'sheetSet') {
      $('#padState').textContent = S.set.visible ? '显示中' : '已隐藏';
      if (id === 'sheetMenu' && S.cur) {
        $('#menuTitle').textContent = (S.cur.zh || S.cur.title) + ' · 已暂停';
      }
      syncSetLabels();
      var po = $('#padOpacity'), ps = $('#padScale');
      po.value = S.set.opacity; $('#padOpacityV').textContent = Math.round(S.set.opacity * 100) + '%';
      ps.value = S.set.scale; $('#padScaleV').textContent = Math.round(S.set.scale * 100) + '%';
    }
  }
  function closeSheet(keepScrim) {
    var s = S.sheet ? document.getElementById(S.sheet) : null;
    if (s) {
      s.classList.remove('on');
      setTimeout(function () { if (!s.classList.contains('on')) s.hidden = true; }, 260);
    }
    S.sheet = null;
    if (!keepScrim) $('#scrim').hidden = true;
    if (!S.sheet && S.cur && !keepScrim) pauseCur(false);
  }

  function openGM() {
    if (!S.cur || !S.frame) return;
    var game = S.cur;
    GM.load(game.id, function () {
      openSheet('sheetGM');
      var G = GM.makeG(S.frame, game, function (m) { toast(m, 2600); });
      S.gmG = G;
      GM.render(game.id, game, $('#gmBody'), G, function () { closeSheet(); });
    });
  }

  function showDiag() {
    var lines = [];
    lines.push('应用：13K 街机厅');
    lines.push('游戏：' + (S.cur ? S.cur.id : '-'));
    lines.push('屏幕：' + window.innerWidth + '×' + window.innerHeight + ' dpr=' + (window.devicePixelRatio || 1));
    lines.push('画质：' + qualityText());
    if (S.cur) lines.push('本作像素比：' + gameDpr(S.cur).toFixed(2) + '×' + (S.autoq[S.cur.id] ? '（实测降档）' : ''));
    lines.push('暂停：' + (S.sheet ? '是（面板打开中）' : '否'));
    lines.push('桥接：' + (window.App ? 'Android' : 'Browser'));
    try {
      var w = S.frame && S.frame.contentWindow;
      if (w && w.__Y) lines.push('画面：' + JSON.stringify(w.__Y.info()));
      if (w && w.__Y && w.__Y.perf) lines.push('帧预算：' + JSON.stringify(w.__Y.perf()));
      lines.push('画面就绪：' + (w && w.__Y_READY ? '是' : '否'));
    } catch (e) { lines.push('读取画面失败：' + e.message); }
    lines.push('报错数：' + S.errors.length);
    S.errors.slice(0, 6).forEach(function (e, i) { lines.push('  ' + (i + 1) + ') ' + e); });
    $('#diagBody').textContent = lines.join('\n');
    openSheet('sheetDiag');
  }

  /* ---------------- 事件绑定 ---------------- */
  function bind() {
    /* ✕ = 直接回游戏库（这一局留着，库顶会出现「继续玩」）；≡ = 菜单 */
    $('#btnBack').addEventListener('click', function () {
      if (!S.cur) { openSheet('sheetMenu'); return; }
      closeGame();
      toast('已回到游戏库，这一局给你留着', 2200);
    });
    $('#btnMenu').addEventListener('click', function () { openSheet('sheetMenu'); });
    $('#btnInfo').addEventListener('click', function () { openSheet('sheetInfo'); });
    var br = $('#btnRand');
    if (br) br.addEventListener('click', function () {
      if (!S.games.length) return;
      var pool = S.games.filter(function (g) { return g.id !== (S.lastId || ''); });
      if (!pool.length) pool = S.games;
      var g = pool[Math.floor(Math.random() * pool.length)];
      openGame(g);
    });
    var bs = $('#btnSet');
    if (bs) bs.addEventListener('click', function () { openSheet('sheetSet'); });
    $('#scrim').addEventListener('click', function () { closeSheet(); });
    var rg = $('#resumeGo');
    if (rg) rg.addEventListener('click', function () {
      if (S.held) recRestore(S.held); else toast('那一局已经不在了');
    });
    var rd = $('#resumeDrop');
    if (rd) rd.addEventListener('click', function () {
      if (S.held) { recRelease(S.held); S.held = null; saveSlotMeta(); renderSlots(); }
      store(RESUME, null);   /* 用户说结束了，就别在下次开 App 时又冒出来 */
      syncResumeBar(); toast('已结束那一局');
    });
    $('#loadRetry').addEventListener('click', function () { reloadFrame(); });
    $$('[data-close]').forEach(function (b) { b.addEventListener('click', function () { closeSheet(); }); });

    /* 存档槽面板：委托处理「存到这里 / 读取 / 清空 / 继续」 */
    var sb = $('#slotBody');
    if (sb) sb.addEventListener('click', function (e) {
      var b = e.target.closest('[data-slot-act]');
      if (!b) return;
      var act = b.getAttribute('data-slot-act');
      var key = b.getAttribute('data-slot');
      if (act === 'save') { saveToSlot(+key); return; }
      if (act === 'load') { loadFromSlot(+key); return; }
      if (act === 'clear') { clearSlot(+key); return; }
      if (act === 'loadls') { loadLsFromSlot(+key); return; }
      if (act === 'resume') {
        if (S.held) { recRestore(S.held); closeSheet(); toast('已恢复那一局'); }
        return;
      }
    });

    function handleAct(act) {
      if (act === 'resume') { closeSheet(); return; }
      if (act === 'restart') { closeSheet(); restartGame(); return; }
      if (act === 'gm') {
        if (!S.cur) { toast('先进入一款游戏'); return; }
        openGM();
        return;
      }
      if (act === 'pads') {
        S.set.visible = !S.set.visible;
        store(LS.set, S.set);
        if (S.cur) setupPad(S.cur);
        $('#padState').textContent = S.set.visible ? '显示中' : '已隐藏';
        syncSetLabels();
        return;
      }
      if (act === 'layout') {
        if (!S.cur) { toast('先进入一款游戏再调整按键'); return; }
        closeSheet();
        setupPad(S.cur);
        Pad.setEditing(true);
        $('#editBar').hidden = false;
        if (S.showHud) S.showHud();
        hint('把按键拖到顺手的位置，完成后点「完成」', 4000);
        return;
      }
      if (act === 'hires') {
        S.set.hires = !S.set.hires;
        store(LS.set, S.set);
        syncSetLabels();
        if (S.cur) {
          closeSheet();
          toast(S.set.hires ? '高清渲染：开，正在重新载入' : '高清渲染：关，正在重新载入', 2600);
          reloadFrame();
        } else {
          toast(S.set.hires ? '高清渲染：开（下次进游戏生效）' : '高清渲染：关（下次进游戏生效）', 2600);
        }
        return;
      }
      if (act === 'flow') {
        S.set.flow = !S.set.flow;
        store(LS.set, S.set);
        syncSetLabels();
        if (!S.cur) {
          toast(S.set.flow ? '流畅模式：开（下次进游戏生效）' : '流畅模式：关');
        } else if (hasPointerPad(S.cur) && S.set.flow) {
          toast('这款游戏的触屏瞄准层会错位，流畅模式对它不生效', 3000);
        } else {
          applyFrameScale(S.frame, S.cur);
          toast(S.set.flow ? '流畅模式：开（分辨率再降 20%）' : '流畅模式：关');
        }
        return;
      }
      if (act === 'eco') {
        S.set.eco = !S.set.eco;
        store(LS.set, S.set);
        syncSetLabels();
        if (S.cur && S.frame) {
          closeSheet();
          toast(S.set.eco ? '省电模式：开（锁 30 帧），正在重新载入' : '省电模式：关，正在重新载入', 2600);
          reloadFrame();
        } else {
          toast(S.set.eco ? '省电模式：开（锁 30 帧）' : '省电模式：关', 2400);
        }
        return;
      }
      if (act === 'mute') {
        S.set.mute = !S.set.mute;
        store(LS.set, S.set);
        syncSetLabels();
        var mw = S.frame && S.frame.contentWindow;
        try { if (mw && mw.__Y) mw.__Y.setMuted(S.set.mute); } catch (e) {}
        toast(S.set.mute ? '音频已挂起（省电；下次进游戏自动静音）' : '音频已恢复', 2600);
        return;
      }
      if (act === 'slots') { renderSlots(); closeSheet(true); openSheet('sheetSlot'); return; }
      if (act === 'reload') {
        closeSheet();
        if (S.cur) reloadFrame(); else toast('先进入一款游戏');
        return;
      }
      if (act === 'diag') {
        if (!S.cur) { toast('先进入一款游戏'); return; }
        showDiag();
        return;
      }
      if (act === 'quit') {
        closeSheet();
        if (S.cur) closeGame(); else toast('已经在游戏库了');
        return;
      }
      if (act === 'quit2') {
        closeSheet();
        if (S.cur) closeGame(true); else toast('已经在游戏库了');
        return;
      }
    }
    $$('#sheetMenu .m-item, #sheetSet .m-item').forEach(function (b) {
      b.addEventListener('click', function () { handleAct(b.dataset.act); });
    });
    $('#editDone').addEventListener('click', function () {
      Pad.setEditing(false);
      $('#editBar').hidden = true;
      toast('按键位置已保存');
    });
    $('#editReset').addEventListener('click', function () {
      Pad.resetLayout();
      toast('已复位');
    });

    $('#padOpacity').addEventListener('input', function (e) {
      S.set.opacity = parseFloat(e.target.value);
      $('#padOpacityV').textContent = Math.round(S.set.opacity * 100) + '%';
      Pad.setSettings({ opacity: S.set.opacity });
      store(LS.set, S.set);
    });
    $('#padScale').addEventListener('input', function (e) {
      S.set.scale = parseFloat(e.target.value);
      $('#padScaleV').textContent = Math.round(S.set.scale * 100) + '%';
      if (S.cur) setupPad(S.cur);
      Pad.setSettings({ scale: S.set.scale });
      store(LS.set, S.set);
    });

    // HUD 自动让位：4 秒后隐到 0，再 4 秒后完全收起；点屏幕顶部一条窄带叫回来
    var hudTimer = null;
    /* ✕ / ≡ 只会淡到 .22、永远保持可点：游戏画面在 iframe 里，iframe 里的点击
     * 不会冒泡到宿主，所以「彻底隐藏 + 点屏幕叫回来」这条路根本走不通。 */
    function showHud(keep) {
      var h = $('#hud');
      if (!h) return;
      h.classList.remove('dim');
      clearTimeout(hudTimer);
      if (!keep) hudTimer = setTimeout(function () { h.classList.add('dim'); }, 4000);
    }
    S.showHud = showHud;
    dimHudStart();
    function dimHudStart() { showHud(); }
    /* 宿主侧能收到的点击（HUD 自己、面板遮罩）也给一次复位 */
    $('#player').addEventListener('pointerdown', function (e) {
      var t = e.target;
      if (t && t.closest && t.closest('.hud')) { showHud(); }
    }, true);
    $('#hud').addEventListener('pointerdown', function () { showHud(); }, true);
    /* 真实手指落下时把 iframe 里被自动播放策略挂起的音频上下文拉起来：
     * 虚拟按键发的是合成事件，浏览器不算「用户激活」，只有这里的事件算。 */
    ['pointerdown', 'touchstart', 'keydown'].forEach(function (k) {
      document.addEventListener(k, function () {
        if (!S.frame) return;
        try {
          var w = S.frame.contentWindow;
          if (w && w.__Y && w.__Y.kick) w.__Y.kick();
        } catch (e) {}
      }, true);
    });
    document.addEventListener('visibilitychange', function () {
      var hidden = document.hidden;
      if (S.frame) { try { YK.releaseAll(S.frame.contentWindow); } catch (e) {} }
      if (!S.frame) return;
      /* 退到后台：暂停 + 挂起音频（安卓上 audio 线程是后台耗电大户）；
       * 回到前台再按用户自己的静音设置恢复。 */
      try {
        var w = S.frame.contentWindow;
        if (w && w.__Y) {
          if (hidden) { w.__Y.setPaused(true); w.__Y.setMuted(true); parkSnapOnly(); }
          else { w.__Y.setMuted(!!S.set.mute); if (!S.sheet) w.__Y.setPaused(false); }
        }
      } catch (e) {}
    });
    window.addEventListener('resize', function () {
      if (S.cur && Pad.root) setupPad(S.cur);
    });
  }

  /* 返回键：先在面板层处理，再退出游戏 */
  window.__onBack = function () {
    if (S.sheet) { closeSheet(); return true; }
    if (S.cur) { openSheet('sheetMenu'); return true; }
    return false;
  };

  /* 预置脚本会把游戏画面里的 pointerdown 转到这里（iframe 的点击不会冒泡到宿主），
   * 点屏幕上部就把 ✕ / ≡ 亮回来。 */
  window.__Y_ON_TOUCH = function (y) {
    if (!S.frame || !S.showHud) return;
    if (y == null || y < 120) S.showHud();
  };

  window.__Y_ON_GAME_ERROR = function (kind, msg) {
    S.errors.push(kind + ': ' + msg);
  };

  /* ---------------- 启动 ---------------- */
  function boot() {
    bind();
    fetch('games.json').then(function (r) { return r.json(); }).then(function (data) {
      S.games = data.games || [];
      $('#cnt').textContent = S.games.length;
      // 第一次打开时把诺曼放进收藏（用户点名的偏爱款）
      if (!store(LS.fav)) {
        S.fav = { norman: 1 };
        store(LS.fav, S.fav);
      }
      renderChips();
      renderGrid();
      bootResume();
      syncResumeBar();
      var last = store(LS.last);
      if (last) {
        var g = S.games.filter(function (x) { return x.id === last; })[0];
        if (g) $('#cnt').textContent = S.games.length;
      }
    }).catch(function (e) {
      $('#grid').innerHTML = '<div class="sec"><p class="lib-empty"><b>游戏清单没读出来</b>' +
        (e && e.message ? String(e.message) : '') + '</p></div>';
    });
  }

  boot();
})();
