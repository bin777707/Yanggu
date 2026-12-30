/* 塔防 13 Tower Defense 13 —— 专用修改器
 * 原版是 2012 年的单文件塔防，整段包在 IIFE 里；在 HUD 刷新函数 ge() 里挂了 window.__TD：
 *   __TD.gold 金币（getter / setter 直接读写原变量 Mt）
 * 界面上的下一波、重开按钮都是真 DOM 按钮（#nextWave / #startGame），这里替玩家点。
 */
GM.define('tower-defense-13', {
  note: '金币通过 __TD.gold 直接写回原变量，花掉会立刻补满；下一波和重开是替你点界面按钮。',
  items: [
    {
      id: 'gold', type: 'slider', label: '金币保底', min: 100, max: 9999, step: 100, value: 1200,
      apply: function (v, G) {
        G.sticky('gold', 'if(window.__TD&&__TD.gold<' + v + '&&__TD.gold>=0)__TD.gold=' + v + ';');
      }
    },
    {
      id: 'next', type: 'button', label: '马上开下一波', desc: '等同于点界面上的下一波',
      run: function (G) { G.ev('var b=document.getElementById("nextWave");if(b)b.click();'); }
    },
    {
      id: 'restart', type: 'button', label: '重新开始', desc: '点界面上的重新开始',
      run: function (G) { G.ev('var b=document.getElementById("startGame");if(b)b.click();'); }
    }
  ]
});
