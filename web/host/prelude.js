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
  var rafWrapped = function (cb) {
    return rafNative(function (ts) {
      cb(advance());
    });
  };
  if (w.requestAnimationFrame) {
    try { w.requestAnimationFrame = rafWrapped; } catch (e) {}
  }

  /* ---------- 4. 宿主 API ---------- */
  var hooks = { onKey: null };
  w.__Y = {
    cfg: cfg,
    setSpeed: function (v) { advance(); speed = +v || 1; },
    setPaused: function (v) { advance(); paused = !!v; },
    getSpeed: function () { return speed; },
    getPaused: function () { return paused; },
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
    /* 定时执行（返回停止函数） */
    every: function (ms, fn) {
      var id = setInterval(function () { try { fn(); } catch (e) {} }, ms);
      return function () { clearInterval(id); };
    },
    hooks: hooks,
    info: function () {
      var c = w.document.querySelector('canvas');
      return {
        w: w.innerWidth, h: w.innerHeight,
        canvas: c ? { width: c.width, height: c.height, cw: c.clientWidth, ch: c.clientHeight } : null,
        title: w.document.title
      };
    }
  };

  /* 标记已注入，便于宿主确认 */
  w.__Y_READY = true;
})();
