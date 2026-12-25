// ==UserScript==
// @name         网页资源抓取 Pro · DevTools 全量快照
// @namespace    https://github.com/bin777707/Yanggu
// @version      2.0.0
// @description  一键监听并抓取网页上的各类资源、源码、网络请求、网址，以及 DevTools 全部面板数据（Network/Sources/Console/Performance/Application/Elements/Security）。停止后打包为 ZIP 下载。
// @author       Yanggu
// @match        *://*/*
// @run-at       document-start
// @grant        GM_registerMenuCommand
// @grant        GM_setClipboard
// @grant        GM_xmlhttpRequest
// @grant        GM_download
// @grant        GM_cookie
// @connect      *
// @require      https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js
// @license      MIT
// ==/UserScript==

(function () {
  'use strict';

  // ============================================================
  // 配置
  // ============================================================
  const CONFIG = {
    maxBodySize: 1024 * 1024 * 4,     // 单个响应体最大记录 4MB
    maxFileSize: 1024 * 1024 * 200,   // 导出单个文件最大 200MB
    maxLogCount: 20000,               // 网络日志最大条数
    maxConsoleCount: 5000,            // 控制台日志最大条数
    maxPerfEntries: 10000,            // 性能条目最大数
    maxDomNodes: 60000,               // DOM 树 JSON 最大节点数
    previewLength: 8000,              // 文本预览截断
  };

  // ============================================================
  // 状态
  // ============================================================
  const state = {
    listening: false,
    startTime: null,
    resources: new Map(),       // url -> 资源
    networkLogs: [],            // 网络请求
    wsLogs: [],                 // WebSocket / SSE
    consoleLogs: [],            // console
    errors: [],                 // 运行错误
    perfEntries: [],            // longtask / lcp / layout-shift
    logId: 0,
    domCaptured: false,
  };

  // ============================================================
  // 工具
  // ============================================================
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const now = () => new Date().toISOString();
  const fmtSize = (b) => {
    if (!b && b !== 0) return '-';
    if (b < 1024) return b + ' B';
    if (b < 1024 * 1024) return (b / 1024).toFixed(1) + ' KB';
    return (b / 1024 / 1024).toFixed(2) + ' MB';
  };
  const safeName = (name, fallback = 'file') => {
    const clean = (name || fallback).replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, '_').slice(0, 120);
    return clean || fallback;
  };
  const getExt = (url, type) => {
    try {
      const u = new URL(url, location.href);
      const p = u.pathname.split('/').pop() || '';
      const m = p.match(/\.([a-zA-Z0-9]{1,8})$/);
      if (m) return '.' + m[1].toLowerCase();
    } catch {}
    const map = { image: '.jpg', video: '.mp4', audio: '.mp3', script: '.js', style: '.css', font: '.woff2', document: '.pdf', fetch: '.json', xhr: '.json' };
    return map[type] || '.bin';
  };
  const getFilename = (url, type) => {
    try {
      const u = new URL(url, location.href);
      let name = decodeURIComponent(u.pathname.split('/').pop() || '');
      if (!name || !name.includes('.')) name = (name || 'resource') + getExt(url, type);
      let hash = 0;
      for (let i = 0; i < url.length; i++) hash = (hash * 31 + url.charCodeAt(i)) >>> 0;
      const dot = name.lastIndexOf('.');
      name = dot > 0 ? name.slice(0, dot) + '_' + hash.toString(16) + name.slice(dot) : name + '_' + hash.toString(16);
      return safeName(name);
    } catch {
      return safeName('resource_' + Math.random().toString(36).slice(2, 8) + getExt(url, type));
    }
  };
  const guessType = (url, initiatorType = '', mime = '') => {
    const u = (url || '').toLowerCase();
    if (mime.startsWith('image/')) return 'image';
    if (mime.startsWith('video/')) return 'video';
    if (mime.startsWith('audio/')) return 'audio';
    if (mime.includes('javascript') || u.endsWith('.js') || u.includes('.js?')) return 'script';
    if (mime.includes('css') || u.endsWith('.css')) return 'style';
    if (/\.(woff2?|ttf|otf|eot)(\?|$)/.test(u) || mime.includes('font')) return 'font';
    if (/\.(png|jpe?g|gif|webp|svg|ico|bmp|avif)(\?|$)/.test(u)) return 'image';
    if (/\.(mp4|webm|mov|avi|mkv|m3u8|ts)(\?|$)/.test(u)) return 'video';
    if (/\.(mp3|wav|ogg|m4a|flac|aac)(\?|$)/.test(u)) return 'audio';
    if (/\.(pdf|doc|docx|xls|xlsx|ppt|pptx|zip|rar|7z|tar|gz|csv)(\?|$)/.test(u)) return 'document';
    if (/\.(json|xml|txt|html?|wasm|map)(\?|$)/.test(u)) return 'document';
    if (initiatorType) return initiatorType;
    return 'other';
  };
  const typeFolder = (type) => ({
    image: 'images', video: 'videos', audio: 'audios', script: 'scripts', style: 'styles',
    font: 'fonts', document: 'documents', iframe: 'iframes', fetch: 'api', xhr: 'api', other: 'other',
  })[type] || 'other';
  const pushLimit = (arr, item, max) => { if (arr.length >= max) arr.shift(); arr.push(item); };

  function serializeArg(v, depth = 0) {
    if (depth > 4) return '[deep]';
    if (v === null) return 'null';
    if (v === undefined) return 'undefined';
    const t = typeof v;
    if (t === 'string') return v.length > CONFIG.previewLength ? v.slice(0, CONFIG.previewLength) + '…' : v;
    if (t === 'number' || t === 'boolean') return String(v);
    if (t === 'bigint') return String(v);
    if (t === 'function') return '[Function ' + (v.name || 'anonymous') + ']';
    if (t === 'symbol') return String(v);
    try { if (v instanceof Error) return v.stack || String(v); } catch {}
    try { if (v instanceof Node) return v.outerHTML ? v.outerHTML.slice(0, 3000) : '[' + v.nodeName + ']'; } catch {}
    try {
      const seen = new WeakSet();
      return JSON.stringify(v, (k, val) => {
        if (typeof val === 'bigint') return String(val);
        if (typeof val === 'function') return '[Function]';
        if (val instanceof Error) return val.stack || String(val);
        if (typeof val === 'object' && val !== null) {
          if (seen.has(val)) return '[Circular]';
          seen.add(val);
        }
        return val;
      }, 2);
    } catch {
      try { return String(v); } catch { return '[unserializable]'; }
    }
  }

  // ============================================================
  // Console 全量拦截
  // ============================================================
  function setupConsole() {
    const levels = ['log', 'info', 'warn', 'error', 'debug', 'trace', 'dir', 'xml', 'assert', 'count', 'group', 'groupCollapsed', 'groupEnd', 'table', 'time', 'timeEnd', 'timeLog', 'clear'];
    levels.forEach((level) => {
      const orig = console[level];
      if (typeof orig !== 'function') return;
      console[level] = function (...args) {
        try {
          if (state.listening) {
            let stack = '';
            try { stack = new Error().stack || ''; } catch {}
            pushLimit(state.consoleLogs, {
              id: ++state.logId,
              time: now(),
              level,
              args: args.map((a) => serializeArg(a)),
              stack: stack.split('\n').slice(1, 8).join('\n').slice(0, 3000),
            }, CONFIG.maxConsoleCount);
            if (typeof panelAddItem === 'function') panelAddItem('console');
          }
        } catch {}
        return orig.apply(this, args);
      };
    });
  }

  // ============================================================
  // 错误捕获（JS 错误 / 资源加载错误 / Promise rejection）
  // ============================================================
  function setupErrorCapture() {
    window.addEventListener('error', (e) => {
      if (!state.listening) return;
      const info = {
        time: now(),
        kind: e.target && e.target !== window && e.target.tagName ? 'resource' : 'js',
        message: e.message || '',
        source: e.filename || '',
        line: e.lineno || 0,
        col: e.colno || 0,
        stack: (e.error && e.error.stack) || '',
        target: e.target && e.target.tagName ? (e.target.tagName + ' ' + (e.target.src || e.target.href || '')) : '',
      };
      pushLimit(state.errors, info, 2000);
      if (typeof panelAddItem === 'function') panelAddItem('errors');
    }, true);

    window.addEventListener('unhandledrejection', (e) => {
      if (!state.listening) return;
      pushLimit(state.errors, {
        time: now(),
        kind: 'unhandledrejection',
        reason: serializeArg(e.reason),
        stack: (e.reason && e.reason.stack) || '',
      }, 2000);
      if (typeof panelAddItem === 'function') panelAddItem('errors');
    });
  }

  // ============================================================
  // 网络拦截：fetch（含完整请求/响应头）
  // ============================================================
  const origFetch = window.fetch;
  window.fetch = async function (...args) {
    const [input, init = {}] = args;
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    const method = ((init.method || (input && input.method)) || 'GET').toUpperCase();
    const start = performance.now();
    const reqBody = init.body ? serializeArg(init.body).slice(0, CONFIG.previewLength) : '';
    const reqHeaders = {};
    try {
      if (init.headers) {
        if (init.headers instanceof Headers) init.headers.forEach((v, k) => (reqHeaders[k] = v));
        else if (Array.isArray(init.headers)) init.headers.forEach(([k, v]) => (reqHeaders[k] = v));
        else if (typeof init.headers === 'object') Object.assign(reqHeaders, init.headers);
      }
    } catch {}
    let res;
    try {
      res = await origFetch.apply(this, args);
      const duration = Math.round(performance.now() - start);
      let resBody = '', resType = '', resHeaders = {};
      try {
        const clone = res.clone();
        resType = clone.headers.get('content-type') || '';
        clone.headers.forEach((v, k) => (resHeaders[k] = v));
        const ct = resType.toLowerCase();
        if (ct.startsWith('image/') || ct.startsWith('video/') || ct.startsWith('audio/') || ct.includes('octet-stream') || ct.includes('font')) {
          resBody = `[二进制 ${resType}]`;
        } else {
          resBody = await clone.text();
          if (resBody.length > CONFIG.maxBodySize) resBody = resBody.slice(0, CONFIG.maxBodySize) + '\n...[已截断]';
        }
      } catch {}
      if (state.listening) {
        addNetworkLog({ method, url, type: 'fetch', status: res.status, statusText: res.statusText, duration, reqHeaders, resHeaders, reqBody, resBody, resType });
      }
      return res;
    } catch (e) {
      if (state.listening) addNetworkLog({ method, url, type: 'fetch', status: 'ERR', duration: Math.round(performance.now() - start), error: String(e), reqHeaders, reqBody });
      throw e;
    }
  };

  // ============================================================
  // 网络拦截：XHR
  // ============================================================
  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__wrc = { method, url };
    return origOpen.apply(this, [method, url, ...rest]);
  };
  XMLHttpRequest.prototype.send = function (body) {
    const xhr = this;
    const meta = xhr.__wrc || {};
    const start = performance.now();
    const reqBody = body ? serializeArg(body).slice(0, CONFIG.previewLength) : '';
    const onLoad = () => {
      if (!state.listening) return;
      let resBody = '', resType = '', resHeaders = {};
      try {
        resType = xhr.getResponseHeader('content-type') || '';
        const raw = xhr.getAllResponseHeaders();
        raw.split('\r\n').forEach((line) => {
          const i = line.indexOf(':');
          if (i > 0) resHeaders[line.slice(0, i).trim()] = line.slice(i + 1).trim();
        });
        if (xhr.responseType === 'json') resBody = serializeArg(xhr.response);
        else if (xhr.responseType === 'text' || !xhr.responseType) resBody = String(xhr.responseText || '');
        else if (xhr.responseType === 'blob') resBody = `[Blob ${fmtSize(xhr.response && xhr.response.size)}]`;
        else if (xhr.responseType === 'arraybuffer') resBody = `[ArrayBuffer ${fmtSize(xhr.response && xhr.response.byteLength)}]`;
        else resBody = `[${xhr.responseType}]`;
        if (resBody.length > CONFIG.maxBodySize) resBody = resBody.slice(0, CONFIG.maxBodySize) + '\n...[已截断]';
        addNetworkLog({ method: (meta.method || 'GET').toUpperCase(), url: meta.url || '', type: 'xhr', status: xhr.status, statusText: xhr.statusText, duration: Math.round(performance.now() - start), reqBody, resBody, resType, resHeaders });
      } catch {}
    };
    xhr.addEventListener('load', onLoad);
    xhr.addEventListener('error', () => {
      if (state.listening) addNetworkLog({ method: (meta.method || 'GET').toUpperCase(), url: meta.url || '', type: 'xhr', status: 'ERR', duration: Math.round(performance.now() - start), reqBody });
    });
    xhr.addEventListener('timeout', () => {
      if (state.listening) addNetworkLog({ method: (meta.method || 'GET').toUpperCase(), url: meta.url || '', type: 'xhr', status: 'TIMEOUT', duration: Math.round(performance.now() - start), reqBody });
    });
    return origSend.apply(this, arguments);
  };

  // ============================================================
  // WebSocket / SSE / sendBeacon
  // ============================================================
  const OrigWS = window.WebSocket;
  window.WebSocket = function (url, protocols) {
    const ws = protocols ? new OrigWS(url, protocols) : new OrigWS(url);
    const u = String(url);
    if (state.listening) {
      state.wsLogs.push({ time: now(), type: 'ws-open', url: u });
      ws.addEventListener('message', (e) => {
        if (state.listening) state.wsLogs.push({ time: now(), type: 'ws-message', url: u, size: (e.data && e.data.size) || String(e.data).length, data: String(e.data).slice(0, 4000) });
      });
      ws.addEventListener('error', () => { if (state.listening) state.wsLogs.push({ time: now(), type: 'ws-error', url: u }); });
      ws.addEventListener('close', (e) => { if (state.listening) state.wsLogs.push({ time: now(), type: 'ws-close', url: u, code: e.code, reason: e.reason }); });
    }
    return ws;
  };
  window.WebSocket.prototype = OrigWS.prototype;
  window.WebSocket.CONNECTING = OrigWS.CONNECTING;
  window.WebSocket.OPEN = OrigWS.OPEN;
  window.WebSocket.CLOSING = OrigWS.CLOSING;
  window.WebSocket.CLOSED = OrigWS.CLOSED;

  const OrigES = window.EventSource;
  if (OrigES) {
    window.EventSource = function (url, opts) {
      const es = new OrigES(url, opts);
      const u = String(url);
      if (state.listening) {
        state.wsLogs.push({ time: now(), type: 'sse-open', url: u });
        es.addEventListener('message', (e) => {
          if (state.listening) state.wsLogs.push({ time: now(), type: 'sse-message', url: u, data: String(e.data).slice(0, 4000) });
        });
        es.addEventListener('error', () => { if (state.listening) state.wsLogs.push({ time: now(), type: 'sse-error', url: u }); });
      }
      return es;
    };
    window.EventSource.prototype = OrigES.prototype;
  }

  const origBeacon = navigator.sendBeacon && navigator.sendBeacon.bind(navigator);
  if (origBeacon) {
    navigator.sendBeacon = function (url, data) {
      if (state.listening) addNetworkLog({ method: 'POST', url: String(url), type: 'beacon', status: '', duration: 0, reqBody: serializeArg(data).slice(0, CONFIG.previewLength) });
      return origBeacon(url, data);
    };
  }

  // ============================================================
  // 记录函数
  // ============================================================
  function addResource(url, type, initiatorType = '', extra = {}) {
    if (!url || typeof url !== 'string') return;
    url = url.trim();
    if (!url || url.startsWith('javascript:') || url.startsWith('about:blank')) return;
    if (state.resources.has(url)) {
      const old = state.resources.get(url);
      if (!old.type || old.type === 'other') old.type = type;
      return;
    }
    state.resources.set(url, {
      url, type: type || guessType(url, initiatorType), initiatorType,
      name: getFilename(url, type), size: extra.size || 0,
      status: extra.status || '', time: now(), ...extra,
    });
    if (typeof panelAddItem === 'function') panelAddItem('resources');
  }

  function addNetworkLog(log) {
    log.id = ++state.logId;
    log.time = now();
    pushLimit(state.networkLogs, log, CONFIG.maxLogCount);
    if (log.url && !log.url.startsWith('data:')) {
      addResource(log.url, log.type === 'fetch' ? 'fetch' : log.type === 'xhr' ? 'xhr' : guessType(log.url, log.type), log.type, { status: log.status, size: (log.resBody && log.resBody.length) || 0 });
    }
    if (typeof panelAddItem === 'function') panelAddItem('network');
  }

  // ============================================================
  // PerformanceObserver：resource / longtask / LCP / CLS
  // ============================================================
  function setupPerformanceObserver() {
    try {
      new PerformanceObserver((list) => {
        if (!state.listening) return;
        for (const e of list.getEntries()) {
          addResource(e.name, guessType(e.name, e.initiatorType), e.initiatorType, { size: e.transferSize || e.encodedBodySize || 0, duration: Math.round(e.duration || 0) });
        }
      }).observe({ type: 'resource', buffered: true });
    } catch {}
    try {
      new PerformanceObserver((list) => {
        if (!state.listening) return;
        for (const e of list.getEntries()) pushLimit(state.perfEntries, { time: now(), kind: 'longtask', startTime: Math.round(e.startTime), duration: Math.round(e.duration), name: e.name, attribution: e.attribution && e.attribution.map((a) => ({ name: a.name, containerType: a.containerType, containerSrc: a.containerSrc, containerId: a.containerId, containerName: a.containerName })) }, CONFIG.maxPerfEntries);
      }).observe({ type: 'longtask', buffered: true });
    } catch {}
    try {
      new PerformanceObserver((list) => {
        if (!state.listening) return;
        for (const e of list.getEntries()) pushLimit(state.perfEntries, { time: now(), kind: 'largest-contentful-paint', startTime: Math.round(e.startTime), size: e.size, element: e.element && e.element.tagName, url: e.url }, CONFIG.maxPerfEntries);
      }).observe({ type: 'largest-contentful-paint', buffered: true });
    } catch {}
    try {
      new PerformanceObserver((list) => {
        if (!state.listening) return;
        for (const e of list.getEntries()) { if (!e.hadRecentInput) pushLimit(state.perfEntries, { time: now(), kind: 'layout-shift', value: e.value, startTime: Math.round(e.startTime) }, CONFIG.maxPerfEntries); }
      }).observe({ type: 'layout-shift', buffered: true });
    } catch {}
  }

  // ============================================================
  // DOM 扫描（含 shadow DOM）
  // ============================================================
  function scanDOM() {
    const found = [];
    const push = (url, type, tag) => {
      if (!url) return;
      let abs = url;
      try { abs = new URL(url, location.href).href; } catch {}
      found.push({ url: abs, type, tag });
      if (state.listening) addResource(abs, type, tag);
    };

    const walk = (root) => {
      const all = root.querySelectorAll ? root.querySelectorAll('*') : [];
      all.forEach((el) => {
        const tag = el.tagName.toLowerCase();
        if (el.src) push(el.src, el.tagName === 'SCRIPT' ? 'script' : el.tagName === 'IMG' ? 'image' : el.tagName === 'IFRAME' ? 'iframe' : guessType(el.src, tag), tag);
        if (el.href && (tag === 'a' || tag === 'link')) push(el.href, tag === 'link' ? ((el.rel || '').includes('stylesheet') ? 'style' : 'other') : 'other', tag);
        if (el.poster) push(el.poster, 'image', 'video-poster');
        if (el.data && tag === 'object') push(el.data, 'other', 'object');
        if (tag === 'form' && el.action) push(el.action, 'other', 'form');
        if (el.getAttribute('srcset')) el.getAttribute('srcset').split(',').forEach((s) => push(s.trim().split(' ')[0], 'image', 'srcset'));
        if (el.shadowRoot) walk(el.shadowRoot);
      });
      if (root.querySelectorAll) {
        $$('meta[content]', root).forEach((el) => { const c = el.content; if (c && /^https?:\/\//.test(c)) push(c, 'other', 'meta'); });
      }
    };
    walk(document);

    // CSS 背景图 / 字体
    try {
      $$('body *').forEach((el) => {
        const bg = getComputedStyle(el).backgroundImage;
        if (bg && bg !== 'none') {
          const m = bg.match(/url\(["']?([^"')]+)["']?\)/g);
          if (m) m.forEach((u) => push(u.replace(/url\(["']?|["']?\)/g, ''), 'image', 'css-bg'));
        }
      });
    } catch {}
    return found;
  }

  function setupMutationObserver() {
    let timer = null;
    const mo = new MutationObserver(() => {
      if (!state.listening) return;
      clearTimeout(timer);
      timer = setTimeout(() => scanDOM(), 800);
    });
    mo.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'href', 'data', 'poster', 'srcset'] });
  }

  // ============================================================
  // 页面源码 / DOM 树
  // ============================================================
  function serializeNode(node, depth, counter) {
    if (!node || depth > 40 || counter.n > CONFIG.maxDomNodes) return null;
    if (node.nodeType === 3) {
      const t = (node.textContent || '').trim();
      if (!t) return null;
      counter.n++;
      return { type: 'text', text: t.slice(0, 1000) };
    }
    if (node.nodeType !== 1) return null;
    counter.n++;
    const attrs = {};
    for (const a of node.attributes || []) attrs[a.name] = a.value;
    const out = { type: 'element', tag: node.tagName.toLowerCase(), attrs };
    if (node.shadowRoot) {
      out.shadowRoot = [...node.shadowRoot.childNodes].map((c) => serializeNode(c, depth + 1, counter)).filter(Boolean);
    }
    out.children = [...node.childNodes].map((c) => serializeNode(c, depth + 1, counter)).filter(Boolean);
    return out;
  }

  function getPageHTML() {
    const clone = document.documentElement.cloneNode(true);
    clone.querySelectorAll('#wrc-panel, #wrc-panel *, #wrc-min').forEach((n) => n.remove());
    return '<!DOCTYPE html>\n' + clone.outerHTML;
  }

  function collectPageInfo() {
    const links = $$('a[href]').map((a) => ({ text: (a.innerText || '').trim().slice(0, 200), href: a.href })).filter((x) => x.href);
    const metas = $$('meta').map((m) => ({ name: m.name || m.property || m.httpEquiv || '', content: m.content || '' }));
    const storage = (s) => {
      const o = {};
      try { for (let i = 0; i < s.length; i++) { const k = s.key(i); o[k] = (s.getItem(k) || '').slice(0, 20000); } } catch {}
      return o;
    };
    return {
      url: location.href,
      title: document.title,
      referrer: document.referrer,
      userAgent: navigator.userAgent,
      language: navigator.language,
      languages: navigator.languages,
      collectedAt: now(),
      htmlLength: document.documentElement.outerHTML.length,
      links,
      metas,
      cookies: document.cookie,
      localStorage: storage(localStorage),
      sessionStorage: storage(sessionStorage),
      inlineScripts: $$('script:not([src])').map((s, i) => ({ index: i, type: s.type || 'text/javascript', content: s.textContent || '' })),
      inlineStyles: $$('style').map((s, i) => ({ index: i, content: s.textContent || '' })),
      forms: $$('form').map((f) => ({ action: f.action, method: f.method, inputs: $$('input,select,textarea', f).map((i) => ({ name: i.name, type: i.type })) })),
    };
  }

  // ============================================================
  // DevTools 数据：Performance / Application / Security / 设备
  // ============================================================
  function collectPerformance() {
    const nav = performance.getEntriesByType('navigation')[0] || {};
    const paint = performance.getEntriesByType('paint').map((p) => ({ name: p.name, startTime: Math.round(p.startTime) }));
    const resources = performance.getEntriesByType('resource').map((r) => ({
      name: r.name, initiatorType: r.initiatorType, startTime: +r.startTime.toFixed(2),
      duration: +r.duration.toFixed(2), transferSize: r.transferSize, encodedBodySize: r.encodedBodySize,
      decodedBodySize: r.decodedBodySize, nextHopProtocol: r.nextHopProtocol, workerStart: r.workerStart,
      redirectStart: r.redirectStart, redirectEnd: r.redirectEnd, fetchStart: +r.fetchStart.toFixed(2),
      domainLookupStart: +r.domainLookupStart.toFixed(2), domainLookupEnd: +r.domainLookupEnd.toFixed(2),
      connectStart: +r.connectStart.toFixed(2), connectEnd: +r.connectEnd.toFixed(2),
      secureConnectionStart: r.secureConnectionStart, requestStart: +r.requestStart.toFixed(2),
      responseStart: +r.responseStart.toFixed(2), responseEnd: +r.responseEnd.toFixed(2),
    }));
    const navTiming = {};
    try {
      if (performance.timing) {
        const t = performance.timing;
        navTiming.navigationStart = t.navigationStart;
        navTiming.unloadEventStart = t.unloadEventStart; navTiming.unloadEventEnd = t.unloadEventEnd;
        navTiming.redirectStart = t.redirectStart; navTiming.redirectEnd = t.redirectEnd;
        navTiming.fetchStart = t.fetchStart; navTiming.domainLookupStart = t.domainLookupStart;
        navTiming.domainLookupEnd = t.domainLookupEnd; navTiming.connectStart = t.connectStart;
        navTiming.connectEnd = t.connectEnd; navTiming.secureConnectionStart = t.secureConnectionStart;
        navTiming.requestStart = t.requestStart; navTiming.responseStart = t.responseStart;
        navTiming.responseEnd = t.responseEnd; navTiming.domLoading = t.domLoading;
        navTiming.domInteractive = t.domInteractive; navTiming.domContentLoadedEventStart = t.domContentLoadedEventStart;
        navTiming.domContentLoadedEventEnd = t.domContentLoadedEventEnd; navTiming.domComplete = t.domComplete;
        navTiming.loadEventStart = t.loadEventStart; navTiming.loadEventEnd = t.loadEventEnd;
      }
    } catch {}
    return {
      collectedAt: now(),
      navigation: {
        type: nav.type, startTime: nav.startTime, duration: nav.duration,
        nextHopProtocol: nav.nextHopProtocol, serverTiming: nav.serverTiming,
        transferSize: nav.transferSize, encodedBodySize: nav.encodedBodySize, decodedBodySize: nav.decodedBodySize,
        domContentLoadedEventEnd: nav.domContentLoadedEventEnd, loadEventEnd: nav.loadEventEnd,
        redirectCount: nav.redirectCount, unloadEventStart: nav.unloadEventStart,
      },
      navTiming,
      paint,
      memory: performance.memory ? {
        jsHeapSizeLimit: performance.memory.jsHeapSizeLimit,
        totalJSHeapSize: performance.memory.totalJSHeapSize,
        usedJSHeapSize: performance.memory.usedJSHeapSize,
      } : null,
      resources,
      entries: state.perfEntries,
      measures: performance.getEntriesByType('measure').map((m) => ({ name: m.name, startTime: +m.startTime.toFixed(2), duration: +m.duration.toFixed(2) })),
      marks: performance.getEntriesByType('mark').map((m) => ({ name: m.name, startTime: +m.startTime.toFixed(2) })),
    };
  }

  async function collectApplication() {
    const out = { collectedAt: now() };
    // cookies
    try {
      if (typeof GM_cookie !== 'undefined' && typeof GM_cookie.list === 'function') {
        out.cookies = await new Promise((res) => {
          try { GM_cookie.list({}, (c) => res(c || [])); } catch { res(null); }
        });
      }
    } catch { out.cookies = null; }
    if (!out.cookies) out.cookies = document.cookie ? document.cookie.split(';').map((c) => { const [k, ...v] = c.trim().split('='); return { name: k, value: v.join('='), domain: location.hostname }; }) : [];
    // storage
    const storage = (s) => { const o = {}; try { for (let i = 0; i < s.length; i++) { const k = s.key(i); o[k] = (s.getItem(k) || '').slice(0, 100000); } } catch {} return o; };
    out.localStorage = storage(localStorage);
    out.sessionStorage = storage(sessionStorage);
    // IndexedDB
    out.indexedDB = await dumpIndexedDB();
    // Cache Storage
    out.cacheStorage = await dumpCacheStorage();
    // Service Worker
    try {
      out.serviceWorker = { controller: navigator.serviceWorker && navigator.serviceWorker.controller ? navigator.serviceWorker.controller.scriptURL : null };
      const regs = navigator.serviceWorker && navigator.serviceWorker.getRegistrations ? await navigator.serviceWorker.getRegistrations() : [];
      out.serviceWorker.registrations = regs.map((r) => ({ scope: r.scope, active: r.active && r.active.scriptURL, installing: r.installing && r.installing.scriptURL, waiting: r.waiting && r.waiting.scriptURL }));
    } catch (e) { out.serviceWorker = { error: String(e) }; }
    return out;
  }

  async function dumpIndexedDB() {
    const out = [];
    let dbs = [];
    try { dbs = (await indexedDB.databases()) || []; } catch {}
    for (const info of dbs) {
      const dbName = info.name;
      try {
        const db = await new Promise((res, rej) => { const rq = indexedDB.open(dbName); rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error); });
        const stores = [...db.objectStoreNames];
        const dump = { name: dbName, version: db.version, stores: [] };
        for (const s of stores) {
          const data = await new Promise((res) => {
            try {
              const tx = db.transaction(s, 'readonly');
              const all = tx.objectStore(s).getAll();
              all.onsuccess = () => res(all.result || []);
              all.onerror = () => res([]);
            } catch { res([]); }
          });
          dump.stores.push({ name: s, count: data.length, data: data.slice(0, 500) });
        }
        out.push(dump);
        db.close();
      } catch (e) { out.push({ name: dbName, error: String(e) }); }
    }
    return out;
  }

  async function dumpCacheStorage() {
    const out = [];
    try {
      const keys = await caches.keys();
      for (const k of keys) {
        const c = await caches.open(k);
        const reqs = await c.keys();
        out.push({ name: k, count: reqs.length, requests: reqs.map((r) => r.url).slice(0, 1000) });
      }
    } catch {}
    return out;
  }

  function collectSecurity() {
    const nav = performance.getEntriesByType('navigation')[0] || {};
    const res = performance.getEntriesByType('resource');
    const protocols = {};
    res.forEach((r) => { if (r.nextHopProtocol) protocols[r.nextHopProtocol] = (protocols[r.nextHopProtocol] || 0) + 1; });
    return {
      protocol: location.protocol,
      isSecureContext: window.isSecureContext,
      crossOriginIsolated: window.crossOriginIsolated,
      nextHopProtocol: nav.nextHopProtocol,
      protocols,
      permissions: null,
    };
  }

  async function collectPermissions() {
    const out = {};
    try {
      if (navigator.permissions && navigator.permissions.query) {
        const names = ['geolocation', 'notifications', 'midi', 'camera', 'microphone', 'background-sync', 'persistent-storage', 'clipboard-read', 'clipboard-write', 'payment-handler'];
        for (const n of names) {
          try { const s = await navigator.permissions.query({ name: n }); out[n] = s.state; } catch {}
        }
      }
    } catch {}
    return out;
  }

  function collectDevice() {
    const nav = navigator;
    return {
      userAgent: nav.userAgent,
      platform: nav.platform,
      hardwareConcurrency: nav.hardwareConcurrency,
      deviceMemory: nav.deviceMemory,
      maxTouchPoints: nav.maxTouchPoints,
      vendor: nav.vendor,
      languages: nav.languages,
      cookieEnabled: nav.cookieEnabled,
      doNotTrack: nav.doNotTrack,
      onLine: nav.onLine,
      pdfViewerEnabled: nav.pdfViewerEnabled,
      screen: { width: screen.width, height: screen.height, availWidth: screen.availWidth, availHeight: screen.availHeight, colorDepth: screen.colorDepth, pixelDepth: screen.pixelDepth, orientation: screen.orientation && screen.orientation.type },
      viewport: { width: innerWidth, height: innerHeight, devicePixelRatio: devicePixelRatio },
      plugins: [...(nav.plugins || [])].map((p) => ({ name: p.name, filename: p.filename, description: p.description })),
      mimeTypes: [...(nav.mimeTypes || [])].map((m) => ({ type: m.type, description: m.description, suffixes: m.suffixes })),
      bluetooth: !!nav.bluetooth, usb: !!nav.usb, gamepad: !!nav.getGamepads,
      webdriver: nav.webdriver,
      connection: nav.connection ? { effectiveType: nav.connection.effectiveType, downlink: nav.connection.downlink, rtt: nav.connection.rtt, saveData: nav.connection.saveData } : null,
    };
  }

  // ============================================================
  // 下载工具
  // ============================================================
  function downloadBlob(url) {
    return new Promise((resolve, reject) => {
      if (url.startsWith('data:') || url.startsWith('blob:')) {
        fetch(url).then((r) => r.blob()).then(resolve).catch(reject);
        return;
      }
      if (typeof GM_xmlhttpRequest === 'function') {
        GM_xmlhttpRequest({
          method: 'GET', url, responseType: 'blob', timeout: 45000,
          onload: (res) => { if (res.status >= 200 && res.status < 300 && res.response) resolve(res.response); else reject(new Error('HTTP ' + res.status)); },
          onerror: () => fetch(url).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); }).then(resolve).catch(reject),
          ontimeout: () => reject(new Error('timeout')),
        });
      } else {
        fetch(url).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); }).then(resolve).catch(reject);
      }
    });
  }

  function saveBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  // ============================================================
  // 导出 ZIP
  // ============================================================
  async function exportZip() {
    if (typeof JSZip === 'undefined') { alert('JSZip 未加载成功，请检查网络后重试。'); return; }
    const btn = $('#wrc-export');
    const origText = btn.textContent;
    btn.disabled = true;
    const setProgress = (t) => { btn.textContent = t; };

    const zip = new JSZip();
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const host = (() => { try { return new URL(location.href).hostname.replace(/[^\w.-]/g, '_'); } catch { return 'page'; } })();
    const rootName = `devtools-capture-${host}-${stamp}`;
    const root = zip.folder(rootName);

    setProgress('采集数据中…');
    // 1. 页面源码 / DOM
    root.file('page-source.html', getPageHTML());
    root.file('dom-tree.json', JSON.stringify(serializeNode(document.documentElement, 0, { n: 0 }), null, 2));
    root.file('page-info.json', JSON.stringify(collectPageInfo(), null, 2));

    // 2. 应用 / 性能 / 安全 / 设备
    const app = await collectApplication();
    root.file('application.json', JSON.stringify(app, null, 2));
    root.file('performance.json', JSON.stringify(collectPerformance(), null, 2));
    root.file('security.json', JSON.stringify({ ...collectSecurity(), permissions: await collectPermissions() }, null, 2));
    root.file('device.json', JSON.stringify(collectDevice(), null, 2));

    // 3. 日志
    root.file('console.json', JSON.stringify(state.consoleLogs, null, 2));
    root.file('console.txt', state.consoleLogs.map((l) => `[${l.time}] [${l.level}] ${l.args.join(' ')}`).join('\n'));
    root.file('errors.json', JSON.stringify(state.errors, null, 2));
    root.file('network-log.json', JSON.stringify(state.networkLogs, null, 2));
    root.file('network-log.csv', 'id,time,method,type,status,duration,url,requestBody,responseBody\n' + state.networkLogs.map((l) => `${l.id},"${l.time}",${l.method},${l.type},${l.status},${l.duration},"${(l.url || '').replace(/"/g, '""')}","${(l.reqBody || '').replace(/"/g, '""').replace(/\n/g, '\\n')}","${(l.resBody || '').replace(/"/g, '""').replace(/\n/g, '\\n')}"`).join('\n'));
    root.file('websocket-log.json', JSON.stringify(state.wsLogs, null, 2));
    root.file('resources-list.csv', 'type,name,url,size,status,time\n' + [...state.resources.values()].map((r) => `${r.type},"${r.name}","${r.url}",${r.size},${r.status},"${r.time}"`).join('\n'));
    root.file('resources-list.txt', [...state.resources.values()].map((r) => `[${r.type}] ${r.url}`).join('\n'));

    // 4. 内联脚本/样式
    const info = collectPageInfo();
    const inlineFolder = root.folder('inline');
    info.inlineScripts.forEach((s) => inlineFolder.file(`script-${s.index}.js`, s.content));
    info.inlineStyles.forEach((s) => inlineFolder.file(`style-${s.index}.css`, s.content));

    // 5. 存储 / 链接
    const storageFolder = root.folder('storage');
    storageFolder.file('localStorage.json', JSON.stringify(info.localStorage, null, 2));
    storageFolder.file('sessionStorage.json', JSON.stringify(info.sessionStorage, null, 2));
    storageFolder.file('cookies.txt', info.cookies || '');
    root.file('links.txt', info.links.map((l) => `${l.href}\t${l.text}`).join('\n'));
    root.file('links.csv', 'text,href\n' + info.links.map((l) => `"${(l.text || '').replace(/"/g, '""')}","${l.href}"`).join('\n'));

    // 6. manifest
    root.file('manifest.json', JSON.stringify({
      tool: 'web-resource-capture-pro',
      version: '2.0.0',
      page: { url: location.href, title: document.title, collectedAt: now(), userAgent: navigator.userAgent },
      stats: {
        resources: state.resources.size,
        networkLogs: state.networkLogs.length,
        consoleLogs: state.consoleLogs.length,
        errors: state.errors.length,
        perfEntries: state.perfEntries.length,
        wsLogs: state.wsLogs.length,
        durationMs: state.startTime ? Date.now() - state.startTime : 0,
      },
      resources: [...state.resources.values()],
      networkLogs: state.networkLogs,
      consoleLogs: state.consoleLogs,
      errors: state.errors,
      performance: state.perfEntries,
      wsLogs: state.wsLogs,
      pageInfo: info,
      application: app,
      security: collectSecurity(),
      device: collectDevice(),
    }, null, 2));

    // 7. 下载资源文件
    const list = [...state.resources.values()];
    const failed = [];
    let done = 0;
    for (const r of list) {
      done++;
      setProgress(`下载资源 ${done}/${list.length}`);
      try {
        const blob = await downloadBlob(r.url);
        if (blob.size > CONFIG.maxFileSize) { failed.push(r.url + ' (过大 ' + fmtSize(blob.size) + ')'); continue; }
        root.folder(`resources/${typeFolder(r.type)}`).file(r.name, blob);
      } catch (e) { failed.push(r.url + ' (' + e.message + ')'); }
    }
    if (failed.length) root.file('failed-downloads.txt', failed.join('\n'));

    setProgress('生成 ZIP 中…');
    const content = await zip.generateAsync({ type: 'blob' }, (meta) => setProgress(`生成 ZIP ${Math.round(meta.percent)}%`));
    saveBlob(content, rootName + '.zip');
    btn.disabled = false;
    btn.textContent = origText;
    alert(`✅ 导出完成！\n资源 ${state.resources.size} · 网络 ${state.networkLogs.length} · 控制台 ${state.consoleLogs.length} · 错误 ${state.errors.length} · 性能 ${state.perfEntries.length} · WS ${state.wsLogs.length}\n失败下载 ${failed.length} 个（见 failed-downloads.txt）`);
  }

  // ============================================================
  // 截图（DevTools Capture screenshot）
  // ============================================================
  let html2canvasLoaded = false;
  async function screenshot() {
    if (typeof html2canvas === 'undefined') {
      if (html2canvasLoaded) { alert('html2canvas 加载失败'); return; }
      html2canvasLoaded = true;
      await new Promise((res, rej) => {
        const s = document.createElement('script');
        s.src = 'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js';
        s.onload = res; s.onerror = rej;
        document.head.appendChild(s);
      }).catch(() => { alert('截图库加载失败（需要能访问 jsdelivr CDN）'); return; });
    }
    const canvas = await html2canvas(document.body, { useCORS: true, allowTaint: true, backgroundColor: '#ffffff', scale: Math.min(devicePixelRatio || 1, 2) });
    canvas.toBlob((b) => b && saveBlob(b, `screenshot-${Date.now()}.png`));
  }

  // ============================================================
  // UI
  // ============================================================
  const TABS = [
    ['resources', '📦 资源'], ['network', '🌐 网络'], ['console', '🖥 控制台'],
    ['perf', '⚡ 性能'], ['app', '🗄 应用'], ['page', '🧬 页面'], ['errors', '❌ 错误'],
  ];
  let currentTab = 'resources';

  function createPanel() {
    if ($('#wrc-panel')) return;
    const panel = document.createElement('div');
    panel.id = 'wrc-panel';
    panel.innerHTML = `
      <style>
        #wrc-panel{position:fixed;right:16px;bottom:16px;width:420px;max-height:85vh;z-index:2147483647;background:#1e1e2e;color:#cdd6f4;border:1px solid #45475a;border-radius:12px;box-shadow:0 8px 32px rgba(0,0,0,.5);font:13px/1.5 -apple-system,"Segoe UI",Roboto,"PingFang SC","Microsoft YaHei",sans-serif;display:flex;flex-direction:column;overflow:hidden}
        #wrc-panel *{box-sizing:border-box}
        #wrc-head{padding:10px 14px;background:#181825;display:flex;align-items:center;justify-content:space-between;cursor:move;user-select:none;gap:8px}
        #wrc-head b{font-size:14px;color:#89b4fa;white-space:nowrap}
        #wrc-head .wrc-dot{width:9px;height:9px;border-radius:50%;background:#6c7086;display:inline-block;margin-right:6px}
        #wrc-head .wrc-dot.on{background:#f38ba8;box-shadow:0 0 8px #f38ba8;animation:pulse 1s infinite}
        @keyframes pulse{50%{opacity:.4}}
        #wrc-body{padding:10px 14px;overflow-y:auto;flex:1}
        #wrc-body::-webkit-scrollbar{width:6px}#wrc-body::-webkit-scrollbar-thumb{background:#45475a;border-radius:3px}
        .wrc-row{display:flex;gap:6px;margin-bottom:8px}
        .wrc-btn{flex:1;padding:7px 6px;border:none;border-radius:8px;cursor:pointer;font-size:12px;font-weight:600;transition:.15s;white-space:nowrap}
        .wrc-btn:disabled{opacity:.5;cursor:not-allowed}
        #wrc-toggle{background:#a6e3a1;color:#1e1e2e}
        #wrc-toggle.stop{background:#f38ba8;color:#1e1e2e}
        #wrc-export{background:#89b4fa;color:#1e1e2e}
        #wrc-clear{background:#45475a;color:#cdd6f4}
        #wrc-shot{background:#fab387;color:#1e1e2e}
        .wrc-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:5px;margin-bottom:8px}
        .wrc-stat{background:#313244;border-radius:8px;padding:5px 4px;text-align:center}
        .wrc-stat b{display:block;font-size:15px;color:#89dceb}
        .wrc-stat span{font-size:10px;color:#9399b2}
        .wrc-tabs{display:flex;gap:2px;flex-wrap:wrap;margin-bottom:8px}
        .wrc-tab{padding:4px 8px;border-radius:6px;background:#313244;color:#a6adc8;cursor:pointer;font-size:12px;border:1px solid transparent}
        .wrc-tab.active{background:#89b4fa;color:#1e1e2e;font-weight:600}
        .wrc-list{border:1px solid #45475a;border-radius:8px;max-height:300px;overflow-y:auto;background:#11111b}
        .wrc-list::-webkit-scrollbar{width:6px}.wrc-list::-webkit-scrollbar-thumb{background:#45475a;border-radius:3px}
        .wrc-item{padding:4px 8px;border-bottom:1px solid #1e1e2e;font-size:11px;word-break:break-all;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .wrc-item .tag{display:inline-block;padding:0 5px;border-radius:4px;background:#45475a;color:#89b4fa;margin-right:5px;font-size:10px}
        .wrc-item .lv-warn{color:#fab387}.wrc-item .lv-error{color:#f38ba8}
        .wrc-hint{font-size:11px;color:#9399b2;margin-top:8px}
        #wrc-min{position:fixed;right:16px;bottom:16px;z-index:2147483647;width:52px;height:52px;border-radius:50%;background:#1e1e2e;border:1px solid #45475a;color:#89b4fa;font-size:22px;cursor:pointer;box-shadow:0 4px 16px rgba(0,0,0,.5);display:none;align-items:center;justify-content:center}
      `;
    panel.innerHTML += `
      <div id="wrc-head"><span style="display:flex;align-items:center"><span class="wrc-dot" id="wrc-dot"></span><b>DevTools 全量抓取</b></span><span style="cursor:pointer" id="wrc-collapse">—</span></div>
      <div id="wrc-body">
        <div class="wrc-stats">
          <div class="wrc-stat"><b id="wrc-c-res">0</b><span>资源</span></div>
          <div class="wrc-stat"><b id="wrc-c-net">0</b><span>网络</span></div>
          <div class="wrc-stat"><b id="wrc-c-con">0</b><span>控制台</span></div>
          <div class="wrc-stat"><b id="wrc-c-time">00:00</b><span>时长</span></div>
        </div>
        <div class="wrc-row">
          <button class="wrc-btn" id="wrc-toggle">▶ 开始监听</button>
          <button class="wrc-btn" id="wrc-export">📦 导出 ZIP</button>
          <button class="wrc-btn" id="wrc-shot">📷 截图</button>
          <button class="wrc-btn" id="wrc-clear">🗑 清空</button>
        </div>
        <div class="wrc-tabs" id="wrc-tabs">
          ${TABS.map(([k, l]) => `<span class="wrc-tab${k === currentTab ? ' active' : ''}" data-tab="${k}">${l}</span>`).join('')}
        </div>
        <div class="wrc-list" id="wrc-list"><div class="wrc-item" style="color:#6c7086">点击「开始监听」后，这里实时显示抓到的数据…</div></div>
        <div class="wrc-hint">💡 覆盖 DevTools：Network（请求/响应头与体）、Sources（源码/内联脚本）、Console（全量日志+堆栈）、Performance（导航/绘制/资源/LCP/CLS/长任务/内存）、Application（cookies/存储/IndexedDB/Cache/SW）、Elements（DOM树/Shadow DOM）、Security（协议/权限）、Device（UA/屏幕/GPU/网络类型）。</div>
      </div>
    `;
    document.body.appendChild(panel);

    const minBtn = document.createElement('button');
    minBtn.id = 'wrc-min';
    minBtn.textContent = '🧲';
    minBtn.title = 'DevTools 全量抓取';
    document.body.appendChild(minBtn);

    // 拖拽
    let drag = null;
    $('#wrc-head').addEventListener('mousedown', (e) => {
      if (e.target.id === 'wrc-collapse') return;
      drag = { x: e.clientX - panel.offsetLeft, y: e.clientY - panel.offsetTop };
    });
    document.addEventListener('mousemove', (e) => {
      if (!drag) return;
      panel.style.left = (e.clientX - drag.x) + 'px';
      panel.style.top = (e.clientY - drag.y) + 'px';
      panel.style.right = 'auto'; panel.style.bottom = 'auto';
    });
    document.addEventListener('mouseup', () => (drag = null));

    $('#wrc-collapse').onclick = () => { panel.style.display = 'none'; minBtn.style.display = 'flex'; };
    minBtn.onclick = () => { panel.style.display = 'flex'; minBtn.style.display = 'none'; };

    $('#wrc-toggle').onclick = toggleListen;
    $('#wrc-export').onclick = exportZip;
    $('#wrc-clear').onclick = clearAll;
    $('#wrc-shot').onclick = screenshot;

    $('#wrc-tabs').addEventListener('click', (e) => {
      const t = e.target.closest('.wrc-tab');
      if (!t) return;
      currentTab = t.dataset.tab;
      $$('.wrc-tab', panel).forEach((x) => x.classList.toggle('active', x.dataset.tab === currentTab));
      renderTab();
    });
  }

  function renderTab() {
    const list = $('#wrc-list');
    if (!list) return;
    list.innerHTML = '';
    const add = (tag, html, cls = '') => {
      const div = document.createElement('div');
      div.className = 'wrc-item ' + cls;
      div.innerHTML = `<span class="tag">${tag}</span>${html}`;
      list.appendChild(div);
    };
    const esc = (s) => String(s || '').replace(/</g, '&lt;').replace(/\n/g, ' ');

    if (currentTab === 'resources') {
      const arr = [...state.resources.values()].reverse();
      if (!arr.length) list.innerHTML = '<div class="wrc-item" style="color:#6c7086">暂无资源记录</div>';
      arr.slice(0, 500).forEach((r) => add(r.type, esc(r.url)));
    } else if (currentTab === 'network') {
      const arr = state.networkLogs.slice().reverse();
      if (!arr.length) list.innerHTML = '<div class="wrc-item" style="color:#6c7086">暂无网络记录</div>';
      arr.slice(0, 500).forEach((l) => add(`${l.method} ${l.status}`, esc(l.url)));
    } else if (currentTab === 'console') {
      const arr = state.consoleLogs.slice().reverse();
      if (!arr.length) list.innerHTML = '<div class="wrc-item" style="color:#6c7086">暂无控制台记录</div>';
      arr.slice(0, 500).forEach((l) => add(l.level, esc(l.args.join(' ')), 'lv-' + l.level));
    } else if (currentTab === 'errors') {
      const arr = state.errors.slice().reverse();
      if (!arr.length) list.innerHTML = '<div class="wrc-item" style="color:#6c7086">暂无错误</div>';
      arr.slice(0, 500).forEach((e) => add(e.kind, esc((e.message || e.reason || '') + ' ' + (e.source || '')), 'lv-error'));
    } else if (currentTab === 'perf') {
      if (!state.perfEntries.length) list.innerHTML = '<div class="wrc-item" style="color:#6c7086">暂无性能条目</div>';
      state.perfEntries.slice(-500).forEach((e) => add(e.kind, esc(JSON.stringify(e).slice(0, 200))));
    } else if (currentTab === 'app') {
      const items = [
        ['cookies', (document.cookie || '').split(';').filter(Boolean).length + ' 条'],
        ['localStorage', Object.keys(safeKeys(localStorage)).length + ' 项'],
        ['sessionStorage', Object.keys(safeKeys(sessionStorage)).length + ' 项'],
        ['serviceWorker', navigator.serviceWorker ? '已注册' : '不可用'],
        ['indexedDB', '导出时遍历'],
        ['cacheStorage', '导出时遍历'],
      ];
      items.forEach(([k, v]) => add(k, esc(v)));
    } else if (currentTab === 'page') {
      add('url', esc(location.href));
      add('title', esc(document.title));
      add('html', esc(document.documentElement.outerHTML.length + ' 字符'));
      add('links', esc($$('a[href]').length + ' 个'));
      add('iframes', esc($$('iframe').length + ' 个'));
      add('scripts', esc($$('script').length + ' 个'));
      add('styles', esc($$('style,link[rel=stylesheet]').length + ' 个'));
    }
  }

  function safeKeys(s) { const o = {}; try { for (let i = 0; i < s.length; i++) o[s.key(i)] = 1; } catch {} return o; }

  let timerId = null;
  function toggleListen() {
    state.listening = !state.listening;
    const btn = $('#wrc-toggle');
    const dot = $('#wrc-dot');
    if (state.listening) {
      state.startTime = Date.now();
      btn.textContent = '⏹ 停止监听';
      btn.classList.add('stop');
      dot.classList.add('on');
      scanDOM();
      timerId = setInterval(() => {
        const s = Math.floor((Date.now() - state.startTime) / 1000);
        $('#wrc-c-time').textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
      }, 500);
    } else {
      btn.textContent = '▶ 开始监听';
      btn.classList.remove('stop');
      dot.classList.remove('on');
      clearInterval(timerId);
      scanDOM();
      alert(`⏹ 已停止监听\n资源 ${state.resources.size} · 网络 ${state.networkLogs.length} · 控制台 ${state.consoleLogs.length} · 错误 ${state.errors.length} · 性能 ${state.perfEntries.length}\n点击「导出 ZIP」打包下载全部数据。`);
    }
  }

  function clearAll() {
    if (!confirm('确定清空所有已记录数据？')) return;
    state.resources.clear();
    state.networkLogs = [];
    state.wsLogs = [];
    state.consoleLogs = [];
    state.errors = [];
    state.perfEntries = [];
    state.logId = 0;
    renderTab();
    updateStats();
  }

  function updateStats() {
    const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
    set('#wrc-c-res', state.resources.size);
    set('#wrc-c-net', state.networkLogs.length);
    set('#wrc-c-con', state.consoleLogs.length);
  }

  function panelAddItem() {
    updateStats();
    if ($('#wrc-panel') && $('#wrc-panel').style.display !== 'none' && currentTab === 'resources') renderTab();
    // 其它标签页由 renderTab 的节流处理，避免高频刷新卡顿
  }

  // ============================================================
  // 初始化
  // ============================================================
  function init() {
    setupConsole();
    setupErrorCapture();
    setupPerformanceObserver();
    setupMutationObserver();
    if (document.body) createPanel();
    else document.addEventListener('DOMContentLoaded', createPanel);
    if (typeof GM_registerMenuCommand === 'function') {
      GM_registerMenuCommand('🧲 开始/停止监听', toggleListen);
      GM_registerMenuCommand('📦 导出 ZIP', exportZip);
      GM_registerMenuCommand('📷 截图', screenshot);
      GM_registerMenuCommand('🗑 清空记录', clearAll);
    }
  }
  init();
})();
