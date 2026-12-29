/* Path to Glory —— 专用修改器 */
GM.define('path-to-glory', {
  note: '棋盘与骰子由内部状态机管理，这里以时间与点击辅助为主。',
  items: [
    {
      id: 'slow', type: 'toggle', label: '慢速决策', desc: '0.5× 流速，慢慢看数值',
      on: function (G) { G.speed(0.5); },
      off: function (G) { G.speed(1); }
    },
    {
      id: 'fast', type: 'toggle', label: '快进动画', desc: '2× 流速，跳过慢动作',
      on: function (G) { G.speed(2); },
      off: function (G) { G.speed(1); }
    },
    {
      id: 'click', type: 'button', label: '确认（点画面中心）', desc: '卡住时推进对话/结算',
      run: function (G) { var s = G.size(); G.click((s.w || 800) / 2, (s.h || 450) / 2); }
    }
  ]
});
