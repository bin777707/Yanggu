/* 反重力忍者 Reverse Gravity Ninja —— 专用修改器
 * 原版整段包在一个 IIFE 里，只在 gameLoop 里挂了一个 window.__RGN 句柄（见 games.json 的 patch）：
 *   __RGN.player  玩家对象（vx / vy / onGround）   __RGN.enemies  敌人数组
 *   __RGN.gravity 重力方向 1 向下 / -1 向上（getter + setter，读和写都落到原变量）
 */
GM.define('reverse-gravity-ninja', {
  note: '已把 player / enemies / gravity 通过 __RGN 暴露出来，下面几条改的都是真值；翻转节奏是按键自动化。',
  items: [
    {
      id: 'clear', type: 'button', label: '清空全场敌人', desc: '直接把 enemies 数组清空',
      run: function (G) {
        G.ev('if(window.__RGN&&__RGN.enemies)__RGN.enemies.length=0;');
      }
    },
    {
      id: 'grav', type: 'toggle', label: '重力锁向上', desc: '把 gravity 设成 -1，一直倒挂在天花板',
      on: function (G) { G.sticky('grav', 'if(window.__RGN)__RGN.gravity=-1;'); },
      off: function (G) { G.ev('if(window.__RGN)__RGN.gravity=1;'); }
    },
    {
      id: 'float', type: 'toggle', label: '悬空不落', desc: '每帧把 vy 清零，卡在半空',
      on: function (G) {
        if (this._l) this._l();
        this._l = G.loop(function () { G.ev('if(window.__RGN&&__RGN.player)__RGN.player.vy=0;'); });
      },
      off: function (G) { if (this._l) { this._l(); this._l = null; } }
    },
    {
      id: 'auto', type: 'slider', label: '自动翻转间隔', min: 600, max: 3000, step: 100, value: 1400,
      unit: 'ms',
      apply: function (v, G) {
        if (this._t) { this._t(); this._t = null; }
        var flip = false;
        this._t = G.every(v, function () {
          flip = !flip;
          G.tap(flip ? 'ArrowUp' : 'ArrowDown', 60);
        });
      }
    },
    {
      id: 'run', type: 'toggle', label: '自动向前跑', desc: '按住 →，你只管翻重力',
      on: function (G) { G.key('ArrowRight', true); },
      off: function (G) { G.key('ArrowRight', false); }
    }
  ]
});
