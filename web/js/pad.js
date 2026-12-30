/* 虚拟按键层：按每款游戏单独配置（games.json 的 pad 字段）
 * 控件类型：
 *   stick  摇杆 -> 八向键盘按键
 *   dpad   十字键 -> 键盘按键
 *   btn    单个按键 / 屏幕点击
 *   cursor 指针盘：aim(环绕瞄准) / trackpad(相对移动) / abs(区域映射)
 */
(function (global) {
  'use strict';

  function el(tag, cls, parent) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (parent) parent.appendChild(e);
    return e;
  }

  function vmin() {
    return Math.min(window.innerWidth, window.innerHeight);
  }

  /* 手指捕获：老 WebView / 合成事件里会抛，抛了也不能把整个 handler 带崩 */
  function capture(node, id) {
    try { if (node.setPointerCapture) node.setPointerCapture(id); } catch (e) {}
  }

  var Pad = {
    controls: [],
    root: null,
    acc: '#6ee7d7',
    settings: { visible: true, opacity: 1, scale: 1 },
    cursorPos: { x: 0, y: 0, has: false },
    dot: null,
    win: null,
    pointers: 'pointer',
    editing: false,
    layout: null,
    onLayout: null,

    build: function (root, cfg, getWin, opts) {
      this.destroy();
      this.root = root;
      this.getWin = getWin || function () { return null; };
      this.editing = false;
      this.layout = (opts && opts.layout) || null;
      this.onLayout = (opts && opts.onLayout) || null;
      cfg = cfg || {};
      this._cfg = cfg;
      /* 转屏后「贴右下角」这类按像素算出来的坐标会跑偏：重算一遍，
         位置仍然以 games.json + 用户自己拖过的布局为准。 */
      if (!this._rz) {
        this._rz = true;
        var selfPad = this;
        window.addEventListener('resize', function () {
          if (!selfPad.root || !selfPad._cfg) return;
          clearTimeout(selfPad._rzT);
          selfPad._rzT = setTimeout(function () {
            if (!selfPad.root) return;
            selfPad.build(selfPad.root, selfPad._cfg, selfPad.getWin, {
              layout: selfPad.layout, onLayout: selfPad.onLayout
            });
          }, 180);
        });
      }
      this.pointers = cfg.pointers || 'pointer';
      this.cursorPos = { x: window.innerWidth / 2, y: window.innerHeight * 0.42, has: false };
      root.innerHTML = '';
      root.style.setProperty('--pad-op', String(this.settings.opacity));
      var list = cfg.controls || [];
      /* 先扫一遍，确认这一款有没有「跳」这种主操作键：有的话，其它主操作键排在它左边，
         两个都不会和大拇指打架。 */
      var u0 = vmin();
      this._hasJump = false;
      this._jumpPx = 0;
      for (var j = 0; j < list.length; j++) {
        if (list[j].role === 'jump') {
          this._hasJump = true;
          this._jumpPx = Math.max(this._jumpPx, (list[j].size || 22) / 100 * u0);
        }
      }
      if (this._hasJump) this._jumpPx = Math.max(this._jumpPx, u0 * 0.30) * this.settings.scale;
      for (var i = 0; i < list.length; i++) {
        this.add(list[i], root, i);
      }
      this.applySettings();
    },

    applySettings: function () {
      if (!this.root) return;
      this.root.style.display = this.settings.visible ? '' : 'none';
      this.root.style.setProperty('--pad-op', String(this.settings.opacity));
      this.root.style.setProperty('--pad-scale', String(this.settings.scale));
    },

    setSettings: function (s) {
      for (var k in s) this.settings[k] = s[k];
      this.applySettings();
    },

    add: function (cfg0, root, index) {
      var self = this;
      var u = vmin();
      var node;
      var cfg = cfg0;
      var big = cfg0.role === 'jump' || cfg0.role === 'primary';
      /* 先按配置算基础尺寸、必要时抬到下限，最后再乘用户设置的整体缩放：
         这样 ⚙ 里把小键调小一圈依然有效，只是不会小到摸不着。 */
      var sizeBase = (cfg0.size || 22) / 100 * u;
      if (big) sizeBase = Math.max(sizeBase, u * (cfg0.role === 'jump' ? 0.30 : 0.27));
      var sizePx = sizeBase * this.settings.scale;

      /* 主操作键（跳/冲刺/出爪）三件事：
       *   1) 给一个尺寸下限，games.json 里写小了也照样拇指大小；
       *   2) 固定贴右下角，横竖屏都不会跑到屏幕外；
       *   3) 和方向键分开摆（方向键在左、主操作键在右），不再混成一堆小圆点。 */
      if (big) {
        var m = u * 0.045;
        var mx = (sizePx / 2 + m) / Math.max(1, window.innerWidth) * 100;
        var my = (sizePx / 2 + m) / Math.max(1, window.innerHeight) * 100;
        var ax;
        if (cfg0.role === 'jump' || !this._hasJump) {
          ax = 100 - mx;
        } else {
          var right = (this._jumpPx + u * 0.03 + sizePx / 2 + m) / Math.max(1, window.innerWidth) * 100;
          ax = 100 - right;
        }
        cfg = {};
        for (var k in cfg0) cfg[k] = cfg0[k];
        cfg.x = ax;
        cfg.y = 100 - my;
      }

      if (cfg.t === 'stick') {
        node = el('div', 'pad-stick', root);
        node.style.left = cfg.x + '%';
        node.style.top = cfg.y + '%';
        node.style.width = node.style.height = sizePx + 'px';
        var knob = el('div', 'pad-knob', node);
        var ring = el('div', 'pad-ring', node);
        if (cfg.label) { var lb = el('span', 'pad-cap', node); lb.textContent = cfg.label; }
        this.bindStick(node, knob, cfg);
      } else if (cfg.t === 'dpad') {
        node = el('div', 'pad-dpad', root);
        node.style.left = cfg.x + '%';
        node.style.top = cfg.y + '%';
        node.style.width = node.style.height = sizePx + 'px';
        var dirs = [['up', '▲'], ['left', '◀'], ['right', '▶'], ['down', '▼']];
        var buttons = {};
        for (var i = 0; i < dirs.length; i++) {
          var b = el('div', 'pad-dir pad-dir-' + dirs[i][0], node);
          b.textContent = dirs[i][1];
          buttons[dirs[i][0]] = b;
        }
        el('div', 'pad-dpad-hub', node);
        /* 整块十字键都是触控面：手指落在哪一格就按哪个方向（斜着同时按两个），
           四个方向格只是「画出来」的，不再各自占一小块点不到的死角。 */
        this.bindDpad(node, buttons, cfg);
      } else if (cfg.t === 'btn') {
        node = el('button', 'pad-btn', root);
        /* 主操作键（跳/冲刺/出爪）单独做得更大、更亮，和方向键分开摆在右下角 */
        if (cfg.role === 'jump' || cfg.role === 'primary') node.classList.add('pad-btn-big');
        node.style.left = cfg.x + '%';
        node.style.top = cfg.y + '%';
        node.style.width = node.style.height = sizePx + 'px';
        node.style.fontSize = Math.max(11, sizePx * 0.3) + 'px';
        node.innerHTML = '<span class="pad-btn-l">' + (cfg.label || '') + '</span>' +
          (cfg.sub ? '<span class="pad-btn-s">' + cfg.sub + '</span>' : '');
        if (cfg.auto) {
          // 按住连续触发（如弹幕连射）
          var timer = null;
          var start = function (e) {
            e.preventDefault();
            self.press(cfg);
            timer = setInterval(function () { self.press(cfg); }, cfg.auto);
          };
          var stop = function () {
            if (timer) { clearInterval(timer); timer = null; }
            self.release(cfg);
          };
          node.addEventListener('pointerdown', start);
          node.addEventListener('pointerup', stop);
          node.addEventListener('pointercancel', stop);
          node.addEventListener('pointerleave', stop);
        } else {
          this.bindPress(node, cfg);
        }
      } else if (cfg.t === 'layer') {
        // 触摸直连区域：手指按在哪，就朝那里发合成指针（适合“指哪打哪”的鼠标游戏）
        node = el('div', 'pad-layer', root);
        node.style.left = (cfg.x || 0) + '%';
        node.style.top = (cfg.y || 0) + '%';
        node.style.width = (cfg.w || 100) + '%';
        node.style.height = (cfg.h || 100) + '%';
        if (cfg.label) {
          var l3 = el('span', 'pad-layer-cap', node);
          l3.textContent = cfg.label;
        }
        this.bindLayer(node, cfg);
      } else if (cfg.t === 'cursor') {
        node = el('div', 'pad-cursor', root);
        node.style.left = cfg.x + '%';
        node.style.top = cfg.y + '%';
        node.style.width = sizePx + 'px';
        node.style.height = sizePx * (cfg.aspect || 1) + 'px';
        if (cfg.label) {
          var l2 = el('span', 'pad-cap', node);
          l2.textContent = cfg.label;
        }
        el('div', 'pad-cursor-cross', node);
        this.bindCursor(node, cfg);
      }

      if (node) {
        node.style.setProperty('--acc', this.acc);
        var base = { x: cfg.x || 0, y: cfg.y || 0 };
        var ov = this.layout && this.layout[index];
        this.controls.push({
          node: node, cfg: cfg, index: index, base: base,
          size: (cfg.t === 'layer') ? 0 : sizePx,
          pos: ov ? { x: ov[0], y: ov[1] } : { x: base.x, y: base.y }
        });
        this.applyPos(this.controls[this.controls.length - 1]);
      }
    },

    applyPos: function (c) {
      var px = Math.max(0, Math.min(100, c.pos.x));
      var py = Math.max(0, Math.min(100, c.pos.y));
      /* 横竖屏比例差得远的时候，按百分比写死的坐标会把控件顶出屏幕，
         这里按控件真实半径再夹一次，保证整块都在屏幕内。 */
      if (c.size) {
        var hx = (c.size / 2) / Math.max(1, window.innerWidth) * 100 + 0.6;
        var hy = (c.size / 2) / Math.max(1, window.innerHeight) * 100 + 0.6;
        px = hx < 50 ? Math.max(hx, Math.min(100 - hx, px)) : 50;
        py = hy < 50 ? Math.max(hy, Math.min(100 - hy, py)) : 50;
      }
      c.node.style.left = px + '%';
      c.node.style.top = py + '%';
    },

    /* 进入/退出“调整按键位置”模式 */
    setEditing: function (on) {
      this.editing = !!on;
      if (!this.root) return;
      this.root.classList.toggle('editing', this.editing);
      for (var i = 0; i < this.controls.length; i++) {
        var c = this.controls[i];
        if (this.editing && !c.dragBound) this.bindDrag(c);
      }
    },

    bindDrag: function (c) {
      var self = this;
      c.dragBound = true;
      var start = null;
      c.node.addEventListener('pointerdown', function (e) {
        if (!self.editing) return;
        e.preventDefault();
        e.stopPropagation();
        capture(c.node, e.pointerId);
        start = { cx: e.clientX, cy: e.clientY, x: c.pos.x, y: c.pos.y, id: e.pointerId };
        c.node.classList.add('dragging');
      }, true);
      c.node.addEventListener('pointermove', function (e) {
        if (!self.editing || !start || e.pointerId !== start.id) return;
        e.preventDefault();
        e.stopPropagation();
        var dx = (e.clientX - start.cx) / window.innerWidth * 100;
        var dy = (e.clientY - start.cy) / window.innerHeight * 100;
        c.pos.x = start.x + dx;
        c.pos.y = start.y + dy;
        self.applyPos(c);
      }, true);
      var end = function (e) {
        if (!self.editing || !start) return;
        start = null;
        c.node.classList.remove('dragging');
        if (self.onLayout) self.onLayout(self.dumpLayout());
      };
      c.node.addEventListener('pointerup', end, true);
      c.node.addEventListener('pointercancel', end, true);
    },

    dumpLayout: function () {
      var out = {};
      for (var i = 0; i < this.controls.length; i++) {
        var c = this.controls[i];
        out[c.index] = [Math.round(c.pos.x * 10) / 10, Math.round(c.pos.y * 10) / 10];
      }
      return out;
    },

    resetLayout: function () {
      for (var i = 0; i < this.controls.length; i++) {
        var c = this.controls[i];
        c.pos = { x: c.base.x, y: c.base.y };
        this.applyPos(c);
      }
      if (this.onLayout) this.onLayout(this.dumpLayout());
    },

    press: function (cfg) {
      var win = this.getWin();
      if (cfg.code) {
        YK.key(win, cfg.code, true);
      } else if (cfg.action === 'click') {
        var p = this.cursorPos;
        YK.click(win, p.x, p.y, this.pointers);
      } else if (cfg.action === 'touchCenter') {
        YK.touch(win, 'touchstart', window.innerWidth / 2, window.innerHeight / 2);
        setTimeout(function () { YK.touch(win, 'touchend', window.innerWidth / 2, window.innerHeight / 2); }, 60);
      }
    },

    release: function (cfg) {
      var win = this.getWin();
      if (cfg.code) YK.key(win, cfg.code, false);
      else if (cfg.action === 'click') YK.pointer(win, 'pointerup', this.cursorPos.x, this.cursorPos.y, this.pointers);
    },

    bindDpad: function (node, buttons, cfg) {
      var self = this;
      var keys = cfg.keys || {};
      var active = {};
      var pid = null;
      var cx = 0, cy = 0, R = 0;

      function set(next) {
        for (var k in keys) {
          var code = keys[k];
          if (!code) continue;
          if (next[k] && !active[k]) { active[k] = 1; YK.key(self.getWin(), code, true); }
          else if (!next[k] && active[k]) { delete active[k]; YK.key(self.getWin(), code, false); }
          if (buttons[k]) buttons[k].classList.toggle('on', !!next[k]);
        }
      }

      function move(e) {
        var nx = (e.clientX - cx) / (R || 1);
        var ny = (e.clientY - cy) / (R || 1);
        if (Math.abs(nx) < 0.24) nx = 0;
        if (Math.abs(ny) < 0.24) ny = 0;
        var next = {};
        if (nx < 0) next.left = 1; else if (nx > 0) next.right = 1;
        if (ny < 0) next.up = 1; else if (ny > 0) next.down = 1;
        set(next);
      }

      node.addEventListener('pointerdown', function (e) {
        if (self.editing) return;
        e.preventDefault();
        e.stopPropagation();
        if (pid !== null) { move(e); return; }
        pid = e.pointerId;
        capture(node, pid);
        node.classList.add('on');
        var r = node.getBoundingClientRect();
        cx = r.left + r.width / 2;
        cy = r.top + r.height / 2;
        R = Math.max(24, Math.min(r.width, r.height) * 0.42);
        move(e);
      });
      node.addEventListener('pointermove', function (e) {
        if (e.pointerId !== pid) return;
        e.preventDefault();
        move(e);
      });
      var end = function (e) {
        if (pid === null || (e && e.pointerId !== undefined && e.pointerId !== pid)) return;
        pid = null;
        node.classList.remove('on');
        set({});
      };
      node.addEventListener('pointerup', end);
      node.addEventListener('pointercancel', end);
    },

    bindPress: function (node, cfg) {
      var self = this;
      var active = false;
      var down = function (e) {
        if (self.editing) return;
        e.preventDefault();
        e.stopPropagation();
        if (active) return;
        active = true;
        node.classList.add('on');
        self.press(cfg);
      };
      var up = function (e) {
        if (e) { e.preventDefault(); e.stopPropagation(); }
        if (!active) return;
        active = false;
        node.classList.remove('on');
        self.release(cfg);
      };
      node.addEventListener('pointerdown', down);
      node.addEventListener('pointerup', up);
      node.addEventListener('pointercancel', up);
      node.addEventListener('pointerleave', up);
    },

    bindLayer: function (node, cfg) {
      var self = this;
      var pid = null;
      var last = { x: 0, y: 0 };
      var moved = 0, downAt = 0;
      var downPos = { x: 0, y: 0 };

      function pos(e) {
        var r = node.getBoundingClientRect();
        return { x: e.clientX, y: e.clientY };
      }

      node.addEventListener('pointerdown', function (e) {
        if (self.editing) return;
        e.preventDefault();
        e.stopPropagation();
        if (pid !== null) return;
        pid = e.pointerId;
        capture(node, pid);
        var p = pos(e);
        last = p; downPos = p; moved = 0; downAt = Date.now();
        var win = self.getWin();
        YK.pointer(win, 'pointermove', p.x, p.y, self.pointers);
        YK.pointer(win, 'pointerdown', p.x, p.y, self.pointers);
        node.classList.add('on');
      });

      node.addEventListener('pointermove', function (e) {
        if (e.pointerId !== pid) return;
        e.preventDefault();
        var p = pos(e);
        moved += Math.abs(p.x - last.x) + Math.abs(p.y - last.y);
        last = p;
        YK.pointer(self.getWin(), 'pointermove', p.x, p.y, self.pointers);
      });

      var up = function (e) {
        if (pid === null) return;
        pid = null;
        node.classList.remove('on');
        var win = self.getWin();
        var p = last;
        YK.pointer(win, 'pointerup', p.x, p.y, self.pointers);
        // 轻点（几乎没移动）再补一次点击，照顾只认 click 的界面
        if (cfg.tap && moved < 10 && Date.now() - downAt < 300) {
          try {
            var doc = win.document;
            var el = doc.elementFromPoint(p.x, p.y);
            if (el && el.click) el.click();
          } catch (err) {}
        }
      };
      node.addEventListener('pointerup', up);
      node.addEventListener('pointercancel', up);
    },

    bindStick: function (node, knob, cfg) {
      var self = this;
      var keys = cfg.keys || {};
      var exact = !!cfg.exact;      // 只允许单方向（平台跳跃更稳）
      var pid = null;
      var active = {};
      var cx = 0, cy = 0, R = 0;

      function setKeys(next) {
        for (var k in keys) {
          var code = keys[k];
          if (!code) continue;
          if (next[k] && !active[k]) { active[k] = 1; YK.key(self.getWin(), code, true); }
          else if (!next[k] && active[k]) { delete active[k]; YK.key(self.getWin(), code, false); }
        }
      }

      function move(e) {
        var dx = e.clientX - cx, dy = e.clientY - cy;
        var len = Math.sqrt(dx * dx + dy * dy);
        var dead = R * 0.28;
        var nx = 0, ny = 0;
        if (len > dead) {
          var cl = Math.min(len, R);
          nx = (dx / len) * (cl / R);
          ny = (dy / len) * (cl / R);
          knob.style.transform = 'translate(' + (dx / len * Math.min(len, R) * 0.62) + 'px,' + (dy / len * Math.min(len, R) * 0.62) + 'px)';
        } else {
          knob.style.transform = 'translate(0,0)';
        }
        var next = {};
        var th = exact ? 0.55 : 0.38;
        if (nx < -th) next.left = 1;
        if (nx > th) next.right = 1;
        if (ny < -th) next.up = 1;
        if (ny > th) next.down = 1;
        if (exact && (next.left || next.right) && (next.up || next.down)) {
          // 取主轴
          if (Math.abs(nx) >= Math.abs(ny)) { next.up = 0; next.down = 0; }
          else { next.left = 0; next.right = 0; }
        }
        setKeys(next);
      }

      node.addEventListener('pointerdown', function (e) {
        if (self.editing) return;
        e.preventDefault();
        if (pid !== null) return;
        pid = e.pointerId;
        capture(node, pid);
        node.classList.add('on');
        var r = node.getBoundingClientRect();
        cx = r.left + r.width / 2;
        cy = r.top + r.height / 2;
        R = r.width / 2;
        move(e);
      });
      node.addEventListener('pointermove', function (e) {
        if (e.pointerId !== pid) return;
        e.preventDefault();
        move(e);
      });
      var end = function (e) {
        if (pid === null || (e && e.pointerId !== undefined && e.pointerId !== pid)) return;
        pid = null;
        node.classList.remove('on');
        knob.style.transform = 'translate(0,0)';
        setKeys({});
      };
      node.addEventListener('pointerup', end);
      node.addEventListener('pointercancel', end);
      this._stickEnd = end;
    },

    bindCursor: function (node, cfg) {
      var self = this;
      var mode = cfg.mode || 'aim';
      var fire = cfg.fire || 'none';
      var pid = null;
      var origin = { x: 0, y: 0 };
      var last = { x: 0, y: 0 };
      var moved = 0, downAt = 0, down = false;
      var R = 0;

      function emitMove(x, y, dx, dy) {
        YK.pointer(self.getWin(), 'pointermove', x, y, self.pointers, { movementX: dx, movementY: dy, pointerType: 'mouse' });
      }
      function showDot(x, y) {
        self.cursorPos.x = x; self.cursorPos.y = y; self.cursorPos.has = true;
        if (!self.dot) {
          self.dot = document.createElement('div');
          self.dot.className = 'pad-dot';
          document.body.appendChild(self.dot);
        }
        self.dot.style.display = '';
        self.dot.style.left = x + 'px';
        self.dot.style.top = y + 'px';
      }

      node.addEventListener('pointerdown', function (e) {
        if (self.editing) return;
        e.preventDefault();
        e.stopPropagation();
        if (pid !== null) return;
        pid = e.pointerId;
        capture(node, pid);
        node.classList.add('on');
        var r = node.getBoundingClientRect();
        origin.x = e.clientX; origin.y = e.clientY;
        last.x = e.clientX; last.y = e.clientY;
        moved = 0; downAt = Date.now();
        var vw = window.innerWidth, vh = window.innerHeight;
        if (mode === 'aim') {
          R = Math.max(60, Math.min(vw, vh) * (cfg.radius || 0.34));
        }
        if (mode === 'abs') {
          // 指针盘坐标映射到整屏（可配置映射区域）
          var gx = (e.clientX - r.left) / r.width;
          var gy = (e.clientY - r.top) / r.height;
          var map = cfg.map || { x: 0, y: 0, w: 1, h: 1 };
          var px = (map.x + gx * map.w) * vw;
          var py = (map.y + gy * map.h) * vh;
          showDot(px, py);
          emitMove(px, py, 0, 0);
        } else if (mode === 'trackpad') {
          showDot(self.cursorPos.x, self.cursorPos.y);
          emitMove(self.cursorPos.x, self.cursorPos.y, 0, 0);
        } else if (mode === 'aim') {
          showDot(vw / 2, vh / 2);
          emitMove(vw / 2, vh / 2, 0, 0);
        }
        if (fire === 'hold') {
          down = true;
          YK.pointer(self.getWin(), 'pointerdown', self.cursorPos.x, self.cursorPos.y, self.pointers);
        }
      });

      node.addEventListener('pointermove', function (e) {
        if (e.pointerId !== pid) return;
        e.preventDefault();
        var dx = e.clientX - last.x, dy = e.clientY - last.y;
        moved += Math.abs(dx) + Math.abs(dy);
        last.x = e.clientX; last.y = e.clientY;
        var vw = window.innerWidth, vh = window.innerHeight;
        var px, py;
        if (mode === 'aim') {
          var ox = e.clientX - origin.x, oy = e.clientY - origin.y;
          var len = Math.sqrt(ox * ox + oy * oy);
          if (len < 6) { px = vw / 2; py = vh / 2; }
          else {
            var k = Math.min(len, R) / R;
            px = vw / 2 + (ox / len) * R * k;
            py = vh / 2 + (oy / len) * R * k;
          }
        } else if (mode === 'abs') {
          var r = node.getBoundingClientRect();
          var gx = (e.clientX - r.left) / r.width;
          var gy = (e.clientY - r.top) / r.height;
          var map = cfg.map || { x: 0, y: 0, w: 1, h: 1 };
          px = (map.x + gx * map.w) * vw;
          py = (map.y + gy * map.h) * vh;
        } else {
          var sp = cfg.speed || 1.6;
          px = Math.min(vw - 2, Math.max(2, self.cursorPos.x + dx * sp));
          py = Math.min(vh - 2, Math.max(2, self.cursorPos.y + dy * sp));
        }
        showDot(px, py);
        emitMove(px, py, dx, dy);
      });

      function up(e) {
        if (pid === null) return;
        pid = null;
        node.classList.remove('on');
        var win = self.getWin();
        if (fire === 'hold' && down) {
          down = false;
          YK.pointer(win, 'pointerup', self.cursorPos.x, self.cursorPos.y, self.pointers);
        }
        if (fire === 'tap' && moved < 14 && Date.now() - downAt < 320) {
          YK.pointer(win, 'pointerdown', self.cursorPos.x, self.cursorPos.y, self.pointers);
          setTimeout(function () {
            YK.pointer(win, 'pointerup', self.cursorPos.x, self.cursorPos.y, self.pointers);
          }, 40);
        }
        if (cfg.recenter && mode === 'aim') {
          showDot(window.innerWidth / 2, window.innerHeight / 2);
          emitMove(window.innerWidth / 2, window.innerHeight / 2, 0, 0);
        }
        if (self.dot && !cfg.keepDot) self.dot.style.display = 'none';
      }
      node.addEventListener('pointerup', up);
      node.addEventListener('pointercancel', up);
    },

    destroy: function () {
      for (var i = 0; i < this.controls.length; i++) {
        var c = this.controls[i];
        if (c.node && c.node.parentNode) c.node.parentNode.removeChild(c.node);
      }
      this.controls = [];
      if (this.dot && this.dot.parentNode) this.dot.parentNode.removeChild(this.dot);
      this.dot = null;
      if (this.root) this.root.innerHTML = '';
    }
  };

  global.Pad = Pad;
})(window);
