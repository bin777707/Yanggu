/* Bounce Back —— 专用修改器（源码可读） */
GM.define('bounceback', {
  note: '直接改 player 的生命与速度参数；关卡对象在 gameObjects 里。',
  items: [
    {
      id: 'god', type: 'toggle', label: '无限回血', desc: '把生命值持续顶到上限',
      on: function (G) {
        this._t = G.every(200, function () {
          G.ev('if(typeof player!=="undefined"&&player){player.IsDead=0;if(player.health!==undefined){player.health=player.healthMax||100;}}');
        });
      },
      off: function (G) { if (this._t) { this._t(); this._t = null; } }
    },
    {
      id: 'slide', type: 'toggle', label: '低重力（跳得又高又远）', desc: '把 player.gravity 调小',
      on: function (G) {
        this._old = G.ev('(typeof player!=="undefined"&&player)?player.gravity:undefined');
        G.ev('if(typeof player!=="undefined"&&player){player.gravity=(player.gravity||1)*0.55;}');
      },
      off: function (G) {
        G.ev('if(typeof player!=="undefined"&&player&&' + (typeof this._old === 'number' ? this._old : 1) + '){player.gravity=' + (typeof this._old === 'number' ? this._old : 1) + ';}');
      }
    },
    {
      id: 'slow', type: 'toggle', label: '慢速闯关', desc: '0.5× 流速，狭缝更好钻',
      on: function (G) { G.speed(0.5); },
      off: function (G) { G.speed(1); }
    },
    {
      id: 'kill', type: 'button', label: '清掉本关敌人', desc: '把敌人对象的生命清零',
      run: function (G) {
        var n = G.ev('(function(){var n=0;if(typeof gameObjects==="undefined")return 0;for(var i=0;i<gameObjects.length;i++){var o=gameObjects[i];if(o&&o.health!==undefined){o.health=0;n++;}}return n;})()');
        G.log('已处理 ' + (n || 0) + ' 个目标');
      }
    }
  ]
});
