/* 忍者大战邪恶公司 Ninja vs EVILCORP —— 专用修改器
 * 压缩单文件、内部状态全在闭包里，改不到数值；走「按键自动化 + 时间流速」，
 * 每条都真的往游戏里发键（空格/↑/→），滑杆调的是节奏，按下就有反应。
 */
GM.define('ninja-vs-evilcorp', {
  note: '压缩单文件，内部摸不到；这里用自动跳、自动前进和时间流速帮你过关。',
  items: [
    {
      id: 'jump', type: 'slider', label: '自动跳跃间隔', min: 250, max: 1500, step: 50, value: 520,
      unit: 'ms',
      apply: function (v, G) {
        if (this._t) { this._t(); this._t = null; }
        this._t = G.every(v, function () { G.tap('Space', 60); });
      }
    },
    {
      id: 'run', type: 'toggle', label: '自动向右冲', desc: '按住 →（游戏里等价于点右半屏）',
      on: function (G) { G.key('ArrowRight', true); },
      off: function (G) { G.key('ArrowRight', false); }
    },
    {
      id: 'slow', type: 'toggle', label: '子弹时间', desc: '0.6× 流速',
      on: function (G) { G.speed(0.6); },
      off: function (G) { G.speed(1); }
    }
  ]
});
