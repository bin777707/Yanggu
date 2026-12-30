/* 13K 街机厅 — 游戏页预置脚本
 * 在游戏自身脚本之前注入，负责：
 *   1) 移动端伪装成桌面浏览器（让游戏走键鼠方案，避免和虚拟按键重复）
 *   2) 捕获运行错误，回传给宿主
 *   3) 时间流速 / 停顿（修改器用）
 *   4) 暴露 __Y 给宿主调用
 */
(function () {
  var cfg = window.__Y_CFG || {};
  var w = window;

  /* ---------- 1. 伪装桌面 ---------- */
  if (cfg.desktop) {
    var UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';
    try {
      Object.defineProperty(navigator, 'userAgent', { get: function () { return UA; }, configurable: true });
      Object.defineProperty(navigator, 'appVersion', { get: function () { return UA.replace('Mozilla/', ''); }, configurable: true });
      Object.defineProperty(navigator, 'platform', { get: function () { return 'Win32'; }, configurable: true });
      Object.defineProperty(navigator, 'vendor', { get: function () { return 'Google Inc.'; }, configurable: true });
      Object.defineProperty(navigator, 'maxTouchPoints', { get: function () { return 0; }, configurable: true });
      try { Object.defineProperty(w, 'ontouchstart', { value: undefined, configurable: true }); } catch (e) {}
      try { w.__defineGetter__ && Object.defineProperty(w.navigator, 'userAgentData', { get: function () { return undefined; }, configurable: true }); } catch (e) {}
    } catch (e) {}
  }

  /* ---------- 1.5 渲染分辨率 ----------
   * 手机 DPR 常在 2.5~3.5，canvas 按 DPR 放大后像素量是 1x 的 6~12 倍，
   * 这是低端机「卡到离谱」的头号原因。默认把 devicePixelRatio 压到 cfg.dpr（1），
   * 想更清晰可在菜单里开「高清渲染」。 */
  try {
    var want = typeof cfg.dpr === 'number' && cfg.dpr > 0 ? cfg.dpr : 1;
    var real = w.devicePixelRatio || 1;
    if (want < real) {
      Object.defineProperty(w, 'devicePixelRatio', { configurable: true, get: function () { return want; } });
    }
  } catch (e) {}

  /* ---------- 2. 错误回传 ---------- */
  function report(kind, msg) {
    try { if (w.parent && w.parent !== w && w.parent.__Y_ON_GAME_ERROR) w.parent.__Y_ON_GAME_ERROR(kind, String(msg)); } catch (e) {}
  }
  w.addEventListener('error', function (e) {
    report('error', (e.message || 'resource') + (e.filename ? ' @' + e.filename.split('/').pop() + ':' + e.lineno : ''));
  }, true);
  w.addEventListener('unhandledrejection', function (e) {
    report('promise', e.reason && e.reason.message ? e.reason.message : e.reason);
  });

  /* ---------- 3. 时间流速 ---------- */
  var speed = 1, paused = false;
  var rafNative = w.requestAnimationFrame ? w.requestAnimationFrame.bind(w) : function (f) { return setTimeout(function () { f(Date.now()); }, 16); };
  var nowNative = (w.performance && w.performance.now) ? w.performance.now.bind(w.performance) : function () { return Date.now(); };
  var baseNow = nowNative(), virtNow = 0, lastReal = baseNow;

  function advance() {
    var t = nowNative();
    var dt = t - lastReal;
    lastReal = t;
    if (paused) { dt = 0; }
    virtNow += dt * speed;
    return baseNow + virtNow;
  }
  if (w.performance) {
    try { w.performance.now = function () { return advance(); }; } catch (e) {}
  }
  /* Date.now 也走同一只虚拟时钟：有些游戏用 Date.now() 的差值算 dt，
   * 暂停期间不冻住它，恢复的第一帧就会吃到一个巨大的 dt（角色瞬移 / 一波怪同时涌出来）。
   * 停着的时候时钟不动，恢复后从停住的地方继续走。 */
  (function () {
    var epoch = Date.now();
    try {
      w.Date.now = function () { return epoch + virtNow; };
    } catch (e) {}
  })();
  /* ---------- 3.1 定时器闸门（暂停要真暂停） ----------
   * 有些游戏的主循环挂在 setTimeout / setInterval 上（诺曼就是 setTimeout(gameLoop, 1000/60)），
   * 光停 rAF 停不住它：退到后台那一局还在后台跑，回来人已经死了 —— 这就是「衔接不上」的来源。
   * 这里给所有定时器加一道闸：暂停时 setTimeout 的回调排队等恢复、setInterval 直接跳过这一拍，
   * 恢复时把排队的回调放出来（一次性、按顺序），游戏的主循环就正好从上次那一帧接着走。 */
  var tq = [], tmap = {}, tseq = 0;
  var rawIntervalForHost = w.setInterval ? w.setInterval.bind(w) : null;
  (function () {
    if (!w.setTimeout || !w.setInterval) return;
    var rawTimeout = w.setTimeout, rawClearTimeout = w.clearTimeout;
    var rawInterval = w.setInterval, rawClearInterval = w.clearInterval;
    var fire = function (rec) {
      if (rec.dead) return;
      try { rec.fn.apply(w, rec.args); } catch (e) { report('timer', e && e.message || e); }
    };
    var arm = function (rec) {
      rec.real = rawTimeout.call(w, function () {
        if (rec.dead) return;
        if (paused) { tq.push(rec); return; }
        fire(rec);
      }, rec.ms);
    };
    var add = function (kind, fn, ms, args) {
      var rec = { id: ++tseq, kind: kind, fn: fn, ms: ms, args: args, real: 0, dead: false };
      tmap[rec.id] = rec;
      if (kind === 'interval') {
        rec.real = rawInterval.call(w, function () {
          if (rec.dead || paused) return;      /* 暂停就跳过这一拍，不排队（否则恢复时会爆一串） */
          fire(rec);
        }, ms);
      } else {
        arm(rec);
      }
      return rec.id;
    };
    var kill = function (id, rawClear) {
      var rec = tmap[id];
      if (!rec) return rawClear.call(w, id);
      rec.dead = true;
      delete tmap[id];
      try { rawClear.call(w, rec.real); } catch (e) {}
    };
    w.setTimeout = function (fn, ms) {
      if (typeof fn !== 'function') return rawTimeout.apply(w, arguments);
      return add('timeout', fn, +ms || 0, Array.prototype.slice.call(arguments, 2));
    };
    w.setInterval = function (fn, ms) {
      if (typeof fn !== 'function') return rawInterval.apply(w, arguments);
      return add('interval', fn, +ms || 0, Array.prototype.slice.call(arguments, 2));
    };
    w.clearTimeout = function (id) { return kill(id, rawClearTimeout); };
    w.clearInterval = function (id) { return kill(id, rawClearInterval); };
  })();
  /* 恢复时把暂停期间到点的 setTimeout 一次性放出来（按登记顺序） */
  function flushTimers() {
    if (!tq.length) return;
    var list = tq;
    tq = [];
    for (var i = 0; i < list.length; i++) {
      var rec = list[i];
      if (rec.dead) continue;
      try { rec.fn.apply(w, rec.args); } catch (e) { report('timer', e && e.message || e); }
    }
  }

  /* ---------- 3.2 帧预算（安卓优化核心） ----------
   * 手机上「卡」有两个来源：一是每帧 JS 画得太久，二是明明画面没变化还在 60 帧空转耗电。
   * 这里量的是「一帧里游戏自己花了多少毫秒」，据此自动降档（60 → 45 → 30 → 24 帧），
   * 不需要用户去挑模式；cfg.fps 只作为上限（省电开关用 30）。
   * 判定用 EMA，避免一帧抖动就降档。 */
  var fpsCap = +cfg.fps || 0;          /* 0 = 不设上限 */
  var auto = cfg.auto !== false;
  var idle = false;                    /* 停到后台（即时续玩）时降到 4 帧 */
  var LV = [0, 45, 30];                /* 0 = 不限；最低只降到 30 帧，不拿帧数硬砍手感 */
  var lvl = 0, costEma = 0, frames = 0, calm = 0, lastFrameAt = 0;
  function curFps() {
    if (idle) return 4;
    var a = LV[lvl], b = fpsCap;
    if (!a) return b;
    if (!b) return a;
    return Math.min(a, b);
  }
  function budget(t0) {
    var cost = nowNative() - t0;
    costEma = costEma ? costEma * 0.9 + cost * 0.1 : cost;
    frames++;
    if (frames % 20 !== 0) return;
    /* 一帧超过 13ms 就说明撑不住 60 帧（安卓 WebView 上绘制和合成都在 UI 线程排队） */
    if (auto && costEma > 15 && lvl < 2) { lvl++; costEma = 0; calm = 0; return; }
    if (auto && costEma < 7) {
      if (++calm >= 6 && lvl > 0) { lvl--; calm = 0; costEma = 0; }
    } else calm = 0;
  }
  var rafWrapped = function (cb) {
    var tick = function () {
      rafNative(function () {
        var fps = curFps();
        if (fps) {
          var now = nowNative();
          if (now - lastFrameAt < (1000 / fps) - 2) { tick(); return; }
          lastFrameAt = now;
          var t0 = nowNative();
          cb(advance());
          budget(t0);
        } else {
          var t1 = nowNative();
          cb(advance());
          budget(t1);
        }
      });
    };
    tick();
    return 0;
  };
  if (w.requestAnimationFrame) {
    try { w.requestAnimationFrame = rafWrapped; } catch (e) {}
  }

  /* ---------- 3.5 音频（安卓最大的坑） ----------
   * 实测：诺曼（norman）用 ConvolverNode 做混响，而且是「每件乐器一个卷积器」，
   * 冲激响应 6 秒 × 2 声道 → 启动时主线程要跑约 360 万次 Math.random 生成 IR，
   * 之后 7 个 6 秒 IR 的实时卷积在安卓 WebView 的音频线程上根本跑不动：
   * 弹幕一多（每次都触发音符）就卡音频、进而卡整个 UI。
   * 这里做三件事：上下文复用、发声并发上限、卷积器降级成廉价延迟混响。 */
  var contexts = [];
  var muted = !!cfg.muted;
  var liveSounds = 0, MAX_SOUNDS = +(cfg.sfx) || 28;

  /* 真·卷积混响，但架构重做：
   * 原版给每件乐器各建一个 ConvolverNode，冲激响应 6 秒 × 2 声道，
   * 进游戏时光生成 IR 就要跑一百多万次 Math.random，之后 7 条 6 秒卷积常驻音频线程，
   * 手机上一放音乐就把音频线程占满，弹幕一多直接卡死。
   * 现在：IR 只生成一次（0.55 秒、指数衰减的白噪声），全场共用一条混响总线，
   * 成本约为原来的 1/50，但混响是货真价实的卷积，不是拿延迟线糊弄。 */
  var convBus = null;
  function makeIR(ctx, sec) {
    var rate = (ctx && ctx.sampleRate) || 44100;
    var n = Math.max(1, Math.floor(rate * sec));
    var b;
    try { b = ctx.createBuffer(2, n, rate); } catch (e) { return null; }
    for (var ch = 0; ch < 2; ch++) {
      var d;
      try { d = b.getChannelData(ch); } catch (e) { continue; }
      for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.2);
    }
    return b;
  }
  function convNode(ctx) {
    /* 返回一个「干声直通 + 送混响总线」的节点，接在原 ConvolverNode 的位置 */
    var dry;
    try { dry = ctx.createGain(); } catch (e) { return null; }
    try {
      if (!convBus) {
        var ir = makeIR(ctx, 0.55);
        if (!ir) return dry;
        var wet = ctx.createConvolver();
        wet.buffer = ir;
        var out = ctx.createGain();
        out.gain.value = 0.35;
        wet.connect(out);
        out.connect(ctx.destination);
        convBus = wet;
      }
      var send = ctx.createGain();
      send.gain.value = 0.45;
      dry.connect(send);
      send.connect(convBus);
    } catch (e) {}
    return dry;
  }
  (function () {
    var Native = w.AudioContext || w.webkitAudioContext;
    if (!Native) return;
    var first = null, made = 0;
    var Wrapped = function () {
      /* 安卓 WebView 同时开超过 3 个实时上下文就会明显抢 CPU，第 4 个开始直接复用第一个 */
      if (first && made >= 3) return first;
      var ctx;
      try { ctx = new Native(...arguments); } catch (e) { return first; }
      made++;
      if (!first) first = ctx;
      contexts.push(ctx);
      if (muted) { try { ctx.suspend(); } catch (e) {} }
      return ctx;
    };
    Wrapped.prototype = Native.prototype;
    try { w.AudioContext = Wrapped; } catch (e) {}
    try { if (w.webkitAudioContext) w.webkitAudioContext = Wrapped; } catch (e) {}

    /* 发声并发上限：超过就不再启动新音符，只丢声音、不丢逻辑帧 */
    var proto = (w.BaseAudioContext && w.BaseAudioContext.prototype) || Native.prototype;
    var guard = function (node) {
      if (!node || node.__yg) return node;
      node.__yg = 1;
      var origStart = node.start, origStop = node.stop;
      var counted = false, done = false, timer = 0, startedOnce = false;
      var settle = function (cut) {
        /* cut=false：只是不再占用并发预算，连接保持原样（常驻声部靠这个活下来） */
        if (cut && done) return;
        if (counted) { counted = false; liveSounds--; }
        if (!cut) { done = false; return; }
        done = true;
        clearTimeout(timer);
        timer = 0;
        try { node.disconnect(); } catch (e) {}
      };
      if (origStart) {
        node.start = function () {
          if (node.__started) { try { return origStart.apply(node, arguments); } catch (e) { return; } }
          node.__started = 1;
          if (liveSounds >= MAX_SOUNDS) {
            /* 超预算：正常 start 后立刻 stop —— 不发声，但状态合法，
             * 游戏后面再调 stop() 也不会抛异常。不计入预算、也不 disconnect。 */
            try { origStart.apply(node, arguments); } catch (e) {}
            try { origStop.call(node, 0); } catch (e) {}
            return;
          }
          liveSounds++;
          counted = true;
          startedOnce = true;
          try { node.addEventListener('ended', function () { settle(true); }); } catch (e) {}
          /* 这里只做「让出预算」，绝不断开连接：
           * 很多游戏的乐器 / 环境声 / 背景乐是 start() 一次后永不 stop 的常驻振荡器
           * （诺曼就是：7 条声部 + 主音量 5 秒淡入）。以前这里 6 秒兜底 disconnect，
           * 结果是淡入刚做完声音就没了，boss 战新起的声部也只能响几秒。 */
          timer = setTimeout(function () { settle(false); }, 20000);
          try { return origStart.apply(node, arguments); } catch (e) { settle(true); }
        };
      }
      if (origStop) {
        node.stop = function (when) {
          /* 游戏说了什么时候停：按那个时间 + 余量收尾，既不早退也不会一直挂着 */
          try {
            var t = (typeof when === 'number' && isFinite(when)) ? when : 0;
            var ctx = node.context;
            var now = (ctx && ctx.currentTime) || 0;
            var delay = Math.max(150, (t - now) * 1000 + 400);
            if (startedOnce) {
              clearTimeout(timer);
              timer = setTimeout(function () { settle(true); }, delay);
            }
          } catch (e) {}
          return origStop.apply(node, arguments);
        };
      }
      return node;
    };
    ['createOscillator', 'createBufferSource', 'createConstantSource'].forEach(function (fn) {
      var orig = proto[fn];
      if (!orig) return;
      proto[fn] = function () { return guard(orig.apply(this, arguments)); };
    });
    /* 有些游戏（诺曼就是）直接用 new OscillatorNode(ctx)，constructor 绕过了上面的钩子 */
    ['OscillatorNode', 'AudioBufferSourceNode', 'ConstantSourceNode'].forEach(function (name) {
      var C = w[name];
      if (!C) return;
      var P = function (ctx) { return guard(new C(ctx)); };
      P.prototype = C.prototype;
      try { w[name] = P; } catch (e) {}
    });

    /* 卷积器兜底（其它游戏用）：仍是真卷积，只是给进来的 IR 定长：
     * 超过 0.6 秒的一律换成同一份 0.6 秒 IR —— 混响还是混响，成本降一个数量级。 */
    var NativeConv = w.ConvolverNode;
    if (NativeConv) {
      var convN = 0, shortIR = null;
      var ConvProxy = function (ctx) {
        if (++convN > 3) return convNode(ctx);
        try { return new NativeConv(ctx, arguments[1] || {}); } catch (e) { return convNode(ctx); }
      };
      ConvProxy.prototype = NativeConv.prototype;
      try { w.ConvolverNode = ConvProxy; } catch (e) {}
      try {
        var desc = Object.getOwnPropertyDescriptor(NativeConv.prototype, 'buffer');
        if (desc && desc.set) {
          Object.defineProperty(NativeConv.prototype, 'buffer', {
            configurable: true,
            enumerable: desc.enumerable,
            get: desc.get,
            set: function (b) {
              var ctx = this.context;
              var max = ((ctx && ctx.sampleRate) || 44100) * 0.6;
              if (b && b.length > max) {
                if (!shortIR) shortIR = makeIR(ctx, 0.6) || b;
                b = shortIR;
              }
              return desc.set.call(this, b);
            }
          });
        }
      } catch (e) {}
    }
  })();
  function applyMute(v) {
    muted = !!v;
    for (var i = 0; i < contexts.length; i++) {
      try { if (muted) contexts[i].suspend(); else contexts[i].resume(); } catch (e) {}
    }
  }
  /* 安卓 WebView 的自动播放策略：上下文可能一直是 suspended，
   * 而虚拟按键发的是合成事件（不算用户激活）。宿主在真实手指按下时调 __Y.kick()，
   * 这里把所有挂起的上下文拉起来。 */
  function kickAudio() {
    if (muted) return;
    for (var i = 0; i < contexts.length; i++) {
      try { if (contexts[i].state === 'suspended') contexts[i].resume(); } catch (e) {}
    }
  }
  (function () {
    var on = function () { kickAudio(); };
    try {
      w.addEventListener('pointerdown', on, true);
      w.addEventListener('touchstart', on, true);
      w.addEventListener('keydown', on, true);
    } catch (e) {}
  })();

  /* ---------- 3.8 画布自适应（防裁切） ----------
   * 有游戏按「初始窗口尺寸」算好 canvas 的 px 大小，转屏 / 分屏之后尺寸就过期了，
   * 结果画面被裁掉一块（诺曼之前就是这样）。这里在布局尺寸超过视口时等比缩小，
   * 用 transform 缩，不动 canvas 的布局尺寸，游戏自己按 rect 换算坐标依然对得上。 */
  var fitTimer = 0;
  function fitCanvas() {
    var c = null;
    try { c = w.document.querySelector('canvas'); } catch (e) {}
    if (!c) return;
    /* 游戏自己设了 transform（按内部分辨率自缩放自定位，比如 mochi 的 Xa()）：
     * 它的排版位置就是照着它自己的缩放算的，宿主再动一下就会变成小画布 + 黑边。 */
    var own = '';
    try { own = String(c.style.transform || ''); } catch (e) {}
    if (own && !c.__ygfit) return;
    if (c.__ygfit) {
      try { c.style.transform = ''; } catch (e) {}
      try { c.__ygfit = 0; } catch (e) {}
    }
    var cw = c.offsetWidth, ch = c.offsetHeight;
    /* 布局还没算出来时（或测试环境）退回到内联的 px 尺寸 */
    if (!cw) { var sw = String(c.style.width || ''); if (/px$/.test(sw)) cw = parseFloat(sw) || 0; }
    if (!ch) { var sh = String(c.style.height || ''); if (/px$/.test(sh)) ch = parseFloat(sh) || 0; }
    if (!cw || !ch) return;
    var s = Math.min(1, w.innerWidth / cw, w.innerHeight / ch);
    if (s >= 0.999) return;
    try {
      c.style.transformOrigin = '50% 50%';
      c.style.transform = 'scale(' + s.toFixed(4) + ')';
      c.__ygfit = 1;
    } catch (e) {}
  }
  /* 桌面版固定宽度布局（spartan：#w 768px + 说明栏）：整页缩放居中，
   * 单缩画布只会得到「小画布 + 一圈黑边 + 说明栏压在下面」。 */
  function fitPage() {
    var b = null;
    try { b = w.document.body; } catch (e) {}
    if (!b) return;
    if (b.__ygfit) {
      try { b.style.transform = ''; } catch (e) {}
      try { b.__ygfit = 0; } catch (e) {}
    }
    var bw = Math.max(b.scrollWidth || 0, b.offsetWidth || 0);
    var bh = Math.max(b.scrollHeight || 0, b.offsetHeight || 0);
    var vw = w.innerWidth, vh = w.innerHeight;
    if (!bw || !bh || !vw || !vh) return;
    var s = Math.min(vw / bw, vh / bh);
    if (s > 1.25) s = 1.25;   /* 画布游戏放大有限：超过 1/4 就会发虚 */
    if (s > 0.995 && s < 1.005) return;
    var ox = Math.max(0, (vw - bw * s) / 2);
    var oy = Math.max(0, (vh - bh * s) / 2);
    try {
      b.style.transformOrigin = '0 0';
      b.style.transform = 'translate(' + ox.toFixed(2) + 'px,' + oy.toFixed(2) + 'px) scale(' + s.toFixed(4) + ')';
      b.__ygfit = 1;
    } catch (e) {}
  }
  function fit() {
    try { if (cfg.fit === 'page') fitPage(); else fitCanvas(); } catch (e) {}
  }
  function fitSoon() {
    clearTimeout(fitTimer);
    fitTimer = setTimeout(fit, 120);
  }
  try {
    w.addEventListener('resize', fitSoon);
    w.addEventListener('orientationchange', fitSoon);
    w.addEventListener('load', fitSoon);
    setTimeout(fit, 400);
    setTimeout(fit, 1200);
    setTimeout(fit, 2600);
  } catch (e) {}

  /* ---------- 3.9 点击回传 ----------
   * 游戏画面在 iframe 里，它内部的 pointerdown 不会冒泡到宿主文档，
   * 所以宿主的 ✕ / ≡ 一旦淡出就没法靠「点屏幕」叫回来。这里把点击事件转给宿主。 */
  (function () {
    var last = 0;
    var send = function (e) {
      var now = Date.now();
      if (now - last < 120) return;
      last = now;
      var y = 999;
      try {
        if (e && e.touches && e.touches[0]) y = e.touches[0].clientY;
        else if (e && e.changedTouches && e.changedTouches[0]) y = e.changedTouches[0].clientY;
        else if (e && typeof e.clientY === 'number') y = e.clientY;
      } catch (err) {}
      try {
        if (w.parent && w.parent !== w && w.parent.__Y_ON_TOUCH) w.parent.__Y_ON_TOUCH(y);
      } catch (err) {}
    };
    try {
      w.addEventListener('pointerdown', send, true);
      w.addEventListener('touchstart', send, true);
    } catch (e) {}
  })();

  /* ---------- 4. 宿主 API ---------- */
  var hooks = { onKey: null };
  w.__Y = {
    cfg: cfg,
    setSpeed: function (v) { advance(); speed = +v || 1; },
    setPaused: function (v) {
      var was = paused;
      advance();                 /* 先按旧状态对齐一次，暂停期间的墙钟时间不会算进游戏时间 */
      paused = !!v;
      lastReal = nowNative();
      if (was && !paused) flushTimers();
    },
    getSpeed: function () { return speed; },
    getPaused: function () { return paused; },
    setMuted: applyMute,
    kick: kickAudio,
    isMuted: function () { return muted; },
    getFps: function () { return curFps(); },
    setIdle: function (v) { idle = !!v; lastFrameAt = 0; lvl = 0; costEma = 0; lastReal = nowNative(); },
    fit: fit,
    conv: convNode,
    perf: function () {
      return {
        fps: curFps(), level: lvl, cost: Math.round(costEma * 10) / 10,
        sounds: liveSounds, ctx: contexts.length, auto: auto
      };
    },
    /* 读取任意全局（含 let/const 声明的词法全局），失败返回 undefined */
    get: function (expr) {
      try { return (0, eval)(expr); } catch (e) { return undefined; }
    },
    /* 执行代码，返回 [ok, result|error] */
    run: function (code) {
      try { return { ok: true, value: (0, eval)(code) }; }
      catch (e) { return { ok: false, error: String(e && e.message || e) }; }
    },
    /* 在动画帧里持续执行（返回停止函数） */
    loop: function (fn) {
      var alive = true;
      function step() {
        if (!alive) return;
        try { fn(); } catch (e) {}
        rafNative(step);
      }
      rafNative(step);
      return function () { alive = false; };
    },
    /* 定时执行（返回停止函数）。注意：这个走的是被闸门管着的 setInterval，
     * 游戏暂停时它的回调会被跳过 —— 游戏逻辑用它是正确的。 */
    every: function (ms, fn) {
      var id = setInterval(function () { try { fn(); } catch (e) {} }, ms);
      return function () { clearInterval(id); };
    },
    /* 宿主侧（修改器面板）专用：不受暂停闸门影响，菜单开着时拖滑杆也能立刻看到效果 */
    everyRaw: function (ms, fn) {
      if (!rawIntervalForHost) return function () {};
      var id = rawIntervalForHost(function () { try { fn(); } catch (e) {} }, ms);
      return function () { try { w.clearInterval(id); } catch (e) {} };
    },
    hooks: hooks,
    info: function () {
      var c = w.document.querySelector('canvas');
      return {
        w: w.innerWidth, h: w.innerHeight,
        canvas: c ? { width: c.width, height: c.height, cw: c.clientWidth, ch: c.clientHeight } : null,
        fps: curFps(), cost: Math.round(costEma * 10) / 10, sounds: liveSounds,
        title: w.document.title
      };
    }
  };

  /* 标记已注入，便于宿主确认 */
  w.__Y_READY = true;
})();
