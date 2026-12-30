/* Spectral Horn —— 专用修改器（单文件，内部状态不可达 → 输入自动化 + 时间控制） */
GM.define('spectral-horn', {
  note: '原版是压缩单文件，内部对象摸不到；这里提供流速与自动化辅助。',
  ms: 180,
  items: [
    { id: 'slow', type: 'toggle', label: '慢动作', desc: '0.5× 流速，躲弹幕更从容',
      on: function (G) { G.speed(0.5); }, off: function (G) { G.speed(1); } },
    { id: 'freeze', type: 'toggle', label: '暂停画面', desc: '冻结时间（可用来慢慢看局势）',
      on: function (G) { G.pause(true); }, off: function (G) { G.pause(false); } },
    { id: 'interval', type: 'slider', label: '自动开火间隔(ms)', min: 60, max: 600, step: 10, value: 180,
      desc: '两次按键之间隔多久',
      apply: function (v) { GM.defs['spectral-horn'].ms = v; }, applyNow: false },
    { id: 'auto', type: 'toggle', label: '自动开火', desc: '按上面间隔连续按空格',
      on: function (G) {
        var d = this;
        this._t = G.every(30, function () {
          var now = Date.now();
          if (now - (d._last || 0) < (d.ms || 180)) return;
          d._last = now; G.tap('Space', 30);
        });
      },
      off: function (G) { if (this._t) { this._t(); this._t = null; } } },
    { id: 'center', type: 'button', label: '点一下画面中心', desc: '过开始/继续提示',
      run: function (G) { var s = G.size(); G.click(s.w / 2, s.h / 2); G.log('已点击'); } }
  ]
});
