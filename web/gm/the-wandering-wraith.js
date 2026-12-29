/* The Wandering Wraith —— 专用修改器 */
GM.define('the-wandering-wraith', {
  note: '单文件压缩版，内部对象摸不到；能调的是流速与自动动作。',
  ms: 240,
  items: [
    { id: 'slow', type: 'toggle', label: '慢动作', desc: '0.5× 流速',
      on: function (G) { G.speed(0.5); }, off: function (G) { G.speed(1); } },
    { id: 'interval', type: 'slider', label: '连跳间隔(ms)', min: 120, max: 900, step: 20, value: 400,
      desc: '两次跳跃之间隔多久',
      apply: function (v) { GM.defs['the-wandering-wraith'].ms = v; }, applyNow: false },
    { id: 'hop', type: 'toggle', label: '自动连跳', desc: '按上面间隔交替按空格',
      on: function (G) {
        var d = this;
        this._t = G.every(30, function () {
          var now = Date.now();
          if (now - (d._last || 0) < (d.ms || 400)) return;
          d._last = now; G.tap('Space', 40);
        });
      },
      off: function (G) { if (this._t) { this._t(); this._t = null; } } },
    { id: 'menu', type: 'button', label: '开/关菜单（Esc）', desc: '对应游戏内 ESC',
      run: function (G) { G.tap('Escape', 40); } }
  ]
});
