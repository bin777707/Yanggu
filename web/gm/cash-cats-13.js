/* 招财猫 13 Cash Cats 13 —— 专用修改器
 * 纯 DOM 游戏（#fish / #gold / #upgrades），状态都在闭包里；
 * 能真正起作用的是：时间流速 + 直接对着 #fish 补触摸事件（等于你自己疯狂点）。
 */
GM.define('cash-cats-13', {
  note: '状态封在闭包里，这里用「时间流速 + 自动点猫」推进度，间隔可调。',
  items: [
    {
      id: 'speed', type: 'slider', label: '时间流速', min: 0.1, max: 2, step: 0.1, value: 1,
      apply: function (v, G) { G.speed(v); this._sp = v; }
    },
    {
      id: 'pause', type: 'toggle', label: '暂停时间',
      on: function (G) { G.speed(0); },
      off: function (G) { G.speed(1); }
    },
    {
      id: 'auto', type: 'toggle', label: '自动点猫', desc: '按下面的间隔持续点 #fish',
      on: function (G) {
        var ms = this.ms || 120;
        this._t = G.every(ms, function () { GM.tapFish(G); });
      },
      off: function (G) { if (this._t) { this._t(); this._t = null; } }
    },
    {
      id: 'ms', type: 'slider', label: '点击间隔(ms)', min: 30, max: 500, step: 10, value: 120,
      apply: function (v, G) {
        this.ms = v;
        /* 间隔改了就地重排定时器（开着的自动点猫立刻按新频率跑） */
        if (this._t) {
          this._t();
          this._t = G.every(v, function () { GM.tapFish(G); });
        }
      }
    },
    {
      id: 'burst', type: 'button', label: '立刻点 15 下',
      run: function (G) {
        for (var i = 0; i < 15; i++) setTimeout(function () { GM.tapFish(G); }, i * 40);
        G.log('已补 15 次点击');
      }
    },
    {
      id: 'reload', type: 'button', label: '重开本作',
      run: function (G) { G.ev('location.reload()'); }
    }
  ]
});

/* 对着 #fish 派发一次真实的 touchstart / pointerdown */
GM.tapFish = function (G) {
  var w = null;
  try { w = G.raw(); } catch (e) { return; }
  if (!w) return;
  try {
    var el = w.document.getElementById('fish') || w.document.getElementById('app');
    if (!el) return;
    var r = el.getBoundingClientRect();
    var x = r.left + r.width / 2, y = r.top + r.height / 2;
    var touchy = typeof w.Touch === 'function' && typeof w.TouchEvent === 'function';
    if (touchy) {
      var t = new w.Touch({ identifier: Date.now() % 1000, target: el, clientX: x, clientY: y, pageX: x, pageY: y });
      el.dispatchEvent(new w.TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [t], targetTouches: [t], changedTouches: [t] }));
      el.dispatchEvent(new w.TouchEvent('touchend', { bubbles: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [t] }));
    } else {
      el.dispatchEvent(new w.MouseEvent('pointerdown', { bubbles: true, clientX: x, clientY: y }));
      el.dispatchEvent(new w.MouseEvent('pointerup', { bubbles: true, clientX: x, clientY: y }));
    }
  } catch (e) {}
};
