/* 麻糬午夜逃脱 Mochi and the Midnight Escape —— 专用修改器
 * 这一款的状态全部压在压缩后的闭包里（玩家位置、关卡进度都拿不到安全引用），
 * 所以按约定改用输入自动化 + 时间流速：每一条都会真的往游戏里发方向键 / 跳跃键。
 */
GM.define('mochi-and-the-midnight-escape', {
  note: '内部状态被压缩封装、改不到安全数值，这里用自动跳跃与自动前进（节奏可调）+ 时间流速。',
  items: [
    {
      id: 'jump', type: 'slider', label: '自动跳跃间隔', min: 350, max: 2000, step: 50, value: 700,
      unit: 'ms',
      apply: function (v, G) {
        if (this._t) { this._t(); this._t = null; }
        this._t = G.every(v, function () { G.tap('Space', 70); });
      }
    },
    {
      id: 'run', type: 'toggle', label: '自动向右走', desc: '一直按住 →，你只负责跳',
      on: function (G) { G.key('ArrowRight', true); },
      off: function (G) { G.key('ArrowRight', false); }
    },
    {
      id: 'climb', type: 'toggle', label: '自动爬高', desc: '每 0.7 秒点一下 ↑，方便上平台',
      on: function (G) { this._u = G.every(700, function () { G.tap('ArrowUp', 80); }); },
      off: function (G) { if (this._u) { this._u(); this._u = null; } }
    }
  ]
});
