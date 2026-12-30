/* 格里布尔 Greeble —— 专用修改器
 * 真实全局：player{gravity,xspeed,yspeed,maxYvel,gunCooldown,minedFuel,jumpCooldown}
 * 数值直接写字段，死亡重生后由 sticky 自动补回。
 */
GM.define('greeble', {
  note: '数值写进 player 对象；死亡重生后会自动补一遍，不用重调。',
  items: [
    {
      id: 'grav', type: 'slider', label: '重力', min: 0, max: 20, step: 1, value: 8,
      apply: function (v, G) { G.sticky('grav', 'if(typeof player!=="undefined"&&player)player.gravity=' + v + ';'); }
    },
    {
      id: 'xs', type: 'slider', label: '水平速度', min: 20, max: 300, step: 10, value: 80,
      apply: function (v, G) {
        G.sticky('xs', 'if(typeof player!=="undefined"&&player){player.xspeed=' + v + ';player.maxXvel=' + (v * 2) + ';}');
      }
    },
    {
      id: 'jump', type: 'slider', label: '跳跃力', min: 40, max: 300, step: 10, value: 80,
      apply: function (v, G) { G.sticky('jump', 'if(typeof player!=="undefined"&&player)player.yspeed=' + v + ';'); }
    },
    {
      id: 'fall', type: 'slider', label: '最大下落速度', min: 5, max: 60, step: 5, value: 20,
      apply: function (v, G) { G.sticky('fall', 'if(typeof player!=="undefined"&&player)player.maxYvel=' + v + ';'); }
    },
    {
      id: 'gun', type: 'slider', label: '武器冷却', min: 0, max: 30, step: 1, value: 12,
      apply: function (v, G) { G.sticky('gun', 'if(typeof player!=="undefined"&&player)player.gunCooldown=' + v + ';'); }
    },
    {
      id: 'fuel', type: 'slider', label: '喷射燃料', min: 0, max: 999, step: 1, value: 100,
      apply: function (v, G) { G.sticky('fuel', 'if(typeof player!=="undefined"&&player)player.minedFuel=' + v + ';'); }
    },
    {
      id: 'slow', type: 'toggle', label: '慢动作', desc: '0.5× 流速',
      on: function (G) { G.speed(0.5); },
      off: function (G) { G.speed(1); }
    }
  ]
});
