/* Black Hole Square —— 专用修改器（存档在 localStorage） */
GM.define('black-hole-square', {
  note: '这款的进度全在 localStorage（solved / payed / current），所以能直接改关卡进度。',
  items: [
    {
      id: 'unlock', type: 'button', label: '解锁全部关卡', desc: '把 payed 打开 + 清空已解标记，全部关卡可进',
      run: function (G) {
        var r = G.ev('(function(){try{localStorage.setItem("payed","true");localStorage.setItem("solved","[]");return "ok";}catch(e){return e.message}})()');
        G.log(r === 'ok' ? '已解锁：左右滑动切关即可' : ('失败：' + r));
      }
    },
    {
      id: 'next', type: 'button', label: '下一关（右滑到底）', desc: '用真实手势向右滑动一次',
      run: function (G) {
        var s = G.size(); var w = s.w || 400; var h = s.h || 600;
        var x0 = w * 0.75, y0 = h * 0.75;
        YK.touch(G.raw(), 'touchstart', x0, y0);
        YK.touch(G.raw(), 'touchmove', x0 - w * 0.3, y0);
        YK.touch(G.raw(), 'touchend', x0 - w * 0.3, y0);
        YK.wheel(G.raw(), x0, y0, 120);
      }
    },
    {
      id: 'slow', type: 'toggle', label: '慢速', desc: '0.5× 流速',
      on: function (G) { G.speed(0.5); },
      off: function (G) { G.speed(1); }
    }
  ]
});
