/* CLAWSTRIKE —— 专用修改器（压缩单文件，走输入自动化） */
GM.define('clawstrike', {
  note: '原版压缩得很彻底，内部对象摸不到；这里用自动出爪与时间控制。',
  items: [
    {
      id: 'auto', type: 'toggle', label: '自动出爪', desc: '每 0.16 秒按一次空格',
      on: function (G) { this._t = G.every(160, function () { G.tap('Space', 30); }); },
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
