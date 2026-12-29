/* 13 Curses —— 专用修改器
 * 它把鼠标/手指位置换算成 E.X / E.Y（0~1080 / 0~1920），
 * 并把 window.onmousemove / onmousedown / onmouseup 暴露在外，
 * 于是可以合成“一根一直在划线的手指”。
 */
(function () {
  var T = { drag: [] };
  var D = { speed: 240, hold: 0 };

  function G() { return GM.G; }
  function ev(code) { var g = G(); return g ? g.ev(code) : undefined; }

  function press(on) {
    ev('(function(){var c=document.querySelector("canvas");if(!c)return 0;' +
      'var r=c.getBoundingClientRect();' +
      'var e={offsetX:r.width*0.5,offsetY:r.height*0.55,clientX:r.left+r.width*0.5,clientY:r.top+r.height*0.55};' +
      'if(window.' + (on ? 'onmousedown' : 'onmouseup') + ')window.' + (on ? 'onmousedown' : 'onmouseup') + '(e);' +
      'return 1})()');
  }
  function move(fx, fy) {
    ev('(function(){var c=document.querySelector("canvas");if(!c)return 0;' +
      'var r=c.getBoundingClientRect();' +
      'var e={offsetX:r.width*' + fx + ',offsetY:r.height*' + fy + ',clientX:r.left+r.width*' + fx + ',clientY:r.top+r.height*' + fy + '};' +
      'if(window.onmousemove)window.onmousemove(e);return 1})()');
  }

  GM.define('13-curses', {
    note: '这游戏靠手指位置出招，所以修改器是「合成一根一直在划线的手指」+ 减速；数值在闭包里改不到。',
    items: [
      {
        id: 'slow', type: 'toggle', label: '慢动作', desc: '0.55× 流速',
        on: function () { G().speed(0.55); }, off: function () { G().speed(1); }
      },
      {
        id: 'drag', type: 'toggle', label: '自动划线', desc: '按住画面并持续左右划线',
        on: function () {
          press(true);
          var x = 0.5, dir = 1;
          T.drag.push(G().every(60, function () {
            var now = Date.now();
            if (now - (D.last || 0) < D.speed) return;
            D.last = now;
            x += 0.12 * dir;
            if (x > 0.85) dir = -1;
            if (x < 0.15) dir = 1;
            move(x.toFixed(2), '0.55');
          }));
        },
        off: function () {
          while (T.drag.length) { try { T.drag.pop()(); } catch (e) {} }
          press(false);
        }
      },
      {
        id: 'speed', type: 'slider', label: '划线速度', min: 60, max: 600, step: 20, value: 240, unit: ' ms',
        desc: '数字越小划得越快',
        applyNow: false, apply: function (v) { D.speed = v; }
      },
      {
        id: 'press', type: 'button', label: '按住 / 松手', desc: '手动触发一次按压切换',
        run: function () {
          D.hold = D.hold ? 0 : 1;
          press(!!D.hold);
          G().log(D.hold ? '已按住' : '已松手');
        }
      }
    ]
  });
})();
