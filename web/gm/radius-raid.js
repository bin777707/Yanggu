/* Radius Raid —— 专用修改器（源码可读，直接改内部数值） */
GM.define('radius-raid', {
  note: '直接读写游戏内部对象 $.hero / $.level / $.enemies。',
  items: [
    {
      id: 'god', type: 'toggle', label: '无限生命', desc: '把英雄生命锁在 999',
      on: function (G) {
        this._t = G.every(200, function () {
          G.ev('if(typeof $!=="undefined"&&$.hero){$.hero.life=999;}');
        });
      },
      off: function (G) { if (this._t) { this._t(); this._t = null; } G.ev('if(typeof $!=="undefined"&&$.hero){$.hero.life=100;}'); }
    },
    {
      id: 'lvl', type: 'toggle', label: '无限升级', desc: '每 0.5 秒直接把经验打满，等级一路飙升',
      on: function (G) {
        this._t2 = G.every(500, function () {
          G.ev('if(typeof $!=="undefined"&&$.level){$.level.kills=$.level.killsToLevel;}');
        });
      },
      off: function (G) { if (this._t2) { this._t2(); this._t2 = null; } }
    },
    {
      id: 'nuke', type: 'button', label: '清空全场敌人', desc: '让屏幕上所有敌人当场消失（拿到经验）',
      run: function (G) {
        var n = G.ev('(function(){var n=0;if(typeof $!=="undefined"&&$.enemies){for(var i=0;i<$.enemies.length;i++){var e=$.enemies[i];if(e&&e.life!==undefined){e.life=0;n++;}}}return n;})()');
        G.log('已清掉 ' + (n || 0) + ' 个敌人');
      }
    },
    {
      id: 'weapon', type: 'slider', label: '武器等级', min: 0, max: 20, step: 1, value: 5,
      desc: '直接改 $.hero.weapon',
      apply: function (v, G) {
        G.ev('if(typeof $!=="undefined"&&$.hero){$.hero.weapon=' + (v | 0) + ';}');
      }
    }
  ]
});
