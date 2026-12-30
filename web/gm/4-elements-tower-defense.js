/* 四元素塔防 4 Elements Tower Defense —— 专用修改器
 * 原版是 2014 年的 DOM 塔防，脚本没有包在 IIFE 里，顶层 var 全是 window 上的真对象：
 *   Human   { ley:{e,a,f,w} 四种元素存量, rate:{...} 每秒再生 }
 *   creeps  场上敌人数组（每个有 health / damage / speed）
 *   buildList 已建的塔数组（每个有 damage / health / cool）
 *   attackTime 距离下一波的毫秒数
 * 直接写字段，滑动条改的数值马上在游戏里生效（sticky 会持续补，重开也还在）。
 */
GM.define('4-elements-tower-defense', {
  note: '直接改 Human 的元素存量、敌人血量、塔的伤害与波次间隔。数值每 0.7 秒补一遍，重开也有效。',
  items: [
    {
      id: 'ley', type: 'slider', label: '元素存量补给', min: 100, max: 3000, step: 100, value: 600,
      apply: function (v, G) {
        G.sticky('ley', 'if(typeof Human!=="undefined"&&Human&&Human.ley){Human.ley.e=' + v +
          ';Human.ley.a=' + v + ';Human.ley.f=' + v + ';Human.ley.w=' + v + ';}');
      }
    },
    {
      id: 'rate', type: 'slider', label: '元素再生速度', min: 1, max: 40, step: 1, value: 4,
      desc: '单位：每秒 +N（原版 1）',
      apply: function (v, G) {
        var r = v / 1000;
        G.sticky('rate', 'if(typeof Human!=="undefined"&&Human&&Human.rate){Human.rate.e=' + r +
          ';Human.rate.a=' + r + ';Human.rate.f=' + r + ';Human.rate.w=' + r + ';}');
      }
    },
    {
      id: 'ehl', type: 'slider', label: '敌人血量', min: 10, max: 200, step: 10, value: 100,
      apply: function (v, G) {
        G.sticky('ehl', 'if(typeof creeps!=="undefined"&&creeps){for(var ci=0;ci<creeps.length;ci++)creeps[ci].health=' + v + ';}');
      }
    },
    {
      id: 'dmg', type: 'slider', label: '塔的伤害', min: 5, max: 200, step: 5, value: 20,
      apply: function (v, G) {
        G.sticky('dmg', 'if(typeof buildList!=="undefined"&&buildList){for(var bi=0;bi<buildList.length;bi++){if(buildList[bi].ley!=="t")buildList[bi].damage=' + v + ';}}');
      }
    },
    {
      id: 'wave', type: 'slider', label: '波次间隔', min: 1, max: 20, step: 1, value: 7,
      desc: '单位：秒。下一次判定在 0.7 秒内生效',
      apply: function (v, G) {
        G.sticky('wave', 'if(typeof attackTime!=="undefined"&&attackTime>' + (v * 1000) + '){attackTime=' + (v * 1000) + ';}');
      }
    },
    {
      id: 'now', type: 'button', label: '立刻开下一波', desc: '不用等倒计时',
      run: function (G) { G.ev('if(typeof attackTime!=="undefined")attackTime=0;'); }
    },
    {
      id: 'slow', type: 'toggle', label: '慢动作', desc: '0.6× 流速，慢慢布防',
      on: function (G) { G.speed(0.6); },
      off: function (G) { G.speed(1); }
    }
  ]
});
