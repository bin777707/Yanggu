/* The Last Spartan —— 专用修改器（压缩单文件，走输入自动化） */
GM.define('spartan', {
  note: '原版是压缩单文件，内部数值改不到；这里用“自动连击 + 时间控制”让你打得轻松。',
  items: [
    {
      id: 'auto', type: 'toggle', label: '自动连击', desc: '每 0.18 秒按一次 J（攻击）',
      on: function (G) { this._t = G.every(180, function () { G.tap('KeyJ', 40); }); },
      off: function (G) { if (this._t) { this._t(); this._t = null; } }
    },
    {
      id: 'block', type: 'toggle', label: '常驻举盾', desc: '按住 K 不放（防御）',
      on: function (G) { G.key('KeyK', true); },
      off: function (G) { G.key('KeyK', false); }
    },
    {
      id: 'slow', type: 'toggle', label: '子弹时间', desc: '0.5× 流速，看清敌人出手',
      on: function (G) { G.speed(0.5); },
      off: function (G) { G.speed(1); }
    },
    {
      id: 'enter', type: 'button', label: 'Enter（开打 / 重来）', desc: '标题与结算界面用',
      run: function (G) { G.tap('Enter'); }
    }
  ]
});
