/* Troll Adventure —— 专用修改器（game 对象可读写） */
GM.define('troll-adventure', {
  note: '直接调用游戏自己的 loadLevel() 跳关，并把死亡计数清零。',
  items: [
    {
      id: 'skip', type: 'button', label: '跳过本关 →', desc: 'game.loadLevel(当前 + 1)',
      run: function (G) {
        var lv = G.ev('(function(){try{var n=(game.currentLevel||0)+1;game.loadLevel(n);return n;}catch(e){return e.message}})()');
        G.log('已跳到第 ' + lv + ' 关');
      }
    },
    {
      id: 'back', type: 'button', label: '← 上一关', desc: 'game.loadLevel(当前 - 1)',
      run: function (G) { G.ev('(function(){try{game.loadLevel(Math.max(0,(game.currentLevel||0)-1));}catch(e){}})()'); }
    },
    {
      id: 'death', type: 'button', label: '死亡计数清零', desc: '把本关死亡数抹掉',
      run: function (G) { G.ev('(function(){try{game.levelDeaths=0;}catch(e){}})()'); G.log('已清零'); }
    },
    {
      id: 'slow', type: 'toggle', label: '慢速闯关', desc: '0.6× 流速',
      on: function (G) { G.speed(0.6); },
      off: function (G) { G.speed(1); }
    }
  ]
});
