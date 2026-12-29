/* Backstabber Hero —— 专用修改器
 * 游戏每帧把状态塞进 window.s（Object.assign 累加），里面有：
 *   s.level / s.player / s.enemies / s.gameOver / s.tick
 * 能读到 s.player 就说明已经进关卡了；没进关卡时条目会安全跳过。
 */
(function () {
  var T = { stab: [], god: [] };
  var D = { ms: 200 };

  function G() { return GM.G; }
  function ev(code) { var g = G(); return g ? g.ev(code) : undefined; }

  GM.define('backstabber-hero', {
    note: '接上了游戏的 window.s（关卡/玩家/敌人/死亡标记）；没进关卡前这些条目会安全跳过。',
    items: [
      {
        id: 'god', type: 'toggle', label: '不死', desc: '每 0.2 秒把死亡标记清掉',
        on: function () { T.god.push(G().every(200, function () { ev('if(window.s)window.s.gameOver=false'); })); },
        off: function () { while (T.god.length) { try { T.god.pop()(); } catch (e) {} } }
      },
      {
        id: 'clearenemies', type: 'button', label: '清空当前敌群', desc: 's.enemies 清 0（会直接进下一波）',
        run: function () {
          var n = ev('(function(){if(!window.s||!window.s.enemies)return -1;var n=window.s.enemies.length;window.s.enemies.length=0;return n})()');
          G().log(n >= 0 ? ('清掉 ' + n + ' 个') : '还没进关卡');
        }
      },
      {
        id: 'stab', type: 'toggle', label: '自动捅', desc: '按下面的间隔替你按 Z（捅后背）',
        on: function () {
          T.stab.push(G().every(60, function () {
            var now = Date.now();
            if (now - (D.last || 0) < D.ms) return;
            D.last = now;
            G().tap('KeyZ', 60);
          }));
        },
        off: function () { while (T.stab.length) { try { T.stab.pop()(); } catch (e) {} } }
      },
      {
        id: 'ms', type: 'slider', label: '自动捅间隔', min: 80, max: 900, step: 20, value: 200, unit: ' ms',
        applyNow: false, apply: function (v) { D.ms = v; }
      },
      {
        id: 'state', type: 'button', label: '看一眼状态', desc: '读 s.tick / s.gameOver / 敌人数',
        run: function () {
          var r = ev('(function(){if(!window.s)return "no-s";var s=window.s;' +
            'return "tick "+(s.tick|0)+" · 敌人 "+((s.enemies&&s.enemies.length)||0)+" · 死亡 "+(!!s.gameOver)})()');
          G().log(r || '还没进关卡');
        }
      }
    ]
  });
})();
