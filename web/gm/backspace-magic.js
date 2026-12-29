/* Backspace Magic —— 专用修改器
 * 内部全是闭包里的 class，没有挂到 window，所以这里只做
 * 「时间控制 + 输入自动化」，条目名照实写。
 * 它自己用方向键选菜单、Enter/Space 确认，等下把这两个键自动化。
 */
(function () {
  var T = { ok: [], up: [] };
  var D = { ms: 900 };

  function G() { return GM.G; }

  GM.define('backspace-magic', {
    note: '状态都在闭包里改不到数值；能做的是减速 + 自动确认（对话/拾取/选魔法一路回车）。',
    items: [
      {
        id: 'slow', type: 'toggle', label: '慢动作', desc: '0.6× 流速，回合制也能慢一点看清楚',
        on: function () { G().speed(0.6); }, off: function () { G().speed(1); }
      },
      {
        id: 'auto', type: 'toggle', label: '自动确认', desc: '按下面间隔替你按回车（菜单/对话/拾取）',
        on: function () {
          T.ok.push(G().every(100, function () {
            var now = Date.now();
            if (now - (D.last || 0) < D.ms) return;
            D.last = now;
            G().tap('Enter', 60);
          }));
        },
        off: function () { while (T.ok.length) { try { T.ok.pop()(); } catch (e) {} } }
      },
      {
        id: 'ms', type: 'slider', label: '确认间隔', min: 300, max: 2500, step: 100, value: 900, unit: ' ms',
        applyNow: false, apply: function (v) { D.ms = v; }
      },
      {
        id: 'up', type: 'toggle', label: '自动翻菜单', desc: '每 1.2 秒按一下↑，卡在选单里时用',
        on: function () { T.up.push(G().every(1200, function () { G().tap('ArrowUp', 50); })); },
        off: function () { while (T.up.length) { try { T.up.pop()(); } catch (e) {} } }
      }
    ]
  });
})();
