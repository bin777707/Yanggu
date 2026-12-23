/* 排布大师 · 纯数据与电子排布计算（1—36 号元素）
   规则实现：能量最低原理的填充顺序 + 泡利不相容 + 洪特规则
   特例：24 号 Cr（3d5 4s1）、29 号 Cu（3d10 4s1）为半满 / 全满的稳定排布 */
(function (global) {
  'use strict';

  var RAW = [
    [1,'H','氢'],[2,'He','氦'],[3,'Li','锂'],[4,'Be','铍'],[5,'B','硼'],[6,'C','碳'],
    [7,'N','氮'],[8,'O','氧'],[9,'F','氟'],[10,'Ne','氖'],[11,'Na','钠'],[12,'Mg','镁'],
    [13,'Al','铝'],[14,'Si','硅'],[15,'P','磷'],[16,'S','硫'],[17,'Cl','氯'],[18,'Ar','氩'],
    [19,'K','钾'],[20,'Ca','钙'],[21,'Sc','钪'],[22,'Ti','钛'],[23,'V','钒'],[24,'Cr','铬'],
    [25,'Mn','锰'],[26,'Fe','铁'],[27,'Co','钴'],[28,'Ni','镍'],[29,'Cu','铜'],[30,'Zn','锌'],
    [31,'Ga','镓'],[32,'Ge','锗'],[33,'As','砷'],[34,'Se','硒'],[35,'Br','溴'],[36,'Kr','氪']
  ];

  /* 主壳层 n 与轨道类型 l：s=0, p=1, d=2 */
  var TYPE_IDX = { s: 0, p: 1, d: 2 };
  var BOXES = { s: 1, p: 3, d: 5 };          /* 每种轨道的盒子数 */
  var CAP = { s: 2, p: 6, d: 10 };           /* 每种轨道最多容纳电子数 */

  /* 填充顺序（到 4p 为止正好覆盖 36 号） */
  var FILL_ORDER = ['1s','2s','2p','3s','3p','4s','3d','4p'];

  var NOBLES = [ { z: 2, sym: 'He' }, { z: 10, sym: 'Ne' }, { z: 18, sym: 'Ar' }, { z: 36, sym: 'Kr' } ];

  function parseOrb(name) {
    return { label: name, n: parseInt(name.charAt(0), 10), type: name.charAt(1) };
  }

  function periodOf(z) {
    if (z <= 2) return 1;
    if (z <= 10) return 2;
    if (z <= 18) return 3;
    return 4;
  }

  function blockOf(z) {
    if (z <= 4 || (z >= 11 && z <= 12) || (z >= 19 && z <= 20)) return 's';
    if (z >= 21 && z <= 30) return 'd';
    return 'p';
  }

  /* 生成某元素的轨道占用：[{label:'3d', n:3, type:'d', e:6}, ...]，按填充顺序 */
  function orbitalsFor(z) {
    var list = [], remaining = z, i, meta, take;
    if (z === 24) { /* Cr 特例：一个 4s 电子"搬"到 3d，凑成半满 3d5 */
      return buildFromCounts({ '1s':2,'2s':2,'2p':6,'3s':2,'3p':6,'4s':1,'3d':5 });
    }
    if (z === 29) { /* Cu 特例：凑成全满 3d10 */
      return buildFromCounts({ '1s':2,'2s':2,'2p':6,'3s':2,'3p':6,'4s':1,'3d':10 });
    }
    for (i = 0; i < FILL_ORDER.length && remaining > 0; i++) {
      meta = parseOrb(FILL_ORDER[i]);
      take = Math.min(CAP[meta.type], remaining);
      list.push({ label: meta.label, n: meta.n, type: meta.type, e: take });
      remaining -= take;
    }
    return list;
  }

  function buildFromCounts(counts) {
    return FILL_ORDER.filter(function (k) { return counts[k] > 0; }).map(function (k) {
      var m = parseOrb(k);
      return { label: k, n: m.n, type: m.type, e: counts[k] };
    });
  }

  /* 若无特例，Cr / Cu 会排成什么样（用于讲解与游戏干扰项） */
  function naiveOrbitalsFor(z) {
    var list = [], remaining = z;
    for (var i = 0; i < FILL_ORDER.length && remaining > 0; i++) {
      var meta = parseOrb(FILL_ORDER[i]);
      var take = Math.min(CAP[meta.type], remaining);
      list.push({ label: meta.label, n: meta.n, type: meta.type, e: take });
      remaining -= take;
    }
    return list;
  }

  function sup(n) { return '<sup>' + n + '</sup>'; }

  /* 完整核外电子排布式（按电子层 n 由低到高书写，如 1s2 2s2 2p6 3s2 3p6 3d6 4s2） */
  function fullHTML(orbs) {
    var sorted = orbs.slice().sort(function (a, b) {
      return (a.n - b.n) || (TYPE_IDX[a.type] - TYPE_IDX[b.type]);
    });
    return sorted.map(function (o) { return o.label + sup(o.e); }).join(' ');
  }

  /* 简化排布式：[Ar] 3d6 4s2 —— 内层用稀有气体符号代替，剩余部分按层数 n 由低到高书写 */
  function simplifiedHTML(el) {
    var core = null, i;
    for (i = 0; i < NOBLES.length; i++) {
      if (NOBLES[i].z < el.z) core = NOBLES[i];
    }
    if (!core) return fullHTML(el.orbitals);
    var rest = el.orbitals.filter(function (o) {
      return FILL_ORDER.indexOf(o.label) > FILL_ORDER.indexOf(core.lastOrbital);
    });
    /* 剩余按 n 升序、同层内按 s<p<d 排序（于是 3d 写在 4s 之前） */
    rest = rest.slice().sort(function (a, b) {
      return (a.n - b.n) || (TYPE_IDX[a.type] - TYPE_IDX[b.type]);
    });
    return '[' + core.sym + '] ' + rest.map(function (o) { return o.label + sup(o.e); }).join(' ');
  }

  /* 价电子排布式：s/p 区取最外层 ns、np；d 区取 (n-1)d 与 ns */
  function valenceHTML(el) {
    var sel;
    if (el.block === 'd') {
      sel = el.orbitals.filter(function (o) {
        return (o.n === el.period - 1 && o.type === 'd') || (o.n === el.period && o.type === 's');
      });
      sel.sort(function (a, b) { return a.n - b.n; }); /* 3d 在前、4s 在后 */
    } else {
      sel = el.orbitals.filter(function (o) { return o.n === el.period; });
      sel.sort(function (a, b) { return TYPE_IDX[a.type] - TYPE_IDX[b.type]; });
    }
    if (!sel.length) sel = el.orbitals.slice(-1);
    return sel.map(function (o) { return o.label + sup(o.e); }).join(' ');
  }

  /* 每个能级组（ns / np / nd）的未成对电子数 */
  function unpairedOf(orb) {
    var boxes = BOXES[orb.type];
    if (orb.e <= boxes) return orb.e;
    return boxes * 2 - orb.e;
  }

  /* 电子层分布（结构示意图用）：按主量子数 n 汇总，K、L、M、N */
  function shellCounts(orbs) {
    var counts = [];
    orbs.forEach(function (o) { counts[o.n - 1] = (counts[o.n - 1] || 0) + o.e; });
    for (var i = 0; i < counts.length; i++) counts[i] = counts[i] || 0;
    return counts;
  }

  /* 族别标注：s 区看 ns 电子数，p 区看最外层电子总数，d 区看 (n-1)d + ns 之和 */
  function groupLabel(z, period, block, orbs) {
    function countOf(label) {
      for (var i = 0; i < orbs.length; i++) if (orbs[i].label === label) return orbs[i].e;
      return 0;
    }
    var ns = countOf(period + 's'), np = countOf(period + 'p'), nd = countOf((period - 1) + 'd');
    if (block === 's') return z === 2 ? '0' : (ns <= 1 ? 'ⅠA' : 'ⅡA');
    if (block === 'p') {
      return { 3: 'ⅢA', 4: 'ⅣA', 5: 'ⅤA', 6: 'ⅥA', 7: 'ⅦA', 8: '0' }[ns + np] || '';
    }
    return { 3: 'ⅢB', 4: 'ⅣB', 5: 'ⅤB', 6: 'ⅥB', 7: 'ⅦB', 8: 'Ⅷ', 9: 'Ⅷ', 10: 'Ⅷ', 11: 'ⅠB', 12: 'ⅡB' }[nd + ns] || '';
  }

  function build(z, sym, name) {
    var orbs = orbitalsFor(z);
    var el = {
      z: z, sym: sym, name: name,
      period: periodOf(z), block: blockOf(z), group: groupLabel(z, periodOf(z), blockOf(z), orbs),
      orbitals: orbs,
      isException: (z === 24 || z === 29)
    };
    el.naiveOrbitals = naiveOrbitalsFor(z);
    el.unpaired = orbs.reduce(function (s, o) { return s + unpairedOf(o); }, 0);
    el.pairs = (z - el.unpaired) / 2;                 /* 成对电子数（对） */
    el.shells = shellCounts(orbs);
    el.full = fullHTML(orbs);
    el.simplified = simplifiedHTML(el);
    el.valence = valenceHTML(el);
    el.shellStr = el.shells.join(' · ');
    return el;
  }

  var ELEMENTS = RAW.map(function (r) { return build(r[0], r[1], r[2]); });

  /* 给每个稀有气体打上"最后一个填充轨道"，供简化排布定位内层边界 */
  NOBLES.forEach(function (nb) {
    var el = ELEMENTS[nb.z - 1];
    nb.lastOrbital = el.orbitals[el.orbitals.length - 1].label;
  });
  /* 重新生成简化式（此时 lastOrbital 已就绪） */
  ELEMENTS.forEach(function (el) { el.simplified = simplifiedHTML(el); });

  /* 按洪特规则逐个放电子的顺序：返回 [{orb:'2p', box:1, spin:'up'}, ...] */
  function placementSequence(orbs) {
    var seq = [];
    orbs.forEach(function (o) {
      var boxes = BOXES[o.type], i;
      for (i = 0; i < Math.min(o.e, boxes); i++) seq.push({ orb: o.label, box: i, spin: 'up', n: o.n, type: o.type, total: o.e });
      for (i = 0; i < o.e - boxes; i++) seq.push({ orb: o.label, box: i, spin: 'down', n: o.n, type: o.type, total: o.e });
    });
    return seq;
  }

  /* 离子的轨道占用：阳离子先失去最外层（n 最大；过渡金属先失 ns 后失 (n-1)d），阴离子按填充顺序补入 */
  function ionOrbitals(baseEl, charge) {
    var orbs = baseEl.orbitals.map(function (o) { return { label: o.label, n: o.n, type: o.type, e: o.e }; });
    function find(label) {
      for (var i = 0; i < orbs.length; i++) if (orbs[i].label === label) return orbs[i];
      return null;
    }
    var k, o;
    if (charge > 0) {
      var lose = charge;
      /* 去电子次序：先失最外层（np 先于 ns），再失次外层的 (n-1)d，
         其余内层最后才动 —— 故 Fe 先失 4s、再失 3d，而不是误失 3s/3p */
      var maxN = Math.max.apply(null, orbs.map(function (o) { return o.n; }));
      var order = orbs.slice().sort(function (a, b) {
        function rank(o) {
          if (o.n === maxN) return 0;
          if (o.type === 'd' && o.n === maxN - 1) return 1;
          return 2;
        }
        return (rank(a) - rank(b)) || (TYPE_IDX[b.type] - TYPE_IDX[a.type]) || (b.n - a.n);
      });
      for (k = 0; k < order.length && lose > 0; k++) {
        o = order[k];
        var take = Math.min(o.e, lose);
        o.e -= take; lose -= take;
      }
      orbs = orbs.filter(function (x) { return x.e > 0; });
    } else if (charge < 0) {
      var gain = -charge;
      for (k = 0; k < FILL_ORDER.length && gain > 0; k++) {
        o = find(FILL_ORDER[k]);
        var meta = parseOrb(FILL_ORDER[k]);
        if (!o) { o = { label: FILL_ORDER[k], n: meta.n, type: meta.type, e: 0 }; orbs.push(o); }
        var can = CAP[meta.type] - o.e;
        var add = Math.min(can, gain);
        o.e += add; gain -= add;
      }
      orbs.sort(function (a, b) { return FILL_ORDER.indexOf(a.label) - FILL_ORDER.indexOf(b.label); });
    }
    return orbs;
  }

  var api = {
    ELEMENTS: ELEMENTS,
    FILL_ORDER: FILL_ORDER,
    BOXES: BOXES,
    CAP: CAP,
    NOBLES: NOBLES,
    byZ: function (z) { return ELEMENTS[z - 1]; },
    fullHTML: fullHTML,
    simplifiedHTML: simplifiedHTML,
    valenceHTML: valenceHTML,
    unpairedOf: unpairedOf,
    shellCounts: shellCounts,
    placementSequence: placementSequence,
    ionOrbitals: ionOrbitals,
    stripHTML: function (html) {
      var div = document.createElement('div');
      div.innerHTML = html;
      return div.textContent;
    }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.PAIBU = api;
})(typeof window !== 'undefined' ? window : globalThis);
