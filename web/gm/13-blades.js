/* 十三刃 13-Blades —— 专用修改器
 * 原版是压缩单文件（箭头函数 IIFE），内部对象一个都没挂到 window 上，改不到数值。
 * 所以这条走「输入自动化 + 时间流速」：每条都真的按游戏的键（Space 劈砍 / W 跳 / → 前进），
 * 滑杆调的是自动化的节奏，按下去游戏里立刻有反应，不是只翻个开关。
 */
GM.define('13-blades', {
  note: '压缩单文件，内部数值摸不到；这里用「自动劈砍 / 自动跳跃 / 推进节奏 + 时间流速」帮你过关。',
  items: [
    {
      id: 'atk', type: 'slider', label: '自动劈砍间隔', min: 120, max: 900, step: 60, value: 300,
      unit: 'ms',
      apply: function (v, G) {
        if (this._atk) { this._atk(); this._atk = null; }
        this._atk = G.every(v, function () { G.tap('Space', 40); });
      }
    },
    {
      id: 'jmp', type: 'slider', label: '自动跳跃间隔', min: 500, max: 3000, step: 100, value: 1200,
      unit: 'ms',
      apply: function (v, G) {
        if (this._jmp) { this._jmp(); this._jmp = null; }
        this._jmp = G.every(v, function () { G.tap('KeyW', 60); });
      }
    },
    {
      id: 'run', type: 'toggle', label: '自动向前推进', desc: '按住 → 一路平推，手只管按劈砍',
      on: function (G) { G.key('ArrowRight', true); },
      off: function (G) { G.key('ArrowRight', false); }
    },
    {
      id: 'slow', type: 'toggle', label: '子弹时间', desc: '0.6× 流速，看清刀光再出手',
      on: function (G) { G.speed(0.6); },
      off: function (G) { G.speed(1); }
    },
    {
      id: 'start', type: 'button', label: '空格（开始 / 劈砍）', desc: '标题画面和卡住时点一下',
      run: function (G) { G.tap('Space', 60); }
    }
  ]
});
