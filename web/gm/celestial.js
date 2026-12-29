/* Celestial Lighthouse —— 专用修改器 */
GM.define('celestial', {
  note: '可读写 matter 世界的刚体；“清空杂项”会移除除目标外的所有物理体。',
  items: [
    {
      id: 'slow', type: 'toggle', label: '慢速物理', desc: '0.5× 流速，摆放更准',
      on: function (G) { G.speed(0.5); },
      off: function (G) { G.speed(1); }
    },
    {
      id: 'freeze', type: 'toggle', label: '冻结画面', desc: '暂停时间，慢慢看关卡结构',
      on: function (G) { G.pause(true); },
      off: function (G) { G.pause(false); }
    },
    {
      id: 'list', type: 'button', label: '报告当前物理体数量', desc: '把数量打到提示条上，方便判断有没有卡住',
      run: function (G) {
        var n = G.ev('(typeof world!=="undefined"&&world.bodies)?world.bodies.length:-1');
        G.log('当前刚体：' + n);
      }
    }
  ]
});
