/* Space Huggers —— 专用修改器
 * 可读全局：players[] / playerLives / totalKills / level
 */
GM.define('spacehuggers', {
  note: '直接改全局 playerLives 与 players[0]，不用碰运气。',
  items: [
    {
      id: 'lives', type: 'toggle', label: '命数锁 99', desc: '持续把 playerLives 顶到 99',
      on: function (G) {
        this._t = G.every(250, function () {
          G.ev('if(typeof playerLives!=="undefined")playerLives=99;');
        });
      },
      off: function (G) { if (this._t) { this._t(); this._t = null; } }
    },
    {
      id: 'god', type: 'toggle', label: '免死模式', desc: '把 players[0].isDead 一直复位',
      on: function (G) {
        this._t2 = G.every(100, function () {
          G.ev('if(typeof players!=="undefined"&&players[0]){players[0].isDead=0;players[0].deadTimer=0;}');
        });
      },
      off: function (G) { if (this._t2) { this._t2(); this._t2 = null; } }
    },
    {
      id: 'auto', type: 'toggle', label: '自动开火', desc: '按住空格，持续射击',
      on: function (G) { this._t3 = G.every(90, function () { G.key('Space', true); }); },
      off: function (G) { if (this._t3) { this._t3(); this._t3 = null; } G.key('Space', false); }
    },
    {
      id: 'revive', type: 'button', label: '立刻复活', desc: '把玩家从死亡状态拉起来',
      run: function (G) {
        G.ev('if(typeof players!=="undefined"&&players[0]){players[0].isDead=0;players[0].deadTimer=0;}');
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
