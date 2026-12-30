/* 彩虹骑士 Rainbow Knight —— 专用修改器
 * 原版是单文件脚本，顶层 const P（玩家）/ K（按键表）/ mode（界面状态）都不在 window 上；
 * 于是用 games.json 的 patch 在 keyup 监听注册处挂了一个 window.__RK 句柄：
 *   __RK.P     玩家对象：hp / mx（上限）/ dmg / sp（速度）/ at（攻击冷却）/ im（无敌帧）/ bag 材料
 *   __RK.mode  界面状态，1 = 游戏中，4 = 背包/升级菜单
 */
GM.define('rainbow-knight', {
  note: '血量、攻击力、材料、冷却改的都是 P 上的真字段（每 0.7 秒补一次，被打掉会立刻补回）。',
  items: [
    {
      id: 'hp', type: 'slider', label: '血量保底', min: 1, max: 5, step: 1, value: 5,
      apply: function (v, G) {
        G.sticky('hp', 'if(window.__RK&&__RK.P&&__RK.P.hp<' + v + ')__RK.P.hp=' + v + ',__RK.P.mx=Math.max(__RK.P.mx,' + v + ');');
      }
    },
    {
      id: 'dmg', type: 'slider', label: '攻击力', min: 1, max: 5, step: 1, value: 2,
      apply: function (v, G) {
        G.sticky('dmg', 'if(window.__RK&&__RK.P)__RK.P.dmg=' + v + ';');
      }
    },
    {
      id: 'bag', type: 'slider', label: '材料各送', min: 0, max: 9, step: 1, value: 0,
      apply: function (v, G) {
        G.sticky('bag', 'if(window.__RK&&__RK.P&&__RK.P.bag){var b=__RK.P.bag;b.w=' + v + ',b.o=' + v + ',b.p=' + v + ',b.e=' + v + ';}');
      }
    },
    {
      id: 'cool', type: 'toggle', label: '零冷却', desc: '把攻击冷却 at 一直压成 0，按住就能连砍',
      on: function (G) { G.sticky('cool', 'if(window.__RK&&__RK.P)__RK.P.at=0;'); },
      off: function (G) {}
    },
    {
      id: 'god', type: 'toggle', label: '无敌', desc: '把无敌帧 im 顶到 9999',
      on: function (G) { G.sticky('god', 'if(window.__RK&&__RK.P)__RK.P.im=9999;'); },
      off: function (G) { G.ev('if(window.__RK&&__RK.P)__RK.P.im=0;'); }
    }
  ]
});
