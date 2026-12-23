// ==UserScript==
// @name         网页源码抓取器（单文件打包 source.txt）
// @namespace    https://github.com/bin777707/Yanggu
// @version      1.0.0
// @description  抓取当前页 + 同源 iframe 页面 + 自动发现的 JS/CSS/JSON/HTML 文本资源，并监听动态加载；一键打包成一个 source.txt（及 JSON 清单）下载。仅用于你有权访问/分析的站点学习研究。
// @author       Yanggu
// @match        http://huahaifeichi.com/*
// @match        https://huahaifeichi.com/*
// @grant        none
// @run-at       document-idle
// @noframes
// ==/UserScript==
//
// 用法：
// 1) 在浏览器装好 Tampermonkey（油猴）后，把本文件内容粘贴新建脚本并保存（或直接打开本 .user.js 让油猴安装）。
// 2) 打开目标页（例如化海飞驰首页 https://huahaifeichi.com/index.html ，再点进《排布大师》）。
//    也可以直接打开 iframe 的直达页：https://huahaifeichi.com/course/paibu.html?v=7
// 3) 点右下角「⬇源码」按钮 → 保持「监听动态加载」开着 → 在页面里点进目标功能（如开始闯关）等加载完 → 点「抓取并下载 source.txt」。
// 4) 把下载的 source.txt 放到 Drive 的 paibu 文件夹（替换旧的那份不完整的：旧版只抓到了首页壳、没抓到 iframe 里的排布页本体和外链 JS）。
// 想抓其他站点：把上面两行 @match 改成 // @match *://*/* 即可。

(function () {
  'use strict';

  var BTN_ID = '__pgrab_btn';
  var PANEL_ID = '__pgrab_panel';
  var observedUrls = new Set();
  var perfObs = null;
  var mutObs = null;
  var watching = false;
  var lastExport = null; // {txt, json, manifest}
  window.__pageGrabberLastExport = null;

  var TEXT_EXT = /\.(js|mjs|cjs|css|json|txt|html?|xml|svg|md)(\?.*)?(#.*)?$/i;
  var MAX_FILE_CHARS = 2000000;

  function $(id) { return document.getElementById(id); }
  function log(msg) {
    var pre = $(PANEL_ID + '_log');
    var line = '[' + new Date().toLocaleTimeString('zh-CN', { hour12: false }) + '] ' + msg;
    if (pre) { pre.textContent += line + '\n'; pre.scrollTop = pre.scrollHeight; }
  }
  function opt(id) { var el = $(id); return !!(el && el.checked); }
  function absUrl(raw, base) {
    try { return new URL(raw, base).href; } catch (e) { return null; }
  }
  function extType(url) {
    var m = String(url).split(/[?#]/)[0].match(/\.([a-z0-9]+)$/i);
    return m ? m[1].toLowerCase() : '';
  }

  /* 序列化一份文档（剔掉本脚本注入的面板，避免把抓取器自身打进包里） */
  function serializeDoc(doc) {
    var clone = doc.documentElement.cloneNode(true);
    clone.querySelectorAll('[id^="__pgrab"]').forEach(function (n) { n.remove(); });
    clone.querySelectorAll('style').forEach(function (n) {
      if ((n.textContent || '').indexOf('__pgrab_btn') >= 0) n.remove();
    });
    return '<!DOCTYPE html>\n' + clone.outerHTML;
  }

  function collectFromDoc(doc, baseUrl, into) {
    if (!doc) return;
    doc.querySelectorAll('script[src]').forEach(function (el) {
      var u = absUrl(el.getAttribute('src'), baseUrl);
      if (u) into.add(u);
    });
    doc.querySelectorAll('link[href]').forEach(function (el) {
      var rel = (el.getAttribute('rel') || '').toLowerCase();
      if (rel.indexOf('stylesheet') >= 0 || rel.indexOf('preload') >= 0 || rel.indexOf('modulepreload') >= 0) {
        var u2 = absUrl(el.getAttribute('href'), baseUrl);
        if (u2) into.add(u2);
      }
    });
    try {
      performance.getEntriesByType('resource').forEach(function (en) {
        if (en && en.name && absUrl(en.name, baseUrl)) into.add(en.name);
      });
    } catch (e) {}
  }

  function filterTextUrls(urls, sameOriginOnly, baseUrl) {
    var out = [];
    urls.forEach(function (u) {
      var parsed;
      try { parsed = new URL(u); } catch (e) { return; }
      if (sameOriginOnly && parsed.origin !== window.location.origin && u.indexOf(baseUrl) !== 0) {
        /* 跨源默认跳过（日志提示），除非关掉同源限制 */
        return;
      }
      if (TEXT_EXT.test(parsed.pathname) || TEXT_EXT.test(u)) out.push(u);
    });
    return out;
  }

  function fetchText(url) {
    var useFetch = (typeof fetch === 'function') ? fetch : null;
    var p;
    if (useFetch) {
      p = useFetch.call(window, url, { credentials: 'include', cache: 'no-store' }).then(function (res) {
        return res.text().then(function (txt) {
          return { status: res.status, ok: res.ok, content: truncate(txt) };
        });
      });
    } else {
      p = new Promise(function (resolve, reject) {
        var xhr = new XMLHttpRequest();
        xhr.open('GET', url, true);
        xhr.withCredentials = true;
        xhr.onload = function () { resolve({ status: xhr.status, ok: xhr.status >= 200 && xhr.status < 300, content: truncate(xhr.responseText || '') }); };
        xhr.onerror = function () { reject(new Error('XHR failed')); };
        xhr.send();
      });
    }
    return p.catch(function (err) {
      return { status: 0, ok: false, content: '', error: String(err && err.message || err) };
    });
  }
  function truncate(txt) {
    if (txt.length <= MAX_FILE_CHARS) return txt;
    return txt.slice(0, MAX_FILE_CHARS) + '\n\n[已截断：原文共 ' + txt.length + ' 字符，本文件只保留前 ' + MAX_FILE_CHARS + ' 字符]';
  }

  function downloadText(filename, text, mime) {
    window.__pageGrabberLastExport = lastExport;
    try {
      var blob = new Blob([text], { type: (mime || 'text/plain') + ';charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) {} }, 800);
      return true;
    } catch (e) {
      log('下载失败（' + e.message + '）— 内容已暂存在 window.__pageGrabberLastExport，可在控制台取用。');
      return false;
    }
  }

  function startWatching() {
    if (watching) return;
    watching = true;
    try {
      if (typeof PerformanceObserver === 'function') {
        perfObs = new PerformanceObserver(function (list) {
          list.getEntries().forEach(function (en) {
            if (en && en.name && !observedUrls.has(en.name)) {
              observedUrls.add(en.name);
              log('动态资源: ' + en.name);
            }
          });
        });
        perfObs.observe({ type: 'resource', buffered: true });
      }
    } catch (e) { log('PerformanceObserver 不可用：' + e.message); }
    try {
      mutObs = new MutationObserver(function (muts) {
        muts.forEach(function (mu) {
          if (mu.type === 'attributes') {
            var t = mu.target;
            if (t && t.closest && t.closest('#' + PANEL_ID)) return;
            var raw = t.getAttribute && (t.getAttribute('src') || t.getAttribute('href'));
            if (raw) {
              var u = absUrl(raw, location.href);
              if (u && !observedUrls.has(u)) { observedUrls.add(u); log('动态资源(DOM): ' + u); }
            }
          }
          (mu.addedNodes || []).forEach(function (n) {
            if (n.nodeType !== 1) return;
            if (n.closest && n.closest('#' + PANEL_ID)) return;
            var els = [];
            if (n.matches && n.matches('[src],[href]')) els.push(n);
            if (n.querySelectorAll) n.querySelectorAll('[src],[href]').forEach(function (x) { els.push(x); });
            els.forEach(function (x) {
              var raw2 = x.getAttribute && (x.getAttribute('src') || x.getAttribute('href'));
              if (!raw2) return;
              var u2 = absUrl(raw2, location.href);
              if (u2 && !observedUrls.has(u2)) { observedUrls.add(u2); log('动态资源(DOM): ' + u2); }
            });
          });
        });
      });
      mutObs.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'href'] });
    } catch (e) { log('MutationObserver 不可用：' + e.message); }
    log('已开始监听动态加载：现在去页面里点进目标功能（比如开始闯关），加载到的新 JS/CSS/页面都会被记下。');
  }
  function stopWatching() {
    if (perfObs) { try { perfObs.disconnect(); } catch (e) {} perfObs = null; }
    if (mutObs) { try { mutObs.disconnect(); } catch (e) {} mutObs = null; }
    watching = false;
    log('已停止监听（已记到的资源仍会在下次抓取时一并打包）。');
  }

  async function collectAll() {
    var sameOriginOnly = opt(PANEL_ID + '_sameOrigin');
    var includeIframe = opt(PANEL_ID + '_iframe');
    var includeLinked = opt(PANEL_ID + '_linked');
    var includeStorage = opt(PANEL_ID + '_storage');
    var storageValues = opt(PANEL_ID + '_storageVal');

    var files = []; // {url,type,status,bytes,note,content}
    var docUrls = new Set();
    var docs = [];

    function addDoc(url, doc, note) {
      if (!doc || docUrls.has(url)) return;
      docUrls.add(url);
      docs.push({ url: url, doc: doc });
      var content = serializeDoc(doc);
      files.push({ url: url, type: 'document', status: 200, bytes: content.length, note: note || '', content: content });
    }

    addDoc(location.href, document, '当前页面');
    log('已抓当前页：' + location.href);

    var crossOriginFrames = [];
    if (includeIframe) {
      document.querySelectorAll('iframe').forEach(function (el) {
        var src = el.getAttribute('src') || '';
        try {
          var w = el.contentWindow;
          var d = w && w.document;
          if (d && d.URL && d.URL !== 'about:blank') {
            addDoc(d.URL, d, '同源 iframe#' + (el.id || ''));
            log('已抓 iframe 文档：' + d.URL);
          } else if (src) {
            crossOriginFrames.push(absUrl(src, location.href));
          }
        } catch (e) {
          if (src) crossOriginFrames.push(absUrl(src, location.href));
          log('iframe 跨源无法直接读 DOM：' + src);
        }
      });
    }

    /* 外链文本资源（JS/CSS/JSON/TXT/HTML/XML/SVG） */
    var urlSet = new Set();
    if (includeLinked) docs.forEach(function (d) { collectFromDoc(d.doc, d.url, urlSet); });
    observedUrls.forEach(function (u) { urlSet.add(u); });
    crossOriginFrames.forEach(function (u) { if (u) urlSet.add(u); });
    var toFetch = filterTextUrls(urlSet, sameOriginOnly, location.origin)
      .filter(function (u) { return !docUrls.has(u); });
    /* 性能条目里同源的 fetch/XHR JSON 接口也一并尝试（文本类） */
    log('待抓外链文本资源 ' + toFetch.length + ' 个…');

    for (var i = 0; i < toFetch.length; i++) {
      var u = toFetch[i];
      var r = await fetchText(u);
      files.push({
        url: u, type: extType(u) || 'text', status: r.status,
        bytes: (r.content || '').length,
        note: r.error ? ('抓取失败: ' + r.error) : (r.ok ? '' : 'HTTP ' + r.status),
        content: r.content || ''
      });
      log((r.ok ? '✓ ' : '✗ ') + u + ' (' + (r.content || '').length + ' 字符' + (r.error ? ', ' + r.error : '') + ')');
    }

    /* 图片等二进制只记清单不抓内容 */
    var images = [];
    docs.forEach(function (d) {
      d.doc.querySelectorAll('img[src]').forEach(function (el) {
        var u3 = absUrl(el.getAttribute('src'), d.url);
        if (u3) images.push(u3);
      });
    });

    /* 内联 script/style 清单（内容已在页面 HTML 里，这里只登记位置与大小） */
    var inline = [];
    docs.forEach(function (d) {
      d.doc.querySelectorAll('script:not([src])').forEach(function (el, idx) {
        inline.push({ doc: d.url, kind: 'inline-script', index: idx + 1, bytes: (el.textContent || '').length });
      });
      d.doc.querySelectorAll('style').forEach(function (el, idx) {
        inline.push({ doc: d.url, kind: 'style', index: idx + 1, bytes: (el.textContent || '').length });
      });
    });

    /* 存储键（默认只记键名；值需单独勾选，且作截断处理） */
    var storage = null;
    if (includeStorage) {
      storage = { local: {}, session: {} };
      function dump(store, into) {
        try {
          for (var k = 0; k < store.length; k++) {
            var key = store.key(k);
            if (storageValues) {
              var v = store.getItem(key) || '';
              into[key] = v.length > 1000 ? v.slice(0, 1000) + '…[截断，总长 ' + v.length + ']' : v;
            } else {
              into[key] = '[值未抓取（未勾选含值）]';
            }
          }
        } catch (e) { into['__error__'] = String(e && e.message || e); }
      }
      dump(localStorage, storage.local);
      dump(sessionStorage, storage.session);
    }

    var manifest = {
      capturedAt: new Date().toISOString(),
      page: { url: location.href, title: document.title },
      userAgent: navigator.userAgent,
      options: { includeIframe: includeIframe, includeLinked: includeLinked, sameOriginOnly: sameOriginOnly, includeStorage: includeStorage, storageValues: storageValues },
      files: files.map(function (f) { return { url: f.url, type: f.type, status: f.status, bytes: f.bytes, note: f.note }; }),
      images: images,
      inline: inline,
      observedDynamic: Array.from(observedUrls),
      storage: storage
    };

    var lines = [];
    lines.push('# 网页源码抓取报告');
    lines.push('# 页面: ' + location.href + '  标题: ' + document.title);
    lines.push('# 抓取时间: ' + manifest.capturedAt);
    lines.push('# 文件数: ' + files.length + '（文档 ' + docs.length + ' + 外链资源 ' + Math.max(0, files.length - docs.length) + '）');
    lines.push('# 清单:');
    files.forEach(function (f, idx) {
      lines.push('#   ' + (idx + 1) + '. [' + f.type + '] ' + f.url + ' （' + f.bytes + ' 字符' + (f.note ? ', ' + f.note : '') + '）');
    });
    lines.push('# 图片资源（仅清单，未抓二进制）: ' + images.length + ' 个');
    lines.push('# 内联 script/style: ' + inline.length + ' 处（内容已含在对应页面 HTML 中）');
    lines.push('# 说明: 每份文件以 ===== FILE: <URL> ===== 分隔；二进制图片请按清单 URL 自行到原站查看/下载。');
    lines.push('');
    files.forEach(function (f) {
      lines.push('');
      lines.push('===== FILE: ' + f.url + ' =====');
      lines.push(f.content || '');
      lines.push('===== END: ' + f.url + ' =====');
    });
    var txt = lines.join('\n');
    var json = JSON.stringify({ manifest: manifest, files: files }, null, 2);
    lastExport = { txt: txt, json: json, manifest: manifest };
    window.__pageGrabberLastExport = lastExport;
    log('抓取完成：共 ' + files.length + ' 份文件、约 ' + txt.length + ' 字符。点下方按钮即可下载。');
    return lastExport;
  }

  /* ---------- 面板 UI ---------- */
  var CSS = ''
    + '#__pgrab_btn{position:fixed;right:14px;bottom:calc(18px + env(safe-area-inset-bottom));z-index:2147483647;'
    + 'background:#12283f;color:#e8f3fb;border:1.5px solid #38d6f5;border-radius:999px;padding:12px 18px;'
    + 'font-size:16px;font-weight:700;box-shadow:0 8px 24px rgba(0,0,0,.5);cursor:pointer;font-family:inherit}'
    + '#' + PANEL_ID + '{position:fixed;left:10px;right:10px;bottom:calc(76px + env(safe-area-inset-bottom));z-index:2147483647;'
    + 'background:#0c1c2e;color:#e8f3fb;border:1.5px solid #2a4d6e;border-radius:16px;padding:14px;'
    + 'max-height:72vh;overflow:auto;font-size:14px;line-height:1.5;box-shadow:0 18px 50px rgba(0,0,0,.6);font-family:inherit}'
    + '#' + PANEL_ID + ' h3{margin:0 0 8px;font-size:16px}'
    + '#' + PANEL_ID + ' label{display:flex;align-items:center;gap:8px;margin:7px 0;min-height:36px}'
    + '#' + PANEL_ID + ' input[type=checkbox]{width:20px;height:20px;accent-color:#38d6f5}'
    + '#' + PANEL_ID + ' .row{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0}'
    + '#' + PANEL_ID + ' button{flex:1 1 44%;min-height:46px;border-radius:12px;border:1px solid #2a4d6e;'
    + 'background:#12283f;color:#e8f3fb;font-size:15px;font-weight:700;cursor:pointer;font-family:inherit}'
    + '#' + PANEL_ID + ' button.primary{background:linear-gradient(90deg,#2563eb,#7c3aed);border:none;color:#fff}'
    + '#' + PANEL_ID + '_log{background:#061524;border:1px solid #1c3d5c;border-radius:10px;padding:8px;'
    + 'height:150px;overflow:auto;white-space:pre-wrap;word-break:break-all;font-size:12px;color:#9db8cc;margin:8px 0 0}';

  function buildUI() {
    if ($(BTN_ID)) return;
    var style = document.createElement('style');
    style.textContent = CSS;
    (document.head || document.documentElement).appendChild(style);

    var btn = document.createElement('button');
    btn.id = BTN_ID;
    btn.type = 'button';
    btn.textContent = '⬇ 抓源码';
    document.body.appendChild(btn);

    var panel = document.createElement('div');
    panel.id = PANEL_ID;
    panel.style.display = 'none';
    panel.innerHTML =
      '<h3>网页源码抓取器</h3>' +
      '<div style="color:#9db8cc;font-size:13px">建议：保持监听 → 在页面里点进排布大师/开始闯关等加载完 → 点抓取下载。</div>' +
      '<label><input type="checkbox" id="' + PANEL_ID + '_iframe" checked> 深抓同源 iframe 页面（如排布大师页本体）</label>' +
      '<label><input type="checkbox" id="' + PANEL_ID + '_linked" checked> 抓取引用的 JS / CSS / JSON / HTML 文本资源</label>' +
      '<label><input type="checkbox" id="' + PANEL_ID + '_sameOrigin" checked> 只抓同源资源（跨源跳过）</label>' +
      '<label><input type="checkbox" id="' + PANEL_ID + '_dyn" checked> 监听动态加载的资源</label>' +
      '<label><input type="checkbox" id="' + PANEL_ID + '_storage"> 抓取 localStorage / sessionStorage（键名）</label>' +
      '<label><input type="checkbox" id="' + PANEL_ID + '_storageVal"> 存储值也抓（截断显示，慎用）</label>' +
      '<div class="row">' +
      '<button type="button" id="' + PANEL_ID + '_watch">▶ 开始监听</button>' +
      '<button type="button" id="' + PANEL_ID + '_clear">清空记录</button>' +
      '<button type="button" class="primary" id="' + PANEL_ID + '_grab">⬇ 抓取并下载 source.txt</button>' +
      '<button type="button" id="' + PANEL_ID + '_json">下载 JSON 清单</button>' +
      '<button type="button" id="' + PANEL_ID + '_copy">复制清单摘要</button>' +
      '<button type="button" id="' + PANEL_ID + '_close">关闭面板</button>' +
      '</div>' +
      '<pre id="' + PANEL_ID + '_log"></pre>';
    document.body.appendChild(panel);

    btn.addEventListener('click', function () {
      var open = panel.style.display !== 'none';
      panel.style.display = open ? 'none' : 'block';
      if (!open && opt(PANEL_ID + '_dyn') && !watching) startWatching();
    });
    $(PANEL_ID + '_close').addEventListener('click', function () { panel.style.display = 'none'; });
    $(PANEL_ID + '_watch').addEventListener('click', function () {
      if (watching) { stopWatching(); this.textContent = '▶ 开始监听'; }
      else { startWatching(); this.textContent = '⏸ 停止监听'; }
    });
    $(PANEL_ID + '_clear').addEventListener('click', function () {
      observedUrls.clear();
      var pre = $(PANEL_ID + '_log');
      if (pre) pre.textContent = '';
      log('已清空动态资源记录。');
    });
    $(PANEL_ID + '_grab').addEventListener('click', async function () {
      var b = this;
      b.disabled = true;
      log('开始抓取…');
      try {
        var exp = await collectAll();
        downloadText('source.txt', exp.txt, 'text/plain');
        log('已下载 source.txt（约 ' + exp.txt.length + ' 字符）。把它传到 Drive 的 paibu 文件夹即可。');
      } catch (e) {
        log('抓取出错：' + (e && e.message || e));
      }
      b.disabled = false;
    });
    $(PANEL_ID + '_json').addEventListener('click', async function () {
      var exp = lastExport || await collectAll();
      downloadText('source-manifest.json', exp.json, 'application/json');
    });
    $(PANEL_ID + '_copy').addEventListener('click', async function () {
      var exp = lastExport || await collectAll();
      var summary = exp.manifest.files.map(function (f, i) {
        return (i + 1) + '. ' + f.url + ' (' + f.bytes + '字符)';
      }).join('\n');
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(summary);
        log('清单摘要已复制（' + exp.manifest.files.length + ' 份文件）。');
      } catch (e) {
        log('复制失败：' + e.message + '（可改用下载 JSON）。');
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', buildUI);
  } else {
    buildUI();
  }
})();
