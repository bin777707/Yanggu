/* Norman the Necromancer —— 专用修改器
 * 原版是压缩过的单文件，内部状态拿不到，所以这款以“输入自动化 + 时间控制”为主。
 */
GM.define('norman', {
  note: '诺曼原版代码被压缩成单文件，改不到血量/金币，所以这里的作弊靠自动施法与时间控制实现。',
  items: [
    {
      id: 'autocast', type: 'toggle', label: '自动施法', desc: '每 0.7 秒朝画面中心点一下（先开“慢速”更好用）',
      on: function (G) {
        this._t = G.every(700, function () {
          var s = G.size();
          var x = (s.w || window.innerWidth) * 0.5;
          var y = (s.h || window.innerHeight) * 0.45;
          G.click(x, y);
        });
      },
      off: function (G) { if (this._t) { this._t(); this._t = null; } }
    },
    {
      id: 'spamspace', type: 'toggle', label: '空格连点', desc: '每 0.25 秒按一次空格（原版空格是闪避/确认）',
      on: function (G) {
        this._t2 = G.every(250, function () { G.tap('Space', 40); });
      },
      off: function (G) { if (this._t2) { this._t2(); this._t2 = null; } }
    },
    {
      id: 'slowaim', type: 'toggle', label: '慢动作瞄准', desc: '时间流速 0.4×，慢慢点也不慌',
      on: function (G) { G.speed(0.4); },
      off: function (G) { G.speed(1); }
    },
    {
      id: 'pass', type: 'button', label: '点一下画面（跳过菜单/过场）', desc: '在画面中心点一次',
      run: function (G) {
        var s = G.size();
        G.click((s.w || 800) / 2, (s.h || 450) / 2);
      }
    }
  ]
});
