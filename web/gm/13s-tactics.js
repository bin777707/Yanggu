/* 十三秒战术 13s Tactics —— 专用修改器
 * webpack 打包，内部对象一个都没暴露；这版只能做「节奏」类辅助：
 * 时间流速、自动点击（点画面中心，用于跳过对话/确认），都是立刻能感觉到的东西。
 */
GM.define('13s-tactics', {
  note: '打包过的游戏内部摸不到，这里提供时间流速与自动点击辅助。',
  items: [
    {
      id: 'tap', type: 'slider', label: '自动点击间隔', min: 400, max: 3000, step: 100, value: 1200,
      unit: 'ms',
      apply: function (v, G) {
        if (this._t) { this._t(); this._t = null; }
        this._t = G.every(v, function () {
          var r = G.size();
          G.click((r.w || window.innerWidth) / 2, (r.h || window.innerHeight) / 2);
        });
      }
    },
    {
      id: 'slow', type: 'toggle', label: '慢动作', desc: '0.5× 流速，慢慢想走位',
      on: function (G) { G.speed(0.5); },
      off: function (G) { G.speed(1); }
    },
    {
      id: 'fast', type: 'toggle', label: '1.5× 加速', desc: '嫌慢就用它',
      on: function (G) { G.speed(1.5); },
      off: function (G) { G.speed(1); }
    }
  ]
});
