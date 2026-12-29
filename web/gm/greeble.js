/* Greeble —— 专用修改器（player 全局可读写） */
GM.define('greeble', {
  note: '直接改 player 的物理参数：低重力、超速、零冷却连射。',
  items: [
    {
      id: 'moon', type: 'toggle', label: '月球重力', desc: '重力减半，跳得更高',
      on: function (G) {
        this._g = G.ev('(typeof player!=="undefined")?player.gravity:undefined');
        G.ev('if(typeof player!=="undefined")player.gravity=(player.gravity||1)*0.5');
      },
      off: function (G) {
        if (typeof this._g === 'number') G.ev('if(typeof player!=="undefined")player.gravity=' + this._g);
      }
    },
    {
      id: 'fast', type: 'toggle', label: '加速移动', desc: '横向速度 ×1.8',
      on: function (G) {
        this._s = G.ev('(typeof player!=="undefined")?player.xspeed:undefined');
        G.ev('if(typeof player!=="undefined")player.xspeed=(player.xspeed||1)*1.8');
      },
      off: function (G) {
        if (typeof this._s === 'number') G.ev('if(typeof player!=="undefined")player.xspeed=' + this._s);
      }
    },
    {
      id: 'rapid', type: 'toggle', label: '零冷却速射', desc: '持续把 gunCooldown 清零',
      on: function (G) { this._t = G.every(60, function () { G.ev('if(typeof player!=="undefined")player.gunCooldown=0'); }); },
      off: function (G) { if (this._t) { this._t(); this._t = null; } }
    },
    {
      id: 'slow', type: 'toggle', label: '慢动作', desc: '0.5× 流速',
      on: function (G) { G.speed(0.5); },
      off: function (G) { G.speed(1); }
    }
  ]
});
