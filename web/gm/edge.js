/* Edge Not Found —— 专用修改器（源码可读：level / loadLevel / boxes / undoStack） */
GM.define('edge', {
  note: '直接调用游戏自己的 loadLevel() 跳关，或把箱子/玩家搬到想要的位置。',
  items: [
    {
      id: 'lv', type: 'slider', label: '跳到第几关', min: 1, max: 40, step: 1, value: 1,
      apply: function (v, G) {
        G.sticky('lv', 'if(typeof loadLevel==="function"&&typeof levels!=="undefined")loadLevel(Math.min(' + (v - 1) + ',levels.length-1));');
      }
    },
    {
      id: 'skip', type: 'button', label: '跳过本关 →', desc: 'level += 1 并载入',
      run: function (G) {
        G.ev('loadLevel(Math.min(level+1, (levels?levels.length-1:level)))');
        G.log('已跳到第 ' + (G.ev('level') + 1) + ' 关');
      }
    },
    {
      id: 'back', type: 'button', label: '← 退回上一关', desc: 'level -= 1 并载入',
      run: function (G) { G.ev('loadLevel(Math.max(level-1,0))'); }
    },
    {
      id: 'undo', type: 'toggle', label: '免死撤销', desc: '开箱后能无限撤销（原版推进就没了）',
      on: function (G) {
        this._t = G.every(500, function () { G.ev('if(typeof undoStack!=="undefined"&&undoStack.length>60)undoStack.length=60;'); });
      },
      off: function (G) { if (this._t) { this._t(); this._t = null; } }
    },
    {
      id: 'slow', type: 'toggle', label: '慢动作思考', desc: '0.5× 流速，推箱子不再手滑',
      on: function (G) { G.speed(0.5); },
      off: function (G) { G.speed(1); }
    }
  ]
});
