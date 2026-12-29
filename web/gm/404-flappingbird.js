/* 404 Flapping Bird —— 专用修改器
 * 原版把逻辑封在 `window.flappingbird` 这个对象里：i = 是否在扇翅膀，
 * a.position.y = 小鸟高度，state = 1 游戏中 / 2 结束。
 * 所以这里能做“自动扇翅膀 + 高度保持”，另外保留时间流速与点击。
 */
(function () {
  var T = { auto: [], hold: [] };
  var D = { ms: 260, holdY: 0.45 };

  function G() { return GM.G; }
  function ev(code) { var g = G(); return g ? g.ev(code) : undefined; }

  function birdY() {
    return ev('(function(){var f=window.flappingbird;if(!f||!f.a||!f.a.position)return null;' +
      'return {y:f.a.position.y,h:window.innerHeight,state:f.state}})()');
  }

  GM.define('404-flappingbird', {
    note: '小鸟的高度能实时读到，所以「高度保持」会自己扇翅膀把你托在设定高度；要精准过水管还得靠手感。',
    items: [
      {
        id: 'auto', type: 'toggle', label: '自动扇翅膀', desc: '按下面间隔持续扇翅膀',
        on: function () {
          T.auto.push(G().every(50, function () {
            var now = Date.now();
            if (now - (D.last || 0) < D.ms) return;
            D.last = now;
            ev('(function(){var f=window.flappingbird;if(!f)return;f.i=true;' +
              'clearTimeout(window.__fbT);window.__fbT=setTimeout(function(){f.i=false},80)})()');
          }));
        },
        off: function () {
          while (T.auto.length) { try { T.auto.pop()(); } catch (e) {} }
          ev('if(window.flappingbird)window.flappingbird.i=false');
        }
      },
      {
        id: 'ms', type: 'slider', label: '扇翅膀间隔', min: 100, max: 700, step: 20, value: 260, unit: ' ms',
        desc: '多久扇一次，越小扇得越勤',
        applyNow: false,
        apply: function (v) { D.ms = v; }
      },
      {
        id: 'hold', type: 'toggle', label: '高度保持', desc: '低于设定高度就自动扇一下，几乎不会掉到地上',
        on: function () {
          T.hold.push(G().every(50, function () {
            var p = birdY();
            if (!p) return;
            ev('(function(){var f=window.flappingbird;if(!f||!f.a)return;' +
              'var lim=window.innerHeight*' + D.holdY + ';' +
              'f.i = (f.a.position.y > lim)})()');
          }));
        },
        off: function () {
          while (T.hold.length) { try { T.hold.pop()(); } catch (e) {} }
          ev('if(window.flappingbird)window.flappingbird.i=false');
        }
      },
      {
        id: 'holdy', type: 'slider', label: '保持高度（屏幕比例）', min: 20, max: 80, step: 5, value: 45, unit: ' %',
        desc: '想飞多高，按屏幕高度的百分比算',
        desc: '越小越靠上',
        apply: function (v) { D.holdY = v / 100; }
      },
      {
        id: 'tap', type: 'button', label: '点一下画面', desc: '开始 / 重开',
        run: function (G2) { var s = G2.size(); G2.click(s.w / 2, s.h / 2); }
      },
      {
        id: 'info', type: 'button', label: '读一下小鸟高度', desc: '确认游戏在跑（调试用）',
        run: function () {
          var p = birdY();
          G().log(p ? ('小鸟 y=' + Math.round(p.y) + ' / 状态 ' + p.state) : '还读不到，先点画面开始');
        }
      }
    ]
  });
})();
