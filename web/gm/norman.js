/* Norman the Necromancer —— 专用修改器
 * 诺曼的施法点是“鼠标指针位置”，原版用 pointermove 驱动，指针停在哪就在哪召唤。
 * 原版是压缩单文件，内部对象拿不到，所以这里的作弊围绕“指针自动化 + 时间控制”来写。
 */
GM.define('norman', {
  note: '诺曼原版压成了单文件，血量/金币改不到；但它靠指针位置施法，所以 GM 用指针自动化帮你清场。',
  items: [
    {
      id: 'roam', type: 'toggle', label: '自动游走施法', desc: '指针每秒跳到画面另一处，敌人扎堆的地方会被自动点名',
      on: function (G) {
        var self = this;
        this._i = 0;
        this._t = G.every(600, function () {
          var s = G.size();
          var w = s.w || window.innerWidth, h = s.h || window.innerHeight;
          // 黄金分割点序列，铺得比较均匀，不会老在一个地方打转
          self._i = (self._i + 1) % 8;
          var k = (self._i * 0.6180339887) % 1;
          var x = w * (0.18 + 0.64 * k);
          var y = h * (0.35 + 0.5 * ((self._i * 0.381966) % 1));
          G.move(x, y);
        });
      },
      off: function (G) { if (this._t) { this._t(); this._t = null; } }
    },
    {
      id: 'corner', type: 'toggle', label: '来回扫射', desc: '指针在画面中间左右横扫，适合清正面压过来的怪',
      on: function (G) {
        var self = this, dir = 1, x = 0.2;
        this._t2 = G.every(60, function () {
          var s = G.size();
          var w = s.w || window.innerWidth, h = s.h || window.innerHeight;
          x += 0.012 * dir;
          if (x > 0.85) dir = -1;
          if (x < 0.15) dir = 1;
          G.move(w * x, h * 0.55);
        });
      },
      off: function (G) { if (this._t2) { this._t2(); this._t2 = null; } }
    },
    {
      id: 'space', type: 'toggle', label: '空格连点', desc: '每 0.3 秒按一次空格（原版空格是推进波次/确认）',
      on: function (G) { this._t3 = G.every(300, function () { G.tap('Space', 40); }); },
      off: function (G) { if (this._t3) { this._t3(); this._t3 = null; } }
    },
    {
      id: 'slow', type: 'toggle', label: '慢动作', desc: '0.5× 流速，慢慢点',
      on: function (G) { G.speed(0.5); },
      off: function (G) { G.speed(1); }
    },
    {
      id: 'start', type: 'button', label: '点一下画面（开始 / 继续）', desc: '标题与结束画面点一下就行',
      run: function (G) { var s = G.size(); G.click((s.w || 800) / 2, (s.h || 450) / 2); }
    }
  ]
});
