/* 书忆 · WebDAV 与局域网直连同步（无第三方依赖，纯本地/自建服务） */
(function (global) {
  'use strict';
  const BX = global.BX || (global.BX = {});
  const DEFAULT_FILE = 'shuyi-journal.json';
  let autoTimer = null;
  let applyingRemote = false;
  const lan = { pc: null, dc: null, status: '未连接', incoming: null, onStatus: null };
  const CHUNK = 24000;

  function b64encode(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    bytes.forEach(b => { bin += String.fromCharCode(b); });
    return btoa(bin);
  }
  function b64decode(b64) {
    const bin = atob(b64.replace(/\s/g, ''));
    const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }
  function encodeCode(obj) { return 'SY1-' + b64encode(JSON.stringify(obj)); }
  function decodeCode(code) {
    const raw = String(code || '').trim().replace(/^SY1-/i, '');
    const obj = JSON.parse(b64decode(raw));
    if (!obj || typeof obj !== 'object' || !obj.sdp) throw new Error('转移码无效');
    return obj;
  }

  /* ---------- WebDAV ---------- */
  function cfg() {
    return Object.assign({ url: '', user: '', pass: '', file: DEFAULT_FILE, auto: false, lastSync: '' },
      BX.store.settings().webdav || {});
  }
  function endpoint(c) {
    let url = String(c.url || '').trim();
    if (!url) throw new Error('请先填写 WebDAV 地址');
    if (!/^https?:\/\//i.test(url)) throw new Error('WebDAV 地址需以 http:// 或 https:// 开头');
    if (/\.json(\?.*)?$/i.test(url)) return url;
    return url.replace(/\/+$/, '') + '/' + (c.file || DEFAULT_FILE).replace(/^\/+/, '');
  }
  function authHeader(c) {
    if (!c.user) return '';
    return 'Basic ' + b64encode(`${c.user}:${c.pass || ''}`);
  }
  function headers(c, withBody) {
    const h = {};
    if (withBody) h['Content-Type'] = 'application/json;charset=utf-8';
    const auth = authHeader(c);
    if (auth) h['Authorization'] = auth;
    return h;
  }
  function statusMessage(res) {
    if (res.status === 401 || res.status === 403) return '认证失败：请检查 WebDAV 用户名与密码';
    if (res.status === 404) return '远端文件不存在，可先点击「上传到 WebDAV」创建';
    return `WebDAV 请求失败（HTTP ${res.status}）`;
  }
  function stampSync() {
    applyingRemote = true;
    try { BX.store.updateSettings({ webdav: Object.assign(cfg(), { lastSync: new Date().toISOString() }) }); }
    finally { applyingRemote = false; }
  }

  async function upload(opts) {
    const o = opts || {};
    const c = cfg();
    const url = endpoint(c);
    const body = BX.store.exportJSON();
    const res = await fetch(url, { method: 'PUT', headers: headers(c, true), body });
    if (!res.ok) throw new Error(statusMessage(res));
    stampSync();
    if (!o.silent) BX.toast('已上传到 WebDAV ☁');
    return { bytes: body.length, url };
  }
  async function download() {
    const c = cfg();
    const url = endpoint(c);
    const res = await fetch(url, { method: 'GET', headers: headers(c, false), cache: 'no-store' });
    if (!res.ok) throw new Error(statusMessage(res));
    const obj = JSON.parse(await res.text());
    if (!obj || !Array.isArray(obj.diaries)) throw new Error('远端文件格式不正确');
    applyingRemote = true;
    let result;
    try { result = BX.store.applyRemote(obj); stampSync(); }
    finally { applyingRemote = false; }
    BX.toast(`已从 WebDAV 合并：新增 ${result.added} · 更新 ${result.updated} 篇`);
    return result;
  }
  async function test() {
    const c = cfg();
    const url = endpoint(c);
    const res = await fetch(url, { method: 'GET', headers: headers(c, false), cache: 'no-store' });
    if (res.ok || res.status === 404) return { ok: true, status: res.status };
    throw new Error(statusMessage(res));
  }
  function scheduleAuto() {
    if (applyingRemote) return;
    const c = cfg();
    if (!c.auto || !c.url) return;
    clearTimeout(autoTimer);
    autoTimer = setTimeout(() => {
      upload({ silent: true }).catch(() => {});
    }, 10000);
  }

  /* ---------- 局域网直连互传（WebRTC DataChannel，无需服务器/外网） ---------- */
  function setStatus(text) {
    lan.status = text;
    if (lan.onStatus) { try { lan.onStatus(text); } catch (e) {} }
  }
  function resetLan() {
    try { if (lan.dc) lan.dc.close(); } catch (e) {}
    try { if (lan.pc) lan.pc.close(); } catch (e) {}
    lan.pc = null; lan.dc = null; lan.incoming = null;
    setStatus('未连接');
  }
  function waitIce(pc, ms) {
    return new Promise(resolve => {
      if (pc.iceGatheringState === 'complete') return resolve();
      let done = false;
      const finish = () => { if (done) return; done = true; clearTimeout(timer); pc.removeEventListener('icegatheringstatechange', check); resolve(); };
      const check = () => { if (pc.iceGatheringState === 'complete') finish(); };
      const timer = setTimeout(finish, ms || 5000);
      pc.addEventListener('icegatheringstatechange', check);
    });
  }
  function newPeer() {
    if (typeof RTCPeerConnection === 'undefined') throw new Error('当前浏览器不支持局域网直连，请使用 WebDAV 方式');
    return new RTCPeerConnection({ iceServers: [] });
  }
  function sendPayload(dc) {
    const text = BX.store.exportJSON();
    const n = Math.ceil(text.length / CHUNK) || 1;
    dc.send(JSON.stringify({ t: 'begin', n, total: BX.store.allDiaries().length }));
    for (let i = 0; i < n; i++) dc.send(JSON.stringify({ t: 'chunk', i, c: text.slice(i * CHUNK, (i + 1) * CHUNK) }));
    dc.send(JSON.stringify({ t: 'end' }));
    setStatus(`已发送 ${BX.store.allDiaries().length} 篇日记，等待对方合并…`);
  }
  function handleMessage(raw) {
    let msg;
    try { msg = JSON.parse(raw); } catch (e) { setStatus('收到无法识别的数据'); return; }
    if (msg.t === 'begin') { lan.incoming = { n: msg.n, parts: [] }; setStatus(`正在接收 ${msg.total || 0} 篇日记…`); }
    else if (msg.t === 'chunk' && lan.incoming) {
      lan.incoming.parts[msg.i] = msg.c;
      setStatus(`接收中 ${lan.incoming.parts.filter(Boolean).length}/${lan.incoming.n}`);
    } else if (msg.t === 'end' && lan.incoming) {
      const inc = lan.incoming; lan.incoming = null;
      try {
        const obj = JSON.parse(inc.parts.join(''));
        const r = BX.store.applyRemote(obj);
        setStatus(`同步完成：新增 ${r.added} · 更新 ${r.updated} 篇`);
        BX.toast(`局域网转移完成：新增 ${r.added} · 更新 ${r.updated} 篇 📡`);
        BX.app.render();
      } catch (e) { setStatus('数据合并失败：' + e.message); BX.toast('数据合并失败'); }
      setTimeout(resetLan, 2500);
    }
  }
  function bindChannel(dc) {
    lan.dc = dc;
    dc.onopen = () => { setStatus('直连已建立，正在传输…'); try { sendPayload(dc); } catch (e) { setStatus('发送失败：' + e.message); } };
    dc.onmessage = e => handleMessage(e.data);
    dc.onclose = () => { if (lan.status !== '未连接') setStatus('连接已关闭'); };
    dc.onerror = () => setStatus('连接异常，请重新生成转移码');
  }
  async function createOffer() {
    resetLan();
    lan.pc = newPeer();
    bindChannel(lan.pc.createDataChannel('shuyi-sync', { ordered: true }));
    const offer = await lan.pc.createOffer();
    await lan.pc.setLocalDescription(offer);
    await waitIce(lan.pc);
    setStatus('已生成邀请码，请发给同一局域网的另一台设备');
    return encodeCode({ t: 'offer', sdp: lan.pc.localDescription.sdp });
  }
  async function acceptOffer(code) {
    const pkt = decodeCode(code);
    if (pkt.t !== 'offer') throw new Error('请粘贴对方生成的「邀请码」');
    resetLan();
    lan.pc = newPeer();
    lan.pc.ondatachannel = e => bindChannel(e.channel);
    await lan.pc.setRemoteDescription({ type: 'offer', sdp: pkt.sdp });
    const answer = await lan.pc.createAnswer();
    await lan.pc.setLocalDescription(answer);
    await waitIce(lan.pc);
    setStatus('已生成应答码，请回传给发起方');
    return encodeCode({ t: 'answer', sdp: lan.pc.localDescription.sdp });
  }
  async function acceptAnswer(code) {
    if (!lan.pc || !lan.pc.localDescription || lan.pc.localDescription.type !== 'offer') throw new Error('请先生成邀请码');
    const pkt = decodeCode(code);
    if (pkt.t !== 'answer') throw new Error('请粘贴对方生成的「应答码」');
    await lan.pc.setRemoteDescription({ type: 'answer', sdp: pkt.sdp });
    setStatus('已接收应答码，正在建立直连…');
  }

  BX.sync = {
    DEFAULT_FILE, cfg, endpoint, authHeader, headers,
    upload, download, test, scheduleAuto,
    encodeCode, decodeCode, createOffer, acceptOffer, acceptAnswer,
    resetLan, setStatus, lanStatus: () => lan.status
  };
})(window);
