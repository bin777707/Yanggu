/* 合成键盘 / 指针 / 触摸事件（跨 iframe 注入） */
(function (global) {
  'use strict';

  var CODE = {
    Space: [32, ' '], Enter: [13, 'Enter'], Escape: [27, 'Escape'], Tab: [9, 'Tab'],
    Backspace: [8, 'Backspace'], ShiftLeft: [16, 'Shift'], ControlLeft: [17, 'Control'],
    AltLeft: [18, 'Alt'], ArrowLeft: [37, 'ArrowLeft'], ArrowUp: [38, 'ArrowUp'],
    ArrowRight: [39, 'ArrowRight'], ArrowDown: [40, 'ArrowDown'], Backquote: [192, '`'],
    Minus: [189, '-'], Equal: [187, '='], BracketLeft: [219, '['], BracketRight: [221, ']'],
    Semicolon: [186, ';'], Quote: [222, "'"], Comma: [188, ','], Period: [190, '.'],
    Slash: [191, '/'], Backslash: [220, '\\']
  };
  for (var i = 0; i < 26; i++) {
    var ch = String.fromCharCode(65 + i);
    CODE['Key' + ch] = [65 + i, ch.toLowerCase()];
  }
  for (var d = 0; d <= 9; d++) {
    CODE['Digit' + d] = [48 + d, String(d)];
  }
  var F = 1;
  for (F = 1; F <= 12; F++) CODE['F' + F] = [111 + F, 'F' + F];

  function meta(code) {
    return CODE[code] || [0, code];
  }

  function keyEvent(win, doc, type, code) {
    var m = meta(code);
    var keyCode = m[0], key = m[1];
    var ev;
    try {
      ev = new win.KeyboardEvent(type, {
        key: key, code: code, keyCode: keyCode, which: keyCode, charCode: 0,
        bubbles: true, cancelable: true, composed: true, view: win
      });
    } catch (e) {
      ev = doc.createEvent('Event');
      ev.initEvent(type, true, true);
      ev.key = key; ev.code = code;
    }
    // 老游戏只读 which / keyCode，必要时直接挂到实例上
    try { if (ev.keyCode !== keyCode) Object.defineProperty(ev, 'keyCode', { value: keyCode }); } catch (e) {}
    try { if (ev.which !== keyCode) Object.defineProperty(ev, 'which', { value: keyCode }); } catch (e) {}
    try { if (ev.charCode !== 0) Object.defineProperty(ev, 'charCode', { value: 0 }); } catch (e) {}
    return ev;
  }

  /* 按下的键记录，重开/退出时统一释放，避免卡键 */
  var heldByFrame = new WeakMap();

  function targetAt(doc, x, y) {
    try {
      var el = doc.elementFromPoint(x, y);
      if (el) return el;
    } catch (e) {}
    return doc.body || doc.documentElement;
  }

  function mkPointer(win, type, x, y, extra) {
    var init = {
      bubbles: true, cancelable: true, composed: true, view: win,
      clientX: x, clientY: y, pageX: x, pageY: y, screenX: x, screenY: y,
      button: 0, buttons: type === 'pointerup' ? 0 : 1,
      pointerId: 1, pointerType: (extra && extra.pointerType) || 'mouse',
      isPrimary: true, width: 1, height: 1, pressure: type === 'pointerup' ? 0 : 0.5,
      movementX: (extra && extra.movementX) || 0, movementY: (extra && extra.movementY) || 0
    };
    var ev;
    try {
      ev = new win.PointerEvent(type, init);
    } catch (e) {
      try {
        ev = new win.MouseEvent(type, init);
      } catch (e2) {
        ev = win.document.createEvent('MouseEvents');
        ev.initMouseEvent(type, true, true, win, 0, x, y, x, y, false, false, false, false, 0, null);
      }
    }
    return ev;
  }

  function mkMouse(win, type, x, y, extra) {
    var init = {
      bubbles: true, cancelable: true, composed: true, view: win,
      clientX: x, clientY: y, pageX: x, pageY: y, screenX: x, screenY: y,
      button: 0, buttons: type === 'mouseup' ? 0 : 1,
      movementX: (extra && extra.movementX) || 0, movementY: (extra && extra.movementY) || 0
    };
    var ev;
    try {
      ev = new win.MouseEvent(type, init);
    } catch (e) {
      ev = win.document.createEvent('MouseEvents');
      ev.initMouseEvent(type, true, true, win, 0, x, y, x, y, false, false, false, false, 0, null);
    }
    return ev;
  }

  function mkTouch(win, type, x, y) {
    var doc = win.document;
    var target = targetAt(doc, x, y);
    var touch;
    try {
      touch = new win.Touch({
        identifier: 1, target: target,
        clientX: x, clientY: y, pageX: x, pageY: y, screenX: x, screenY: y,
        radiusX: 8, radiusY: 8, force: 1
      });
    } catch (e) {
      touch = { identifier: 1, target: target, clientX: x, clientY: y, pageX: x, pageY: y };
    }
    var up = type === 'touchend' || type === 'touchcancel';
    var init = {
      bubbles: true, cancelable: true, composed: true, view: win,
      touches: up ? [] : [touch],
      targetTouches: up ? [] : [touch],
      changedTouches: [touch]
    };
    try {
      return new win.TouchEvent(type, init);
    } catch (e) {
      var ev = doc.createEvent('Event');
      ev.initEvent(type, true, true);
      ev.touches = init.touches; ev.targetTouches = init.targetTouches; ev.changedTouches = init.changedTouches;
      return ev;
    }
  }

  /* 统一发射：target 为命中点元素，带冒泡，document / window 上的监听器都能收到 */
  function fire(win, ev, type, x, y) {
    var doc = win.document;
    var el = (x === undefined) ? (doc.body || doc.documentElement) : targetAt(doc, x, y);
    try { el.dispatchEvent(ev); } catch (e) {
      try { doc.dispatchEvent(ev); } catch (e2) {}
    }
  }

  var YK = {
    CODE: CODE,
    meta: meta,
    /* 键盘 */
    key: function (win, code, down) {
      if (!win || !win.document) return;
      var doc = win.document;
      var ev = keyEvent(win, doc, down ? 'keydown' : 'keyup', code);
      var held = heldByFrame.get(win);
      if (!held) { held = {}; heldByFrame.set(win, held); }
      if (down) held[code] = 1; else delete held[code];
      var t = doc.activeElement && doc.activeElement !== doc.body ? doc.activeElement : targetAt(doc, 1, 1);
      try { (t || doc).dispatchEvent(ev); } catch (e) { try { doc.dispatchEvent(ev); } catch (e2) {} }
    },
    tap: function (win, code, ms) {
      YK.key(win, code, true);
      setTimeout(function () { YK.key(win, code, false); }, ms || 60);
    },
    releaseAll: function (win) {
      var held = heldByFrame.get(win);
      if (!held) return;
      for (var k in held) YK.key(win, k, false);
      heldByFrame.clear();
    },
    /* 指针：kind = pointer | mouse | both */
    pointer: function (win, type, x, y, kind, extra) {
      if (!win || !win.document) return;
      kind = kind || 'pointer';
      var mapType = type; // pointerdown / pointermove / pointerup
      if (kind === 'mouse' || kind === 'both') {
        var mt = mapType.replace('pointer', 'mouse');
        fire(win, mkMouse(win, mt, x, y, extra), mt, x, y);
      }
      if (kind === 'pointer' || kind === 'both') {
        fire(win, mkPointer(win, mapType, x, y, extra), mapType, x, y);
      }
    },
    click: function (win, x, y, kind) {
      YK.pointer(win, 'pointermove', x, y, kind);
      YK.pointer(win, 'pointerdown', x, y, kind);
      setTimeout(function () {
        YK.pointer(win, 'pointerup', x, y, kind);
      }, 40);
    },
    touch: function (win, type, x, y) {
      if (!win || !win.document) return;
      fire(win, mkTouch(win, type, x, y), type, x, y);
    },
    wheel: function (win, x, y, dy) {
      if (!win || !win.document) return;
      var ev;
      try {
        ev = new win.WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: x, clientY: y, deltaY: dy, deltaMode: 0 });
      } catch (e) { return; }
      fire(win, ev, 'wheel', x, y);
    }
  };

  global.YK = YK;
})(window);
