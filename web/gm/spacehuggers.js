/* Space Huggers —— 专用修改器 */
GM.define('spacehuggers', {
  note: '引擎全局 player 可读写：免死、自动开火、一击必杀。',
  items: [
    {
      id: 'auto', type: 'toggle', label: '自动开火', desc: '按住空格的效果，每秒连射',
      on: function (G) {
        this._t = G.every(90, function () { G.key('Space', true); });
      },
      off: function (G) { if (this._t) { this._t(); this._t = null; } G.key('Space', false); }
    },
    {
      id: 'god', type: 'toggle', label: '免死模式', desc: '持续把 player.isDead 复位，被撞也能爬回来',
      on: function (G) {
        this._t2 = G.every(100, function () {
          G.ev('if(typeof player!=="undefined"&&player){player.isDead=0;}');
        });
      },
      off: function (G) { if (this._t2) { this._t2(); this._t2 = null; } }
    },
    {
      id: 'heal', type: 'button', label: '立刻复活一次', desc: '把玩家从死亡状态拉起来',
      run: function (G) {
        G.ev('if(typeof player!=="undefined"&&player){player.isDead=0;player.deadTimer=0;}');
        G.log('已复活');
      }
    },
    {
      id: 'slow', type: 'toggle', label: '子弹时间', desc: '0.4× 流速，弹幕躲得开',
      on: function (G) { G.speed(0.4); },
      off: function (G) { G.speed(1); }
    }
  ]
});
