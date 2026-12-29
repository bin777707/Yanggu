/* 2048 —— 专用修改器（通过 boot 钩子抓到了游戏实例 __Y_GM.gm） */
GM.define('2048', {
  note: '用 GameManager 实例直接改棋盘：加分数、造方块、关掉随机生成。',
  items: [
    {
      id: 'score', type: 'button', label: '分数 +10000', desc: '直接改 score 并刷新显示',
      run: function (G) {
        var v = G.ev('(function(){var g=window.__Y_GM&&window.__Y_GM.gm;if(!g)return "no";g.score=(g.score||0)+10000;g.actuator.updateScore(g.score);return g.score;})()');
        G.log('当前分数：' + v);
      }
    },
    {
      id: 'block', type: 'button', label: '造一个 1024 方块', desc: '塞进棋盘最空的格子',
      run: function (G) {
        var v = G.ev('(function(){try{var g=window.__Y_GM.gm;for(var y=0;y<4;y++)for(var x=0;x<4;x++){if(!g.grid.cells[y][x]){g.grid.insertTile(new Tile({x:x,y:y},1024));g.actuator.actuate(g.grid);return "ok";}}return "满";}catch(e){return e.message}})()');
        G.log('结果：' + v);
      }
    },
    {
      id: 'norand', type: 'toggle', label: '不生成新方块', desc: '关掉 addRandomTile，棋盘只少不多',
      on: function (G) {
        G.ev('(function(){var g=window.__Y_GM.gm;if(g&&!g.__origAdd){g.__origAdd=g.addRandomTile;g.addRandomTile=function(){};}})()');
      },
      off: function (G) {
        G.ev('(function(){var g=window.__Y_GM.gm;if(g&&g.__origAdd){g.addRandomTile=g.__origAdd;delete g.__origAdd;}})()');
      }
    },
    {
      id: 'big', type: 'button', label: '棋盘整体升一级', desc: '所有方块数值 ×2（爽一把用）',
      run: function (G) {
        G.ev('(function(){try{var g=window.__Y_GM.gm;for(var y=0;y<4;y++)for(var x=0;x<4;x++){var t=g.grid.cells[y][x];if(t)t.value*=2;}g.actuator.actuate(g.grid);return 1;}catch(e){return 0}})()');
        G.log('已升级');
      }
    }
  ]
});
