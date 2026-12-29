/* 太空抱抱 Space Huggers —— 专用修改器
 * 真实全局：players[0]、playerLives、level、totalKills
 */
GM.define('spacehuggers', {
  note: '直接改全局 playerLives 与 players[0]。',
  items: [
    {
      id: 'lives', type: 'slider', label: '命数', min: 1, max: 99, step: 1, value: 9,
      apply: function (v, G) { G.sticky('lives', 'if(typeof playerLives!=="undefined")playerLives=' + v + ';'); }
    },
    {
      id: 'god', type: 'toggle', label: '免死模式', desc: '把 players[0].isDead 一直复位',
      on: function (G) {
        this._t = G.every(100, function () {
          G.ev('if(typeof players!=="undefined"&&players[0]){players[0].isDead=0;players[0].deadTimer=0;}');
        });
      },
      off: function (G) { if (this._t) { this._t(); this._t = null; } }
    },
    {
      id: 'auto', type: 'toggle', label: '自动开火', desc: '按住空格，持续射击',
      on: function (G) {
        this._t = G.every(this.ms || 90, function () { G.key('Space', true); });
      },
      off: function (G) { if (this._t) { this._t(); this._t = null; } G.key('Space', false); }
    },
    {
      id: 'autoMs', type: 'slider', label: '自动开火间隔(ms)', min: 40, max: 400, step: 10, value: 90,
      apply: function (v, G) { G.sticky('noop', '0'); this.ms = v; }
    },
    {
      id: 'revive', type: 'button', label: '立刻复活', desc: '把玩家从死亡状态拉起来',
      run: function (G) {
        G.ev('if(typeof players!=="undefined"&&players[0]){players[0].isDead=0;players[0].deadTimer=0;}');
        G.log('已复活');
      }
    },
    {
      id: 'slow', type: 'toggle', label: '子弹时间', desc: '0.4× 流速',
      on: function (G) { G.speed(0.4); },
      off: function (G) { G.speed(1); }
    }
  ]
});
