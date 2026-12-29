/* Norman the Necromancer —— 专用修改器（真实数值 + 真实瞄准）
 *
 * 诺曼虽然是压过的单文件，但它在构造完游戏后执行了 `window.game = this`，
 * 内部对象全部可写：
 *   game.Jt  = 诺曼本体   { T: 当前血, D: 最大血, x, y, tags:36 }
 *   game.Kt  = 施法参数   { he: 剩余施法次数, le: 次数上限, ue: 冷却毫秒, se: 施法角度 }
 *   game.zt  = 每次施法发几颗头骨（Kt.zt）
 *   game.Zt  = 波次       { Qt: 本波总时长, tt: 已经过了多久 }
 *   game.Mt  = 场上所有实体（tags & 2 === 敌人）
 *   game.Dt  = 击杀数（分数 = Dt / 10）
 *   on.items = 升级「仪式」列表（lt = 消耗的点数）
 * 施法 = pointerup 事件；方向由 game.Kt.se（弧度）决定，所以可以真的“瞄准最近敌人”。
 */
(function () {
  var D = { castMs: 600 };
  var T = { aim: [], cast: [], god: [], free: [] };

  function G() { return GM.G; }
  function ev(code) { var g = G(); return g ? g.ev(code) : undefined; }

  /* 把施法角度拧向最近的敌人；场上没怪就返回 0（可选的慢速扫射） */
  function aimExpr(sweep) {
    return '(function(){' +
      'var g=window.game;if(!g||!g.Kt||!g.Mt)return 0;' +
      'var o=g.ye?g.ye():{x:g.Jt?g.Jt.x:0,y:g.Jt?g.Jt.y:0},b=null,bd=1e18;' +
      'for(var i=0;i<g.Mt.length;i++){var e=g.Mt[i];if(!(e.tags&2))continue;' +
      'var p=e.L?e.L():{x:e.x,y:e.y};' +
      'var d=(p.x-o.x)*(p.x-o.x)+(p.y-o.y)*(p.y-o.y);' +
      'if(d<bd){bd=d;b=p}}' +
      'if(b){g.Kt.se=Math.atan2(b.y-o.y,b.x-o.x);return 1}' +
      (sweep ? 'g.Kt.se=(g.Kt.se+0.18)%6.283185307;' : '') +
      'return 0})()';
  }

  /* 瞄准 + 真的施放一次 */
  var castExpr = '(function(){' +
    'var g=window.game;if(!g||!g.Kt)return 0;' +
    'var o=g.ye?g.ye():{x:g.Jt?g.Jt.x:0,y:g.Jt?g.Jt.y:0},b=null,bd=1e18;' +
    'for(var i=0;i<g.Mt.length;i++){var e=g.Mt[i];if(!(e.tags&2))continue;' +
    'var p=e.L?e.L():{x:e.x,y:e.y};' +
    'var d=(p.x-o.x)*(p.x-o.x)+(p.y-o.y)*(p.y-o.y);' +
    'if(d<bd){bd=d;b=p}}' +
    'if(b)g.Kt.se=Math.atan2(b.y-o.y,b.x-o.x);' +
    'if(window.onpointerup)window.onpointerup({clientX:0,clientY:0});' +
    'return g.Kt.he})()';

  function stopAll(arr) { while (arr.length) { try { arr.pop()(); } catch (e) {} } }

  GM.define('norman', {
    note: '已接上游戏内部对象：血量、施法次数/冷却、波次时长、击杀数直接调；另外能真的把施法角度对准最近的敌人。',
    items: [
      {
        id: 'maxhp', type: 'slider', label: '最大血量', min: 5, max: 60, step: 1, value: 20, unit: ' 点',
        desc: '改 game.Jt.D，血条会跟着变长',
        apply: function (v) {
          var code = 'if(window.game&&game.Jt){game.Jt.D=' + v + ';if(game.Jt.T>' + v + ')game.Jt.T=' + v + '}';
          ev(code);
          G().sticky('n_maxhp', code);
        }
      },
      {
        id: 'heal', type: 'button', label: '回满血', desc: '当前血量拉回上限',
        run: function () { ev('if(window.game&&game.Jt)game.Jt.T=game.Jt.D'); G().log('已回满血'); }
      },
      {
        id: 'god', type: 'toggle', label: '不掉血', desc: '每 0.3 秒把当前血量顶回上限',
        on: function () { T.god.push(G().every(300, function () { ev('if(window.game&&game.Jt)game.Jt.T=game.Jt.D'); })); },
        off: function () { stopAll(T.god); }
      },
      {
        id: 'casts', type: 'slider', label: '施法次数上限', min: 1, max: 40, step: 1, value: 12, unit: ' 次',
        desc: 'game.Kt.le，改完立刻补满',
        apply: function (v) {
          var code = 'if(window.game&&game.Kt){game.Kt.le=' + v + ';if(game.Kt.he>' + v + ')game.Kt.he=' + v + '}';
          ev(code);
          G().sticky('n_casts', code);
        }
      },
      {
        id: 'refill', type: 'button', label: '补满施法次数', desc: '不等冷却，直接填满',
        run: function () { ev('if(window.game&&game.Kt){game.Kt.he=game.Kt.le;game.Kt.ce=0}'); G().log('施法次数已填满'); }
      },
      {
        id: 'cool', type: 'slider', label: '施法冷却', min: 0, max: 3000, step: 50, value: 400, unit: ' ms',
        desc: 'game.Kt.ue，调小回得更快',
        apply: function (v) {
          var code = 'if(window.game&&game.Kt)game.Kt.ue=' + v;
          ev(code);
          G().sticky('n_cool', code);
        }
      },
      {
        id: 'skull', type: 'slider', label: '每次施法的头骨数', min: 1, max: 9, step: 1, value: 1, unit: ' 颗',
        desc: 'game.Kt.zt，散开的扇形更大',
        apply: function (v) {
          var code = 'if(window.game&&game.Kt)game.Kt.zt=' + v;
          ev(code);
          G().sticky('n_skull', code);
        }
      },
      {
        id: 'aimbot', type: 'toggle', label: '自动瞄准最近的敌人', desc: '持续把施法角度拧向最近的怪，你自己点也能打中',
        on: function () { T.aim.push(G().every(120, function () { ev(aimExpr(true)); })); },
        off: function () { stopAll(T.aim); }
      },
      {
        id: 'autocast', type: 'toggle', label: '自动开火', desc: '按下面的间隔瞄准并施放一次',
        on: function () {
          T.cast.push(G().every(60, function () {
            var now = Date.now();
            if (now - (D.last || 0) < D.castMs) return;
            D.last = now;
            ev(castExpr);
          }));
        },
        off: function () { stopAll(T.cast); }
      },
      {
        id: 'castms', type: 'slider', label: '自动开火间隔', min: 150, max: 2000, step: 50, value: 600, unit: ' ms',
        desc: '两次施法之间隔多久',
        applyNow: false,
        apply: function (v) { D.castMs = v; }
      },
      {
        id: 'wave', type: 'slider', label: '波次时长', min: 5, max: 120, step: 5, value: 10, unit: ' 秒',
        desc: 'game.Zt.Qt，撑满算过关；调小更快进仪式',
        apply: function (v) {
          var code = 'if(window.game&&game.Zt)game.Zt.Qt=' + Math.round(v * 1000);
          ev(code);
          G().sticky('n_wave', code);
        }
      },
      {
        id: 'skip', type: 'button', label: '清场过关', desc: '清掉场上所有敌人并把波次推到底',
        run: function () {
          ev('(function(){var g=window.game;if(!g)return 0;var n=0;' +
            'for(var i=g.Mt.length-1;i>=0;i--){var e=g.Mt[i];if(e.tags&2){e.T=0;g.ot(e);n++}}' +
            'if(g.Zt)g.Zt.tt=g.Zt.Qt;return n})()');
          G().log('已清场');
        }
      },
      {
        id: 'kills', type: 'slider', label: '击杀数', min: 0, max: 300, step: 1, value: 0,
        desc: 'game.Dt，分数 = 击杀数 / 10',
        applyNow: false,
        apply: function (v) { ev('if(window.game)game.Dt=' + v); }
      },
      {
        id: 'free', type: 'toggle', label: '仪式不花点数', desc: '把所有仪式的消耗 lt 压成 0',
        on: function () {
          var code = 'if(typeof on!=="undefined"&&on.items)for(var i=0;i<on.items.length;i++)on.items[i].lt=0';
          T.free.push(G().every(250, function () { ev(code); }));
          ev(code);
        },
        off: function () { stopAll(T.free); }
      }
    ]
  });
})();
