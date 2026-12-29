/* ONOFF —— 专用修改器（模块化，不暴露内部；用输入自动化） */
GM.define('onoff', {
  note: '这款用 ES 模块包着，内部场景拿不到。GM 用自动翻转与时间控制帮你过难题。',
  items: [
    {
      id: 'auto', type: 'toggle', label: '自动翻转', desc: '每 0.45 秒按一次空格',
      on: function (G) { this._t = G.every(450, function () { G.tap('Space', 50); }); },
      off: function (G) { if (this._t) { this._t(); this._t = null; } }
    },
    {
      id: 'hop', type: 'toggle', label: '自动跳', desc: '每 0.6 秒按一次 W',
      on: function (G) { this._t2 = G.every(600, function () { G.tap('KeyW', 60); }); },
      off: function (G) { if (this._t2) { this._t2(); this._t2 = null; } }
    },
    {
      id: 'slow', type: 'toggle', label: '慢速思考', desc: '0.5× 流速',
      on: function (G) { G.speed(0.5); },
      off: function (G) { G.speed(1); }
    },
    {
      id: 'enter', type: 'button', label: 'Enter（过关 / 继续）', desc: '通关画面按一次',
      run: function (G) { G.tap('Enter'); }
    }
  ]
});
