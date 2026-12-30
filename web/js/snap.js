/* 13K 街机厅 — 局面快照（跨「关掉 App 再打开」的续玩）
 *
 * iframe 里的 JS 堆没法序列化，所以这里换个办法：
 *   游戏把自己的局面（关卡、血量、金钱、分数、计时、坐标…）几乎都存在全局的
 *   可枚举对象里（压缩后都是 a/b/c 这种名字）。这里把这些对象里的「叶子值」
 *   按路径抄下来，冷启动重开同一款游戏后再按路径写回去。
 * 不搬的东西：函数、DOM、canvas、音频节点、实体对象数组（这些搬过去也没有意义）。
 * 写回时严格校验：类型不一致就跳过，路径不存在就跳过 —— 宁可少恢复，也不要把
 * 游戏写进一个自相矛盾的状态。
 */
var Snap = (function () {
  var MAX_NODES = 600;      /* 最多走这么多个对象 */
  var MAX_LEAVES = 1400;    /* 最多抄这么多项 */
  var MAX_DEPTH = 3;
  var MAX_BYTES = 60000;    /* 单槽上限，别把 localStorage 塞满 */
  var MAX_STR = 20000;
  var MAX_ARR = 240;

  /* 宿主/浏览器自己的全局，抄了也没用，写回还有害 */
  var SKIP = /^(document|location|navigator|history|screen|frames|self|top|parent|window|globalThis|opener|closed|length|name|origin|localStorage|sessionStorage|indexedDB|caches|performance|crypto|console|visualViewport|devicePixelRatio|innerWidth|innerHeight|outerWidth|outerHeight|screenX|screenY|scrollX|scrollY|pageXOffset|pageYOffset|event|external|chrome|webkit|status|clientInformation|frameElement|speechSynthesis|on[a-z]+|__y.*|__y_.*)$/i;

  function isPrim(v) {
    var t = typeof v;
    if (t === 'number') return isFinite(v);
    return t === 'string' || t === 'boolean';
  }
  function allPrim(a) {
    for (var i = 0; i < a.length; i++) if (!isPrim(a[i])) return false;
    return true;
  }
  function isHost(v) {
    try {
      if (!v) return true;
      if (typeof v.nodeType === 'number' && typeof v.nodeName === 'string') return true;      /* DOM */
      if (typeof v.getContext === 'function') return true;                                     /* canvas */
      if (typeof v.connect === 'function' && typeof v.start === 'function') return true;        /* AudioNode */
      if (typeof v.then === 'function') return true;                                           /* Promise */
      if (ArrayBuffer.isView && ArrayBuffer.isView(v)) return true;                            /* TypedArray */
      if (typeof v.createElement === 'function') return true;                                  /* window 类 */
      if (typeof v.document === 'object' && v.document) return true;
    } catch (e) { return true; }
    return false;
  }
  var IDENT = /^[A-Za-z_$][\w$]*$/;
  function join(p, k) {
    if (!p) return IDENT.test(k) ? k : 'window[' + JSON.stringify(k) + ']';
    return IDENT.test(k) ? p + '.' + k : p + '[' + JSON.stringify(k) + ']';
  }

  /* 抄一份：{v:1, t, s:[[path, value]…], a:[[path, [..]]…], e:[[表达式, value]…], n}
   * exprs：games.json 里按游戏写的表达式（能用间接 eval 读到 let/const 声明的词法全局），
   *        适合状态没挂在 window 上的游戏。 */
  function capture(w, exprs) {
    if (!w) return null;
    var scal = [], arrs = [], extra = [], leaves = 0, nodes = 0, seen = [];
    function walk(obj, p, depth) {
      if (!obj || nodes++ > MAX_NODES || leaves > MAX_LEAVES) return;
      for (var i = 0; i < seen.length; i++) if (seen[i] === obj) return;
      if (seen.length > 400) return;
      seen.push(obj);
      var keys;
      try { keys = Object.keys(obj); } catch (e) { return; }
      for (var j = 0; j < keys.length; j++) {
        if (leaves > MAX_LEAVES) return;
        var k = keys[j];
        if (!p && SKIP.test(k)) continue;
        if (k.charAt(0) === '_') continue;
        var v;
        try { v = obj[k]; } catch (e) { continue; }
        if (isPrim(v)) {
          if (typeof v === 'string' && v.length > MAX_STR) continue;
          scal.push([join(p, k), v]);
          leaves++;
          continue;
        }
        if (!v || typeof v !== 'object' || isHost(v)) continue;
        var np = join(p, k);
        if (Array.isArray(v)) {
          if (v.length && v.length <= MAX_ARR && allPrim(v)) {
            arrs.push([np, v.slice()]);
            leaves += v.length;
          }
          continue;   /* 实体数组 / 地图 / 瓦片表不搬 */
        }
        if (depth + 1 > MAX_DEPTH) continue;
        walk(v, np, depth + 1);
      }
    }
    try { walk(w, '', 0); } catch (e) {}
    if (exprs && exprs.length) {
      var y = null;
      try { y = w.__Y; } catch (e) {}
      if (y && y.get) {
        for (var q = 0; q < exprs.length; q++) {
          try {
            var ev = y.get(exprs[q]);
            if (isPrim(ev)) extra.push([exprs[q], ev]);
          } catch (e) {}
        }
      }
    }
    var data = { v: 1, t: Date.now(), s: scal, a: arrs, e: extra,
      n: scal.length + arrs.length + extra.length };
    var json = '';
    try { json = JSON.stringify(data); } catch (e) { return null; }
    /* 超限就从尾巴往里砍（尾巴一般是最不重要的零碎） */
    while (json.length > MAX_BYTES && (data.a.length || data.s.length > 120)) {
      if (data.a.length) data.a.pop(); else data.s.pop();
      json = JSON.stringify(data);
    }
    data.n = data.s.length + data.a.length + (data.e || []).length;
    data.b = json.length;
    return data.n ? data : null;
  }

  /* 写回：返回成功写入的项数（0 = 什么都没写成） */
  function apply(w, data) {
    if (!data || !w) return 0;
    var y = null;
    try { y = w.__Y; } catch (e) { return 0; }
    if (!y || !y.get || !y.run) return 0;
    var ok = 0, i, p, r;
    var sc = data.s || [], ar = data.a || [], ex = data.e || [];
    for (i = 0; i < ex.length; i++) {
      p = ex[i][0];
      try {
        var cur0 = y.get(p);
        if (typeof cur0 !== typeof ex[i][1]) continue;
        r = y.run(p + '=' + JSON.stringify(ex[i][1]));
        if (r && r.ok) ok++;
      } catch (e) {}
    }
    for (i = 0; i < sc.length; i++) {
      p = sc[i][0];
      try {
        var cur = y.get(p);
        var nv = sc[i][1];
        if (typeof cur !== typeof nv) continue;         /* 结构变了：别硬写 */
        if (typeof cur !== 'number' && typeof cur !== 'string' && typeof cur !== 'boolean') continue;
        r = y.run(p + '=' + JSON.stringify(nv));
        if (r && r.ok) ok++;
      } catch (e) {}
    }
    for (i = 0; i < ar.length; i++) {
      p = ar[i][0];
      try {
        if (y.get('Array.isArray(' + p + ')') !== true) continue;
        r = y.run('(function(){var a=' + p + ';var v=' + JSON.stringify(ar[i][1]) +
          ';if(!a)return 0;a.length=v.length;for(var i=0;i<v.length;i++)a[i]=v[i];return 1;})()');
        if (r && r.ok && r.value) ok++;
      } catch (e) {}
    }
    return ok;
  }

  function count(data) { return (data && data.n) || 0; }

  return { capture: capture, apply: apply, count: count };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Snap;
