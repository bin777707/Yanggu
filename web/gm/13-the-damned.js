/* 13 The Damned —— 专用修改器
 * 压缩单文件，游戏状态没挂到 window 上（只有 __k），所以这里给的是
 * 「时间控制 + 自动点按」，并写清楚它不是改数值。
 */
(function () {
  var T = { auto: [] };
  var D = { ms: 260, mode: 'sweep' };
  function G() { return GM.G; }

  GM.define('13-the-damned', {
    note: '内部状态在闭包里拿不到；能做的是减速、以及替你连续点画面（点哪就在哪开火/放东西）。',
    items: [
      {
        id: 'slow', type: 'toggle', label: '慢动作', desc: '0.6× 流速，波次来得慢一点',
        on: function () { G().speed(0.6); }, off: function () { G().speed(1); }
      },
      {
        id: 'auto', type: 'toggle', label: '自动点按', desc: '按下面的间隔在画面上点一下',
        on: function () {
          var i = 0;
          T.auto.push(G().every(60, function () {
            var now = Date.now();
            if (now - (D.last || 0) < D.ms) return;
            D.last = now;
            var s = G().size();
            var w = s.w || 600, h = s.h || 400;
            i++;
            if (D.mode === 'center') G().click(w / 2, h / 2);
            else {
              // 黄金分割铺点，比乱点覆盖得匀
              var k = (i * 0.6180339887) % 1;
              G().click(w * (0.15 + 0.7 * k), h * (0.35 + 0.3 * ((i * 0.381966) % 1)));
            }
          }));
        },
        off: function () { while (T.auto.length) { try { T.auto.pop()(); } catch (e) {} } }
      },
      {
        id: 'ms', type: 'slider', label: '点按间隔', min: 80, max: 900, step: 20, value: 260, unit: ' ms',
        applyNow: false, apply: function (v) { D.ms = v; }
      },
      {
        id: 'mode', type: 'select', label: '点按位置', options: [
          { v: 'sweep', label: '均匀铺满画面' }, { v: 'center', label: '只点正中间' }
        ], applyNow: false, apply: function (v) { D.mode = v; }
      },
      {
        id: 'tap', type: 'button', label: '点一下画面中心', desc: '开始 / 确认',
        run: function () { var s = G().size(); G().click(s.w / 2, s.h / 2); }
      }
    ]
  });
})();
