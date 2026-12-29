/* Ninja vs EVILCORP —— 专用修改器 */
GM.define('ninja-vs-evilcorp', {
  note: '原版压缩单文件，内部状态不可达；“自动挥刀”和“无限连跳”靠高频按键实现。',
  items: [
    {
      id: 'auto', type: 'toggle', label: '自动挥刀', desc: '每 0.2 秒按一次空格',
      on: function (G) { this._t = G.every(200, function () { G.tap('Space', 30); }); },
      off: function (G) { if (this._t) { this._t(); this._t = null; } }
    },
    {
      id: 'hop', type: 'toggle', label: '无限连跳', desc: '每 0.45 秒轻点空格起跳',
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
