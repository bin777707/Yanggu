/* 环径突袭 Radius Raid —— 专用修改器
 * 真实全局：$.hero{life,weapon{fireRate,spread,count,bullet{damage,speed}}}、$.level.kills*、$.enemies[]
 * 数值都用滑杆直接写进这些对象，并用 sticky 每 0.7 秒补一次，升级换枪也不会丢。
 */
GM.define('radius-raid', {
  note: '数值是直接写进游戏里的 hero/weapon 对象，画面上立刻生效。',
  items: [
    {
      id: 'life', type: 'slider', label: '生命值', min: 1, max: 99, step: 1, value: 3,
      apply: function (v, G) { G.sticky('life', 'if(typeof $!=="undefined"&&$.hero)$.hero.life=' + v + ';'); }
    },
    {
      id: 'dmg', type: 'slider', label: '子弹伤害', min: 1, max: 99, step: 1, value: 1,
      apply: function (v, G) {
        G.sticky('dmg', 'if(typeof $!=="undefined"&&$.hero&&$.hero.weapon){$.hero.weapon.bullet.damage=' + v + ';}');
      }
    },
    {
      id: 'rate', type: 'slider', label: '射速（越小越快）', min: 1, max: 20, step: 1, value: 5,
      apply: function (v, G) {
        G.sticky('rate', 'if(typeof $!=="undefined"&&$.hero&&$.hero.weapon){$.hero.weapon.fireRate=' + v + ';$.hero.weapon.fireRateTick=' + v + ';}');
      }
    },
    {
      id: 'count', type: 'slider', label: '弹道数', min: 1, max: 9, step: 1, value: 1,
      apply: function (v, G) {
        G.sticky('count', 'if(typeof $!=="undefined"&&$.hero&&$.hero.weapon){$.hero.weapon.count=' + v + ';}');
      }
    },
    {
      id: 'bspeed', type: 'slider', label: '子弹速度', min: 5, max: 40, step: 1, value: 10,
      apply: function (v, G) {
        G.sticky('bspeed', 'if(typeof $!=="undefined"&&$.hero&&$.hero.weapon){$.hero.weapon.bullet.speed=' + v + ';}');
      }
    },
    {
      id: 'spread', type: 'slider', label: '弹道散布', min: 0, max: 1.5, step: 0.05, value: 0.3,
      apply: function (v, G) {
        G.sticky('spread', 'if(typeof $!=="undefined"&&$.hero&&$.hero.weapon){$.hero.weapon.spread=' + v + ';}');
      }
    },
    {
      id: 'god', type: 'toggle', label: '无限生命（锁满）', desc: '把 life 一直顶在上限',
      on: function (G) {
        this._t = G.every(120, function () { G.ev('if(typeof $!=="undefined"&&$.hero)$.hero.life=99;'); });
      },
      off: function (G) { if (this._t) { this._t(); this._t = null; } }
    },
    {
      id: 'kill', type: 'button', label: '清空全场敌人', desc: '把现存敌人血量清零',
      run: function (G) {
        var n = G.ev('(function(){try{var c=0;for(var i=0;i<$.enemies.length;i++){var e=$.enemies[i];if(e&&e.life!==undefined){e.life=0;c++;}}return c;}catch(e){return -1}})()');
        G.log(n >= 0 ? ('清掉了 ' + n + ' 个敌人') : '没抓到敌人列表');
      }
    },
    {
      id: 'slow', type: 'toggle', label: '子弹时间', desc: '弹幕变慢，好躲',
      on: function (G) { G.speed(0.45); },
      off: function (G) { G.speed(1); }
    }
  ]
});
