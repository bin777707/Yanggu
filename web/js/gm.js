/* 内置修改器（GM 菜单）框架
 * 每款游戏在 gm/<id>.js 里注册自己的条目，全部按该游戏的机制单独编写：
 *   真实改数值（能改的就改数值）；改不了数值的（压缩过的单文件游戏）走
 *   “输入自动化 + 时间控制”的辅助，条目名会写清楚它做什么。
 */
(function (global) {
  'use strict';

  var GM = {
    defs: {},
    active: {},      // id -> {on:bool, ctl:{}}
    G: null,
    game: null,
    onLog: null,

    define: function (id, def) {
      this.defs[id] = def;
    },

    loaded: function (id) {
      return !!this.defs[id];
    },

    load: function (id, cb) {
      var self = this;
      if (this.defs[id]) { cb(this.defs[id]); return; }
      var s = document.createElement('script');
      s.src = 'gm/' + id + '.js';
      s.onload = function () { cb(self.defs[id] || { items: [] }); };
      s.onerror = function () { cb({ items: [] }); };
      document.head.appendChild(s);
    },

    /* 生成一个游戏会话的 G 对象 */
    makeG: function (frame, game, log) {
      var self = this;
      var timers = [];
      var stops = [];
      var win = frame.contentWindow;
      var doc = frame.contentDocument;

      function Y() {
        win = frame.contentWindow;
        doc = frame.contentDocument;
        return win && win.__Y ? win.__Y : null;
      }

      var G = {
        win: function () { return Y(); },
        doc: function () { return doc; },
        raw: function () { return frame.contentWindow; },
        game: game,
        /* 在游戏里跑一段代码。
         * 压缩过的游戏常在顶层用 let/const 声明 a、i 这种单字母全局，
         * 裸 eval 里的 var i 会直接 SyntaxError（Identifier 'i' has already been declared）。
         * 所以：语句式代码先塞进函数作用域再跑，表达式式代码原样跑，报声明冲突时自动重试包裹版。 */
        ev: function (code) {
          var r = Y();
          if (!r) return undefined;
          var src = String(code);
          var stmt = /^\s*(var|let|const|for|if|while|try|switch)\b/.test(src);
          var out = stmt ? r.run('(function(){' + src + '\n}).call(window)') : r.run(src);
          if (!out.ok && /already been declared|Unexpected (token|identifier|keyword)|Redeclaration/i.test(String(out.error))) {
            var wrapped = r.run('(function(){' + src + '\n}).call(window)');
            if (wrapped.ok) return wrapped.value;
            out = wrapped;
          }
          if (!out.ok) log('GM 出错：' + out.error);
          return out.value;
        },
        get: function (expr) {
          var r = Y();
          return r ? r.get(expr) : undefined;
        },
        key: function (code, down) { YK.key(frame.contentWindow, code, down); },
        tap: function (code, ms) { YK.tap(frame.contentWindow, code, ms); },
        click: function (x, y) { YK.click(frame.contentWindow, x, y, (game.pad && game.pad.pointers) || 'pointer'); },
        move: function (x, y) { YK.pointer(frame.contentWindow, 'pointermove', x, y, (game.pad && game.pad.pointers) || 'pointer'); },
        speed: function (v) { var r = Y(); if (r) r.setSpeed(v); },
        pause: function (v) { var r = Y(); if (r) r.setPaused(v); },
        every: function (ms, fn) {
          var r = Y();
          if (!r) return null;
          /* 修改器的节奏类条目要「面板开着也能立刻看到」，所以优先用不受暂停闸门影响的版本 */
          var stop = r.everyRaw ? r.everyRaw(ms, fn) : r.every(ms, fn);
          stops.push(stop);
          return stop;
        },
        loop: function (fn) {
          var r = Y();
          if (!r) return null;
          var stop = r.loop(fn);
          stops.push(stop);
          return stop;
        },
        log: function (m) { log(m); },
        /* 让某个表达式持续生效（游戏重开/复活后数值不会被冲掉），适合滑杆 */
        sticky: function (id, expr) {
          var self = this;
          self.__st = self.__st || {};
          var s = self.__st[id] = self.__st[id] || { t: null };
          s.expr = expr;
          if (!s.t) {
            s.t = self.every(700, function () { self.ev(s.expr); });
          }
        },
        /* 面板尺寸 */
        size: function () {
          var r = Y();
          if (r && r.info) return r.info();
          return { w: window.innerWidth, h: window.innerHeight, canvas: null };
        },
        clear: function () {
          while (stops.length) { try { stops.pop()(); } catch (e) {} }
          while (timers.length) { clearInterval(timers.pop()); }
        }
      };
      this.G = G;
      return G;
    },

    /* 渲染面板 */
    render: function (id, game, container, G, onClose) {
      var self = this;
      var def = this.defs[id] || { items: [] };
      container.innerHTML = '';
      var state = this.active[id] = this.active[id] || { on: {}, ctl: {} };

      var head = document.createElement('div');
      head.className = 'gm-head';
      head.innerHTML = '<div><b>' + (game.zh || game.title) + '</b><span class="gm-sub">专用修改器 · GM</span></div>';
      container.appendChild(head);

      var globalBox = document.createElement('div');
      globalBox.className = 'gm-global';
      globalBox.innerHTML =
        '<label class="gm-row"><span>时间流速</span>' +
        '<input type="range" min="0.25" max="2" step="0.05" value="1" class="gm-speed">' +
        '<em class="gm-speed-v">1.00×</em></label>' +
        '<div class="gm-actions"><button class="gm-btn" data-act="pause">暂停画面</button>' +
        '<button class="gm-btn" data-act="off">关闭全部作弊</button></div>';
      container.appendChild(globalBox);

      var speed = globalBox.querySelector('.gm-speed');
      var speedV = globalBox.querySelector('.gm-speed-v');
      speed.addEventListener('input', function () {
        var v = parseFloat(speed.value);
        speedV.textContent = v.toFixed(2) + '×';
        G.speed(v);
        state.speed = v;
      });
      if (state.speed) { speed.value = state.speed; speedV.textContent = state.speed.toFixed(2) + '×'; G.speed(state.speed); }

      var paused = false;
      globalBox.querySelector('[data-act="pause"]').addEventListener('click', function (e) {
        paused = !paused;
        G.pause(paused);
        e.target.textContent = paused ? '继续画面' : '暂停画面';
      });
      globalBox.querySelector('[data-act="off"]').addEventListener('click', function () {
        self.allOff(id);
        self.render(id, game, container, G, onClose);
        speed.value = 1; speedV.textContent = '1.00×'; G.speed(1); G.pause(false);
        state.speed = 1;
      });

      var list = def.items || [];
      if (!list.length) {
        var empty = document.createElement('div');
        empty.className = 'gm-empty';
        empty.textContent = '这款游戏暂无专用修改项。';
        container.appendChild(empty);
      }

      list.forEach(function (it) {
        if (it.type === 'info') {
          var d = document.createElement('p');
          d.className = 'gm-info';
          d.textContent = it.text;
          container.appendChild(d);
          return;
        }
        if (it.type === 'toggle') {
          var row = document.createElement('div');
          row.className = 'gm-item';
          var on = !!state.on[it.id];
          row.innerHTML = '<div class="gm-txt"><b>' + it.label + '</b>' +
            (it.desc ? '<span>' + it.desc + '</span>' : '') + '</div>' +
            '<button class="gm-switch' + (on ? ' on' : '') + '"><i></i></button>';
          var sw = row.querySelector('.gm-switch');
          sw.addEventListener('click', function () {
            var now = !state.on[it.id];
            state.on[it.id] = now;
            sw.classList.toggle('on', now);
            try {
              if (now) it.on(G); else it.off && it.off(G);
            } catch (e) { G.log('GM 出错：' + e.message); }
          });
          container.appendChild(row);
          if (on) { try { it.on(G); } catch (e) {} }
          return;
        }
        if (it.type === 'button') {
          var b = document.createElement('button');
          b.className = 'gm-row-btn';
          b.innerHTML = '<b>' + it.label + '</b>' + (it.desc ? '<span>' + it.desc + '</span>' : '');
          var running = false;
          b.addEventListener('click', function () {
            if (it.repeat) {
              if (running) return;
              running = true;
              b.classList.add('on');
              it.run(G);
              var t = setInterval(function () { if (!state.on['__' + it.label]) { } try { it.run(G); } catch (e) {} }, it.repeat);
              state.ctl[it.label] = function () { clearInterval(t); running = false; b.classList.remove('on'); };
              // 再点一次关闭
              b.onclick = null;
              b.addEventListener('click', function ce() {
                b.removeEventListener('click', ce);
                var f = state.ctl[it.label];
                if (f) { f(); delete state.ctl[it.label]; }
              }, { once: true });
            } else {
              try { it.run(G); } catch (e) { G.log('GM 出错：' + e.message); }
            }
          });
          container.appendChild(b);
          return;
        }
        if (it.type === 'slider') {
          var r2 = document.createElement('label');
          r2.className = 'gm-row';
          var val = state.slider && state.slider[it.id] !== undefined ? state.slider[it.id] : (it.value !== undefined ? it.value : it.min);
          r2.innerHTML = '<span>' + it.label + '</span>' +
            '<input type="range" min="' + it.min + '" max="' + it.max + '" step="' + (it.step || 1) + '" value="' + val + '">' +
            '<em>' + val + (it.unit || '') + '</em>';
          var inp = r2.querySelector('input');
          var em = r2.querySelector('em');
          inp.addEventListener('input', function () {
            var v = parseFloat(inp.value);
            em.textContent = v + (it.unit || '');
            state.slider = state.slider || {};
            state.slider[it.id] = v;
            try { it.apply(v, G); } catch (e) { G.log('GM 出错：' + e.message); }
          });
          container.appendChild(r2);
          if (it.applyNow !== false) { try { it.apply(val, G); } catch (e) {} }
          return;
        }
        if (it.type === 'select') {
          var r3 = document.createElement('label');
          r3.className = 'gm-row';
          var opts = (it.options || []).map(function (o) {
            return '<option value="' + o.v + '">' + o.label + '</option>';
          }).join('');
          r3.innerHTML = '<span>' + it.label + '</span><select class="gm-select">' + opts + '</select><em></em>';
          var sel = r3.querySelector('select');
          sel.addEventListener('change', function () {
            state.sel = state.sel || {};
            state.sel[it.id] = sel.value;
            try { it.apply(sel.value, G); } catch (e) {}
          });
          container.appendChild(r3);
          if (it.applyNow !== false) { try { it.apply(sel.value, G); } catch (e) {} }
        }
      });

      if (def.note) {
        var n = document.createElement('p');
        n.className = 'gm-note';
        n.textContent = def.note;
        container.appendChild(n);
      }
      return state;
    },

    allOff: function (id) {
      var st = this.active[id];
      var def = this.defs[id];
      if (!st) return;
      if (def && def.items) {
        def.items.forEach(function (it) {
          if (it.type === 'toggle' && st.on[it.id] && it.off) {
            try { it.off(GM.G); } catch (e) {}
          }
        });
      }
      for (var k in st.ctl) { try { st.ctl[k](); } catch (e) {} }
      st.ctl = {};
      st.on = {};
      st.slider = {};
      st.sel = {};
      if (GM.G) { try { GM.G.clear(); } catch (e) {} }
    }
  };

  global.GM = GM;
})(window);
