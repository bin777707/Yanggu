/* Backgammonics —— 专用修改器 */
GM.define('backgammonics', {
  note: '棋盘由模块内部管理，这里主要给时间控制；对局中的“悔棋”可用画面倒退技巧：先开暂停再点撤销。',
  items: [
    {
      id: 'slow', type: 'toggle', label: '慢速思考', desc: '0.5× 流速，慢慢算步',
      on: function (G) { G.speed(0.5); },
      off: function (G) { G.speed(1); }
    },
    {
      id: 'fast', type: 'toggle', label: 'AI 快进', desc: '2× 流速，AI 落子不用等',
      on: function (G) { G.speed(2); },
      off: function (G) { G.speed(1); }
    },
    {
      id: 'reset', type: 'button', label: '清掉本局存档', desc: '删掉本地存档后重新开始（会刷新页面）',
      run: function (G) {
        try {
          var ls = G.raw().localStorage;
          Object.keys(ls).forEach(function (k) {
            if (/backgamm|game|save/i.test(k)) ls.removeItem(k);
          });
          G.log('已清理，退出重进即可新局');
        } catch (e) { G.log('清理失败：' + e.message); }
      }
    }
  ]
});
