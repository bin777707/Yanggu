/* 30s Shooter —— 专用修改器（真实数值）
 * 这个游戏的 `CONFIG` / `game` / `player` / `enemies` / `enemyBullets` / `boss` / `upgrades`
 * 都声明在顶层，直接可读写：
 *   game.coins       金币
 *   game.timeLeft    本关剩余秒数（倒计时到 0 就结束）
 *   player.hp        战机血量（初始 3，撞一次 -1）
 *   player.x         横向位置（20~460，触屏拖动用的就是它）
 *   upgrades.multi   每次开火发几颗子弹
 *   enemies[]        敌人（都有 hp 字段）
 */
(function () {
  var T = { god: [], dodge: [] };
  var D = { dodgeStep: 90 };
  function G() { return GM.G; }
  function ev(code) { var g = G(); return g ? g.ev(code) : undefined; }

  var dodgeExpr =
    '(function(){' +
    'if(typeof player==="undefined"||typeof enemyBullets==="undefined")return 0;' +
    'var bd=1e18,b=null;' +
    'for(var i=0;i<enemyBullets.length;i++){var u=enemyBullets[i];' +
    'if(u.y>player.y+10)continue;' +
    'var dx=u.x-player.x,dy=u.y-player.y,d=dx*dx+dy*dy;if(d<bd){bd=d;b=u}}' +
    'if(!b)return 0;' +
    'var step=' + D.dodgeStep + ';' +
    'player.x += b.x>player.x ? -step : step;' +
    'player.x = Math.max(20,Math.min(460,player.x));' +
    'return 1})()';

  GM.define('30s-shooter', {
    note: '金币、关卡倒计时、血量、多发弹数都能直接改；另有自动闪避帮你躲弹幕。',
    items: [
      {
        id: 'coins', type: 'slider', label: '金币', min: 0, max: 9999, step: 1, value: 0,
        desc: 'game.coins，商店升级要用的钱',
        applyNow: false,
        apply: function (v) { ev('if(typeof game!=="undefined")game.coins=' + v); }
      },
      {
        id: 'time', type: 'slider', label: '本关剩余时间', min: 5, max: 300, step: 5, value: 30, unit: ' 秒',
        desc: 'game.timeLeft，撑满 30 秒就过一关',
        apply: function (v) {
          var code = 'if(typeof game!=="undefined")game.timeLeft=' + v;
          ev(code);
          G().sticky('s30_time', code);
        }
      },
      {
        id: 'hp', type: 'slider', label: '战机血量', min: 1, max: 60, step: 1, value: 3, unit: ' 点',
        desc: 'player.hp，撞一次掉 1 点',
        apply: function (v) {
          var code = 'if(typeof player!=="undefined")player.hp=' + v;
          ev(code);
          G().sticky('s30_hp', code);
        }
      },
      {
        id: 'god', type: 'toggle', label: '不掉血', desc: '每 0.3 秒把血量顶回去',
        on: function () { T.god.push(G().every(300, function () { ev('if(typeof player!=="undefined")player.hp=Math.max(player.hp,3)'); })); },
        off: function () { while (T.god.length) { try { T.god.pop()(); } catch (e) {} } }
      },
      {
        id: 'multi', type: 'slider', label: '每次开火发弹数', min: 1, max: 8, step: 1, value: 1, unit: ' 颗',
        desc: 'upgrades.multi',
        apply: function (v) {
          var code = 'if(typeof upgrades!=="undefined")upgrades.multi=' + v;
          ev(code);
          G().sticky('s30_multi', code);
        }
      },
      {
        id: 'dodge', type: 'toggle', label: '自动闪避', desc: '每 0.1 秒朝最近的敌弹反方向挪一下',
        on: function () { T.dodge.push(G().every(100, function () { ev(dodgeExpr); })); },
        off: function () { while (T.dodge.length) { try { T.dodge.pop()(); } catch (e) {} } }
      },
      {
        id: 'dodgeStep', type: 'slider', label: '闪避幅度', min: 30, max: 200, step: 10, value: 90, unit: ' px',
        desc: '每次躲开挪多少像素',
        applyNow: false,
        apply: function (v) { D.dodgeStep = v; }
      },
      {
        id: 'clear', type: 'button', label: '清光敌人', desc: '场上敌人直接清空，Boss 血量归零',
        run: function () {
          ev('(function(){if(typeof enemies==="undefined")return 0;var n=enemies.length;' +
            'enemies.length=0;' +
            'if(typeof boss!=="undefined"&&boss)boss.hp=0;' +
            'if(typeof enemyBullets!=="undefined")enemyBullets.length=0;return n})()');
          G().log('已清场');
        }
      },
      {
        id: 'start', type: 'button', label: '开始 / 重开本关', desc: '等价于点菜单里的关卡按钮',
        run: function () {
          var ok = ev('(function(){if(typeof startStage!=="function")return 0;' +
            'var s=(typeof game!=="undefined"&&game.currentStage)||1;startStage(s);return s})()');
          G().log(ok ? ('已进入第 ' + ok + ' 关') : '还没进过菜单，先点关卡按钮');
        }
      }
    ]
  });
})();
