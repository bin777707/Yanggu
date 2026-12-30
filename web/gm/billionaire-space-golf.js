/* 亿万富翁太空高尔夫 Billionaire Space Golf —— 专用修改器
 * 这款是 webpack 打包的，游戏内数值全在模块闭包里，拿不到全局对象；
 * 能真正改的两处：时间流速，以及它自己写进 localStorage('bisgolf') 的存档数据。
 */
GM.define('billionaire-space-golf', {
  note: '数值封在 webpack 模块里，这里改时间流速 + 直接编辑它的本地存档（bisgolf）。',
  items: [
    {
      id: 'speed', type: 'slider', label: '时间流速', min: 0.1, max: 2, step: 0.1, value: 1,
      apply: function (v, G) { G.speed(v); }
    },
    {
      id: 'pause', type: 'toggle', label: '暂停时间',
      on: function (G) { G.speed(0); },
      off: function (G) { G.speed(this._sp || 1); }
    },
    {
      id: 'best', type: 'slider', label: '历史最佳（杆数）', min: 1, max: 999, step: 1, value: 1,
      apply: function (v, G) {
        G.ev('try{var d=JSON.parse(localStorage.getItem("bisgolf"))||{levels:[],best:0,times:0};' +
          'd.best=' + v + ';localStorage.setItem("bisgolf",JSON.stringify(d));}catch(e){}');
      }
    },
    {
      id: 'unlock', type: 'button', label: '解锁全部球洞',
      desc: '写进它的本地存档；写完点「重新载入画面」生效',
      run: function (G) {
        G.ev('try{var d=JSON.parse(localStorage.getItem("bisgolf"))||{levels:[],best:0,times:0};' +
          'if(!d.levels||!d.levels.length){d.levels=[];for(var i=0;i<9;i++)d.levels.push({times:0,best:[],longest:{d:0}});}' +
          'd.levels.forEach(function(l){l.times=99;});' +
          'localStorage.setItem("bisgolf",JSON.stringify(d));}catch(e){}');
        G.log('已解锁；点「重新载入画面」让它读档');
      }
    },
    {
      id: 'wipe', type: 'button', label: '清空本作存档',
      run: function (G) {
        G.ev('try{localStorage.removeItem("bisgolf");}catch(e){}');
        G.log('已清空，重新载入后是最初始状态');
      }
    }
  ]
});
