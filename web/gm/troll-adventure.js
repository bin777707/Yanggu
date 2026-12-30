/* 巨魔冒险 Troll Adventure —— 专用修改器
 * 真实全局：game{currentLevel, levelDeaths, loadLevel(), state}
 */
GM.define('troll-adventure', {
  note: '关卡与死亡数都是 game 对象上的真实字段。',
  items: [
    {
      id: 'lv', type: 'slider', label: '跳到第几关', min: 1, max: 20, step: 1, value: 1,
      apply: function (v, G) {
        G.sticky('lv', 'if(typeof game!=="undefined"&&game.loadLevel)game.loadLevel(' + (v - 1) + ');');
      }
    },
    {
      id: 'deaths', type: 'slider', label: '死亡计数', min: 0, max: 999, step: 1, value: 0,
      apply: function (v, G) { G.sticky('deaths', 'if(typeof game!=="undefined")game.levelDeaths=' + v + ';'); }
    },
    {
      id: 'next', type: 'button', label: '下一关', desc: '直接跳下一关',
      run: function (G) {
        var r = G.ev('(function(){try{var n=(game.currentLevel||0)+1;game.loadLevel(n);return n;}catch(e){return -1}})()');
        G.log(r >= 0 ? ('已跳到第 ' + (r + 1) + ' 关') : '跳关失败');
      }
    },
    {
      id: 'slow', type: 'toggle', label: '慢动作', desc: '0.5× 流速',
      on: function (G) { G.speed(0.5); },
      off: function (G) { G.speed(1); }
    }
  ]
});
