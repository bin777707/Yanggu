/* CLAWSTRIKE —— 专用修改器（压缩单文件，内部对象摸不到，走输入自动化 + 时间控制） */
GM.define('clawstrike', {
  note: '原版压缩得很彻底，内部对象摸不到；这里的“数值”作用在自动化频率与流速上。',
  ms: 160,
  items: [
    {
      id: 'interval', type: 'slider', label: '自动出爪间隔(ms)', min: 60, max: 600, step: 10, value: 160,
      apply: function (v) { GM.defs['clawstrike'].ms = v; }, applyNow: false
    },
    {
      id: 'auto', type: 'toggle', label: '自动出爪', desc: '按上面设的间隔连续出爪',
      on: function (G) {
        var d = this;
        this._t = G.every(30, function () {
          var now = Date.now();
          if (now - (d._last || 0) < (d.ms || 160)) return;
          d._last = now;
          G.tap('Space', 30);
        });
      },
      off: function (G) { if (this._t) { this._t(); this._t = null; } }
    },
    {
      id: 'autoJump', type: 'toggle', label: '自动跳', desc: '每 0.7 秒按一次 ↑',
      on: function (G) { this._t2 = G.every(700, function () { G.tap('ArrowUp', 60); }); },
      off: function (G) { if (this._t2) { this._t2(); this._t2 = null; } }
    },
    {
      id: 'slow', type: 'toggle', label: '子弹时间', desc: '0.5× 流速',
      on: function (G) { G.speed(0.5); },
      off: function (G) { G.speed(1); }
    }
  ]
});
