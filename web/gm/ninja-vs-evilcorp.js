/* Ninja vs EVILCORP —— 专用修改器（压缩单文件，内部状态不可达） */
GM.define('ninja-vs-evilcorp', {
  note: '原版是压缩单文件，内部状态不可达；“自动挥刀”的频率可以自己调。',
  ms: 200,
  items: [
    {
      id: 'interval', type: 'slider', label: '自动挥刀间隔(ms)', min: 60, max: 600, step: 10, value: 200,
      apply: function (v) { GM.defs['ninja-vs-evilcorp'].ms = v; }, applyNow: false
    },
    {
      id: 'auto', type: 'toggle', label: '自动挥刀', desc: '按上面设的间隔连续挥刀',
      on: function (G) {
        var d = this;
        this._t = G.every(30, function () {
          var now = Date.now();
          if (now - (d._last || 0) < (d.ms || 200)) return;
          d._last = now;
          G.tap('Space', 30);
        });
      },
      off: function (G) { if (this._t) { this._t(); this._t = null; } }
    },
    {
      id: 'hop', type: 'toggle', label: '连跳', desc: '每 0.45 秒轻点空格起跳',
      on: function (G) { this._t2 = G.every(450, function () { G.tap('Space', 40); }); },
      off: function (G) { if (this._t2) { this._t2(); this._t2 = null; } }
    },
    {
      id: 'slow', type: 'toggle', label: '子弹时间', desc: '0.5× 流速',
      on: function (G) { G.speed(0.5); },
      off: function (G) { G.speed(1); }
    }
  ]
});
