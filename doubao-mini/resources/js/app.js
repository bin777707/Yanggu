/* ================================================================
   豆包 mini — app.js  (vanilla JS, 无构建依赖)
   ================================================================ */
'use strict';

const $  = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
/* 原生运行检测：Neutralino 服务端会注入 NL_ARGS 数组，仅打包环境存在 */
const isNative = () => Array.isArray(window.NL_ARGS);

/* ---------------- 存储 ---------------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem('db_' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('db_' + k, JSON.stringify(v)); } catch {} },
};

let state = {
  view: 'home',
  mode: 'chat',                       // chat | work
  chats: store.get('chats', null) || seedChats(),
  activeId: null,
  atts: [],                           // {type:'img'|'grad'|'file', ...}
  ghost: store.get('ghost', false),
  profile: store.get('profile', null),       // 同步到的网页版登录账户; null = 演示账户
  syncedChats: store.get('syncedChats', []), // 同步到的网页版对话列表
  activeSyncedId: null,
  settings: Object.assign({
    theme: 'dark', voice: '默认',
    sw: { enterSend: true, autoSave: true, minor: false, cam: true, mic: true, loc: false, startup: true },
  }, store.get('settings', {})),
  browser: { stack: [], idx: -1, url: '' },
  history: store.get('history', []),
};

function seedChats() {
  const t = ['工作', '有什么工作要处理', 'UI 参考：豆包截图整理', 'Python 环境问题', '周末旅行计划'];
  const c = t.map((title, i) => ({ id: 'c' + Date.now() + i, title, ts: Date.now() - i * 864e5, msgs: [] }));
  store.set('chats', c);
  return c;
}
const saveChats = () => store.set('chats', state.chats);
const saveSettings = () => store.set('settings', state.settings);

/* ---------------- 账户（跟随网页版登录账户同步，未同步时用演示账户） ---------------- */
const DEMO_PROFILE = {
  name: 'HongBin2', plan: '免费版', phone: '+86 131****0725',
  doubaoId: 'db_mini_2026', bio: '这个人很懒，什么都没写', demo: true,
};
const curProfile = () => state.profile || DEMO_PROFILE;

function escHtml(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function validAvatarUrl(u) {
  return typeof u === 'string' && (/^https?:\/\//.test(u) || /^data:image\//.test(u));
}
function accInitials(name) {
  const n = String(name || '?').trim();
  if (!n) return '?';
  if (/^[\u4e00-\u9fa5]/.test(n)) return n.slice(0, 2);
  const cap = n.match(/[A-Z]/g);
  let r = n[0].toUpperCase();
  if (cap && cap.length > 1) r += cap[1]; else if (n[1]) r += n[1];
  return r.toUpperCase();
}
function avatarInner(p = curProfile()) {
  if (p && validAvatarUrl(p.avatarUrl)) return `<img src="${escHtml(p.avatarUrl)}" alt="">`;
  return escHtml(accInitials(p && p.name));
}
function formatPhone(raw) {
  const v = String(raw || '').trim();
  if (!v) return '';
  if (v.includes('*')) return v;
  const d = v.replace(/\D/g, '');
  const m = d.length === 13 && d.startsWith('86') ? d.slice(2) : d;
  if (m.length === 11) return `+86 ${m.slice(0, 3)}****${m.slice(-4)}`;
  return v;
}
function renderAccount() {
  const p = curProfile();
  const nameEl = $('#acc-name'), planEl = $('#acc-plan'), avEl = $('#acc-avatar'), badge = $('#acc-badge');
  if (nameEl) nameEl.textContent = p.name || '未登录';
  if (planEl) planEl.textContent = p.demo ? '演示账户 · 未同步' : `${p.plan || '已登录'} · 已同步`;
  if (avEl) avEl.innerHTML = avatarInner(p);
  if (badge) { badge.textContent = p.demo ? '未同步' : '已同步'; badge.classList.toggle('ok', !p.demo); }
}

/* 本地存储真实占用 (替代写死的缓存数字) */
function storageSizeMB() {
  let n = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('db_')) n += (k + (localStorage.getItem(k) || '')).length * 2;
    }
  } catch {}
  return n / 1048576;
}
const fmtMB = mb => (mb < 0.01 ? Math.max(1, Math.round(mb * 1024)) + ' KB' : mb.toFixed(2) + ' MB');
function cleanCacheData() {
  const before = storageSizeMB();
  state.history = []; store.set('history', []);
  state.chats.forEach(c => c.msgs.forEach(m => { if (m.atts) m.atts = m.atts.filter(a => a.type !== 'img'); }));
  saveChats();
  return Math.max(0, before - storageSizeMB());
}

/* ---------------- Toast ---------------- */
let toastT;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => el.classList.remove('show'), 2200);
}

/* ---------------- 视图切换 ---------------- */
const TITLES = { home: '豆包', discover: '发现', browser: '浏览器', settings: '设置', chat: '对话' };
function switchView(v, opts = {}) {
  state.view = v;
  $$('.view').forEach(s => s.classList.add('hidden'));
  $('#view-' + v).classList.remove('hidden');

  // 输入坞跟随首页/对话
  const dock = $('#dock');
  if (v === 'home') $('#dock-slot-home').appendChild(dock);
  if (v === 'chat') $('#dock-slot-chat').appendChild(dock);

  // 侧栏高亮
  $$('.sb-nav-btn').forEach(b => b.classList.toggle('on', b.dataset.view === v));
  $('#topbar-title').textContent = v === 'chat' ? (activeChat()?.title || '对话') : TITLES[v];
  $('#btn-call').style.display = (v === 'home' || v === 'chat') ? '' : 'none';

  if (v === 'chat') scrollMsgs();
  if (v !== 'browser') $('#hist-panel').classList.add('hidden');
  if (v !== 'settings') return;
  if (opts.setting) renderSettings(opts.setting);
}

/* ---------------- 侧栏：对话列表 ---------------- */
const activeChat = () => state.chats.find(c => c.id === state.activeId);

function openWebChat(c) {
  state.activeSyncedId = c.id; state.activeId = null;
  renderChatList($('#sb-search-input').value);
  if (svc.ready) { openServiceChat(c); return; }
  if (isNative()) { openExternal(c.url); toast('已在独立窗口打开网页版对话'); return; }
  switchView('browser');
  setTimeout(() => brNavigate(c.url), 60);
}

function renderChatList(filter = '') {
  const box = $('#chat-list');
  const f = filter || '';
  let any = false;
  box.innerHTML = '';
  const mkLabel = t => { const d = document.createElement('div'); d.className = 'sb-label'; d.textContent = t; box.appendChild(d); };

  // 已同步的网页版登录账户对话 (跟随账户)
  const synced = state.syncedChats.filter(c => !f || c.title.includes(f));
  if (state.syncedChats.length) {
    mkLabel('网页版对话（已同步）');
    for (const c of synced) {
      any = true;
      const el = document.createElement('button');
      el.className = 'sb-item' + (c.id === state.activeSyncedId ? ' on' : '');
      el.innerHTML = `<svg class="ico16" style="flex:none;opacity:.7"><use href="#i-chat"/></svg><span class="t"></span><span class="sb-tag">网页</span><span class="del" title="删除"><svg class="ico14"><use href="#i-trash"/></svg></span>`;
      el.querySelector('.t').textContent = c.title;
      el.onclick = e => { if (e.target.closest('.del')) { deleteSyncedChat(c); return; } openWebChat(c); };
      box.appendChild(el);
    }
  }

  // 本地演示对话
  const list = state.chats.filter(c => !f || c.title.includes(f));
  if (state.syncedChats.length && list.length) mkLabel('本地对话（演示）');
  for (const c of list) {
    any = true;
    const el = document.createElement('button');
    el.className = 'sb-item' + (c.id === state.activeId ? ' on' : '');
    el.innerHTML = `<svg class="ico16" style="flex:none;opacity:.7"><use href="#i-chat"/></svg>
      <span class="t"></span><span class="del" title="删除"><svg class="ico14"><use href="#i-trash"/></svg></span>`;
    el.querySelector('.t').textContent = c.title;
    el.onclick = e => {
      if (e.target.closest('.del')) {
        state.chats = state.chats.filter(x => x.id !== c.id);
        if (state.activeId === c.id) { state.activeId = null; switchView('home'); }
        saveChats(); renderChatList($('#sb-search-input').value); return;
      }
      state.activeSyncedId = null;
      openChat(c.id);
    };
    box.appendChild(el);
  }
  if (!any) box.innerHTML = '<div style="padding:14px 8px;color:var(--tx-3);font-size:12.5px">没有匹配的对话</div>';
}

function newChat() {
  const c = { id: 'c' + Date.now(), title: '新对话', ts: Date.now(), msgs: [] };
  state.chats.unshift(c);
  state.activeId = c.id;
  saveChats(); renderChatList();
  $('#msgs').innerHTML = '<div class="msg-note" id="msg-note">演示模式 · 回复由本地生成，点击侧栏「浏览器」可访问完整网页版豆包</div>';
  switchView('chat');
  $('#input').focus();
}

function openChat(id) {
  state.activeId = id;
  renderChatList($('#sb-search-input').value);
  renderMsgs();
  switchView('chat');
}

/* ---------------- 首页 ---------------- */
const QUICK = {
  chat: [
    ['✍️', '写作灵感', '帮我写一段朋友圈文案，主题是冬日旅行'],
    ['🌐', '中英翻译', '把这句话翻译成英文：今天天气真不错'],
    ['📊', '周报总结', '帮我把今天的工作整理成一份周报'],
    ['💻', '代码助手', '写一个 Python 脚本，批量重命名文件'],
    ['🎨', '图像生成', '画一只戴围巾的柴犬，吉卜力风格'],
    ['🔍', 'AI 搜索', '搜索一下本周 AI 行业的大事件'],
  ],
  work: [
    ['📝', '会议纪要', '把这段会议记录整理成结构化纪要：'],
    ['📧', '邮件回复', '帮我写一封礼貌的项目延期致歉邮件'],
    ['📑', 'PPT 大纲', '为「Q4 复盘」生成一份 10 页 PPT 大纲'],
    ['📈', '数据分析', '帮我分析这组销售数据的趋势和结论'],
    ['📄', '简历优化', '优化我的简历中「项目经历」部分：'],
    ['🧭', '竞品调研', '列出智能体产品的三个差异化机会点'],
  ],
};
const GREET = { chat: '有什么我能帮你的吗？', work: '今天有什么工作要处理？' };

function renderQuick() {
  const box = $('#quick-chips');
  box.innerHTML = '';
  for (const [em, name, prompt] of QUICK[state.mode]) {
    const b = document.createElement('button');
    b.className = 'q-chip';
    b.innerHTML = `<span class="em">${em}</span><span></span>`;
    b.lastElementChild.textContent = name;
    b.title = prompt;
    b.onclick = () => { $('#input').value = prompt; autoGrow(); $('#input').focus(); };
    box.appendChild(b);
  }
  // 连接网页版
  const link = document.createElement('button');
  link.className = 'q-chip';
  link.style.borderColor = 'rgba(78,110,242,.5)';
  link.innerHTML = `<span class="em">🟢</span><span>连接网页版豆包</span>`;
  link.onclick = connectWebDoubao;
  box.appendChild(link);
}

function connectWebDoubao() {
  if (isNative()) {
    openExternal('https://www.doubao.com/');
    toast('已在应用窗口中打开网页版豆包');
  } else {
    switchView('browser');
    setTimeout(() => brNavigate('https://www.doubao.com/'), 60);
  }
}

/* ---------------- 输入坞 ---------------- */
function autoGrow() {
  const t = $('#input');
  t.style.height = 'auto';
  t.style.height = Math.min(t.scrollHeight, 160) + 'px';
  $('#btn-send').disabled = !t.value.trim() && !state.atts.length;
}

function renderAtts() {
  const box = $('#att-thumbs');
  box.innerHTML = '';
  box.classList.toggle('hidden', !state.atts.length);
  state.atts.forEach((a, i) => {
    const d = document.createElement('div');
    d.className = 'th' + (a.type === 'file' ? ' file-th' : '');
    if (a.type === 'img') d.innerHTML = `<img src="${a.src}" alt="">`;
    else if (a.type === 'grad') d.style.background = a.css;
    else if (a.type === 'file') d.innerHTML = `<svg class="ico16"><use href="#i-file"/></svg><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></span>`;
    if (a.type === 'file') d.querySelector('span').textContent = a.name;
    const rm = document.createElement('span');
    rm.className = 'rm'; rm.textContent = '✕';
    rm.onclick = () => { state.atts.splice(i, 1); renderAtts(); autoGrow(); };
    d.appendChild(rm);
    box.appendChild(d);
  });
}

function addAtt(a) {
  if (state.atts.length >= 6) { toast('最多添加 6 个附件'); return; }
  state.atts.push(a);
  renderAtts(); autoGrow();
}

/* 演示回复脑 */
function brain(text, atts) {
  if (atts && atts.some(a => a.type !== 'file'))
    return '我看到了你发送的图片。**演示模式**下我无法真正识别图片内容 —— 点击侧栏「浏览器」进入网页版豆包，就能上传图片获得完整的视觉理解能力。';
  if (atts && atts.some(a => a.type === 'file'))
    return '文件已收到。在网页版豆包中我可以直接解析文档内容（PDF / Word / 表格都可以），本地演示模式暂不支持读取文件。';
  const t = text.toLowerCase();
  const has = (...k) => k.some(x => t.includes(x));
  if (has('你好', '您好', 'hi', 'hello', '在吗')) return '你好呀！我是豆包 mini 的本地演示助手 👋\n\n当前是**离线演示模式**，回复由本地生成。点击顶部「🌐 连接网页版豆包」或侧栏「浏览器」，即可接入完整的网页版能力。';
  if (has('周报', '工作总结')) return '好的，帮你拟一份周报框架：\n\n**本周进展**\n1. 完成 Doubao-enhance 客户端 UI 高仿还原\n2. 打通网页版嵌入与内核浏览器\n3. 语音通话、附件面板联调完成\n\n**下周计划**\n1. 打包发布 mini 安装包\n2. 补充浅色主题\n\n**风险与求助**\n- 需要确认应用商店上架材料';
  if (has('翻译', 'translate', '英文')) return 'Sure! Here is the translation:\n\n> 今天天气真不错\n\n**Today the weather is really nice.**\n\n需要更口语化或更正式的版本可以告诉我～';
  if (has('代码', 'python', '脚本', 'code')) return '这是一个批量重命名文件的 Python 示例：\n\n```python\nfrom pathlib import Path\n\nfor i, p in enumerate(sorted(Path(".").glob("*.jpg")), 1):\n    p.rename(p.with_name(f"img_{i:03d}{p.suffix}"))\n```\n\n把 `Path(".")` 换成你的目录即可运行。';
  if (has('画', '图像', '柴犬', '图片生成')) return '🎨 图像生成已就绪（演示）：\n\n「一只戴红色围巾的柴犬，吉卜力动画风格，冬日雪景」\n\n在网页版中点击输入框的 **✨ AI创作** 即可生成真实图片。';
  if (has('搜索', '新闻', '大事')) return '🔍 AI 搜索（演示）：本周行业热点摘要 —\n\n1. 多模态智能体正在从「对话」转向「干活」\n2. 端侧小模型 + 云端大模型混合架构成为主流\n3. 浏览器形态的 AI 客户端重新受到关注\n\n完整实时搜索请接入网页版。';
  if (has('你是谁', '介绍', '能做什么')) return '我是 **豆包 mini** —— 一个网页套壳 + 高仿 UI 的轻量客户端：\n\n- 🎯 高仿豆包 App 界面（首页 / 通话 / 发现 / 设置）\n- 🌐 可嵌入网页版豆包，登录即用\n- 🕶️ 内置隐蔽浏览器，支持无痕浏览\n- 📦 独立打包，体积只有几 MB';
  if (has('谢谢', '感谢', '3q')) return '不客气，随时找我～ 😄';
  if (has('再见', '拜拜', 'bye')) return '再见！保持联系 👋';
  return `我收到了你的消息：「${text.slice(0, 40)}${text.length > 40 ? '…' : ''}」\n\n这是**本地演示回复**。接入网页版后，这里会是真正的豆包在回答 —— 点击侧栏「浏览器」或首页的「连接网页版豆包」试试。`;
}

function md(src) {
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const codes = [];
  let s = esc(src).replace(/```(\w*)\n?([\s\S]*?)```/g, (_, l, c) => {
    codes.push(`<pre><code>${c.replace(/\n$/, '')}</code></pre>`);
    return `\u0000${codes.length - 1}\u0000`;
  });
  s = s.replace(/`([^`\n]+)`/g, '<code>$1</code>');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/^&gt; (.*)$/gm, '<p style="opacity:.75;border-left:3px solid var(--line-2);padding-left:10px">$1</p>');
  s = s.split(/\n{2,}/).map(p => {
    if (p.includes('\u0000')) return p;
    const lines = p.split('\n');
    if (lines.every(l => /^\d+\.\s/.test(l) || /^\u2022\s/.test(l) || l === ''))
      return '<ul>' + lines.filter(Boolean).map(l => `<li>${l.replace(/^(\d+\.|\u2022)\s/, '')}</li>`).join('') + '</ul>';
    return '<p>' + lines.join('<br>') + '</p>';
  }).join('');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => codes[+i]);
}

function attsHTML(atts = []) {
  return atts.map(a => {
    if (a.type === 'img') return `<div class="m-thumbs"><img src="${a.src}"></div>`;
    if (a.type === 'grad') return `<div class="m-thumbs"><div style="width:88px;height:88px;border-radius:10px;background:${a.css}"></div></div>`;
    if (a.type === 'file') return `<div class="m-thumbs"><div class="f">📄 ${a.name}</div></div>`;
    return '';
  }).join('');
}

function msgEl(m) {
  const el = document.createElement('div');
  el.className = 'msg ' + (m.role === 'me' ? 'me' : 'bot');
  const av = m.role === 'me' ? `<div class="m-av avatar av-me" style="margin-top:2px">${avatarInner()}</div>`
    : '<div class="m-av"><svg class="ico16" style="color:#fff"><use href="#i-logo"/></svg></div>';
  el.innerHTML = `${av}<div class="m-body">
    ${m.role === 'bot' ? '<div class="m-name">豆包</div>' : ''}
    <div class="m-bubble">${attsHTML(m.atts)}<div class="m-text"></div></div>
    ${m.role === 'bot' ? '<div class="m-acts"><button class="act-copy">复制</button></div>' : ''}
  </div>`;
  el.querySelector('.m-text').innerHTML = md(m.text);
  const cp = el.querySelector('.act-copy');
  if (cp) cp.onclick = () => { navigator.clipboard?.writeText(m.text); toast('已复制'); };
  return el;
}

function renderMsgs() {
  const box = $('#msgs');
  box.innerHTML = '<div class="msg-note">演示模式 · 回复由本地生成，点击侧栏「浏览器」可访问完整网页版豆包</div>';
  const c = activeChat();
  if (c) c.msgs.forEach(m => box.appendChild(msgEl(m)));
  scrollMsgs();
}
const scrollMsgs = () => { const b = $('#msgs'); b.scrollTop = b.scrollHeight; };

let replying = false;
function sendMsg() {
  const input = $('#input');
  const text = input.value.trim();
  if ((!text && !state.atts.length) || replying) return;

  if (state.view !== 'chat') { if (!activeChat() || activeChat().msgs.length) newChat(); else switchView('chat'); }
  let c = activeChat();
  if (!c) { newChat(); c = activeChat(); }

  const atts = state.atts.slice();
  const msg = { role: 'me', text, atts };
  c.msgs.push(msg);
  if (c.msgs.filter(m => m.role === 'me').length === 1 && text) {
    c.title = text.slice(0, 18) + (text.length > 18 ? '…' : '');
    $('#topbar-title').textContent = c.title;
    renderChatList($('#sb-search-input').value);
  }
  state.atts = []; renderAtts();
  input.value = ''; autoGrow(); saveChats();

  const box = $('#msgs');
  box.appendChild(msgEl(msg)); scrollMsgs();

  // 打字中
  replying = true;
  const typing = document.createElement('div');
  typing.className = 'msg bot';
  typing.innerHTML = `<div class="m-av"><svg class="ico16" style="color:#fff"><use href="#i-logo"/></svg></div>
    <div class="m-body"><div class="m-name">豆包</div>
    <div class="m-bubble"><span class="typing"><i></i><i></i><i></i></span></div></div>`;
  box.appendChild(typing); scrollMsgs();

  if (svc.ready) { sendViaService(c, text, typing); return; }
  const reply = brain(text, atts);
  setTimeout(() => {
    typing.remove();
    const rm = { role: 'bot', text: reply };
    c.msgs.push(rm); saveChats();
    const el = msgEl(rm);
    const target = el.querySelector('.m-text');
    target.textContent = '';
    box.appendChild(el); scrollMsgs();
    let i = 0;
    const tick = () => {
      i += 2 + Math.floor(Math.random() * 3);
      target.textContent = reply.slice(0, i);
      scrollMsgs();
      if (i < reply.length) setTimeout(tick, 16);
      else { target.innerHTML = md(reply); replying = false; scrollMsgs(); }
    };
    tick();
  }, 650 + Math.random() * 500);
}

/* ---------------- 附件 / 相机 / 通话 ---------------- */
const GRADS = [
  'linear-gradient(160deg,#ff9a5a,#ff5e7a)', 'linear-gradient(160deg,#43e97b,#38f9d7)',
  'linear-gradient(160deg,#4facfe,#00f2fe)', 'linear-gradient(160deg,#f6d365,#fda085)',
  'linear-gradient(160deg,#a18cd1,#fbc2eb)', 'linear-gradient(160deg,#30cfd0,#330867)',
];

function openAttach() { $('#attach-panel').classList.remove('hidden'); $('#emoji-pop').classList.add('hidden'); }
function closePops() { $('#attach-panel').classList.add('hidden'); $('#emoji-pop').classList.add('hidden'); $('#hist-panel').classList.add('hidden'); }

async function openCamera() {
  closePops();
  const ov = $('#ov-camera'), v = $('#cam-video');
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    v.srcObject = stream;
    ov._stream = stream;
    ov.classList.remove('hidden');
  } catch { toast('无法访问摄像头（需要权限）'); }
}
function closeCamera() {
  const ov = $('#ov-camera');
  ov._stream?.getTracks().forEach(t => t.stop());
  ov._stream = null;
  ov.classList.add('hidden');
}

/* 通话 */
let callStream = null, audioCtx = null, rafId = 0;
async function openCall() {
  closePops();
  $('#ov-call').classList.remove('hidden');
  try {
    callStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const src = audioCtx.createMediaStreamSource(callStream);
    const an = audioCtx.createAnalyser(); an.fftSize = 256;
    src.connect(an);
    const data = new Uint8Array(an.frequencyBinCount);
    const orb = $('#orb');
    const loop = () => {
      an.getByteFrequencyData(data);
      let sum = 0; for (const d of data) sum += d;
      const lvl = Math.min(sum / data.length / 90, .38);
      orb.style.setProperty('--lvl', lvl.toFixed(3));
      orb.classList.add('speaking');
      $('#call-hint').textContent = lvl > .06 ? '正在聆听…' : '你可以开始说话';
      rafId = requestAnimationFrame(loop);
    };
    loop();
    $('#ca-mic').classList.remove('off');
  } catch {
    toast('麦克风不可用，进入演示通话');
    $('#orb').classList.add('speaking');
    $('#orb').style.setProperty('--lvl', '.14');
  }
}
function closeCall() {
  cancelAnimationFrame(rafId);
  callStream?.getTracks().forEach(t => t.stop()); callStream = null;
  audioCtx?.close().catch(() => {}); audioCtx = null;
  $('#orb').classList.remove('speaking');
  $('#ov-call').classList.add('hidden');
}
function toggleMic() {
  if (!callStream) { toast('麦克风未连接'); return; }
  const track = callStream.getAudioTracks()[0];
  track.enabled = !track.enabled;
  $('#ca-mic').classList.toggle('off', !track.enabled);
  $('#call-mute').style.color = track.enabled ? '' : 'var(--red)';
  $('#speak-pill').textContent = track.enabled ? '请说话' : '已静音';
}

/* ---------------- 发现 ---------------- */
const CATS = ['全部', 'AI学习', '文生图', 'AI写作', '工具', '更多'];
const BOTS = [
  ['Todo for Me', '📝', '#4e6ef2', '一句话生成待办清单，自动拆解任务与截止时间', 'AI学习', '12.3万'],
  ['番茄小说服务管家', '📖', '#ff7a45', '追更、催更、书荒找书一站式服务', '工具', '8.6万'],
  ['背单词神器', '📕', '#2fbf71', '利用碎片时间科学记忆，抗遗忘曲线', 'AI学习', '21.4万'],
  ['查查AI', '🔎', '#38bdf8', '学术名词、论文概念即问即答', 'AI学习', '5.2万'],
  ['豆包作图', '🎨', '#a78bfa', '中英文指令生成海报、头像、插画', '文生图', '33.1万'],
  ['考研上岸', '🎓', '#f59e0b', '制定复习规划，抽背知识点与真题', 'AI学习', '9.8万'],
  ['小红书爆款文案', '✍️', '#f43f5e', '三秒抓眼球标题 + 种草正文一键生成', 'AI写作', '17.7万'],
  ['英语外教 Emma', '🗣️', '#06b6d4', '地道口语陪练，实时纠正发音与语法', '工具', '14.2万'],
  ['简历优化大师', '📄', '#6366f1', '针对目标岗位重写经历，突出亮点', 'AI写作', '7.9万'],
  ['周报生成器', '📊', '#10b981', '把流水账变成结构清晰的漂亮周报', 'AI写作', '11.5万'],
  ['旅行规划师', '✈️', '#f97316', '按预算与天数生成行程，含美食清单', '工具', '6.4万'],
  ['Python 代码助手', '💻', '#8b5cf6', '解释报错、重构代码、写算法题', '工具', '19.0万'],
];
let curCat = '全部';
function renderDiscover() {
  const cr = $('#cat-row');
  cr.innerHTML = '';
  CATS.forEach(c => {
    const b = document.createElement('button');
    b.className = 'cat' + (c === curCat ? ' on' : '');
    b.textContent = c;
    b.onclick = () => { curCat = c; renderDiscover(); };
    cr.appendChild(b);
  });
  const q = $('#bot-search').value.trim();
  const grid = $('#bot-grid');
  grid.innerHTML = '';
  BOTS.filter(b => (curCat === '全部' || b[4] === curCat) && (!q || b[0].includes(q) || b[3].includes(q)))
    .forEach(b => {
      const el = document.createElement('button');
      el.className = 'bot-card';
      el.innerHTML = `
        <div class="bot-ic" style="background:${b[2]}22;border:1px solid ${b[2]}55">${b[1]}</div>
        <div class="bot-name"></div>
        <div class="bot-desc"></div>
        <div class="bot-meta"><span>${b[5]} 人使用</span><span class="bot-go">开始对话 →</span></div>`;
      el.querySelector('.bot-name').textContent = b[0];
      el.querySelector('.bot-desc').textContent = b[3];
      el.onclick = () => {
        newChat();
        $('#input').value = `请扮演「${b[0]}」：`;
        autoGrow(); $('#input').focus();
        toast(`已进入「${b[0]}」`);
      };
      grid.appendChild(el);
    });
  if (!grid.children.length) grid.innerHTML = '<div style="color:var(--tx-3);padding:30px">没有找到相关智能体</div>';
}

/* ---------------- 浏览器 ---------------- */
const BOOKMARKS = [
  ['🟢', '豆包', 'https://www.doubao.com/'],
  ['🅱️', '百度', 'https://www.baidu.com/'],
  ['🔎', '必应', 'https://www.bing.com/'],
  ['🐙', 'GitHub', 'https://github.com/'],
  ['📺', '哔哩哔哩', 'https://www.bilibili.com/'],
  ['知', '知乎', 'https://www.zhihu.com/'],
  ['HN', 'Hacker News', 'https://news.ycombinator.com/'],
];

function renderBookmarks() {
  const row = $('#bm-row');
  row.innerHTML = '';
  BOOKMARKS.forEach(([em, name, url]) => {
    const b = document.createElement('button');
    b.className = 'bm';
    b.innerHTML = `<span class="em">${em}</span><span></span>`;
    b.lastElementChild.textContent = name;
    b.onclick = () => brNavigate(url);
    row.appendChild(b);
  });
}

function normalizeUrl(raw) {
  const s = raw.trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s)) return s;
  if (/^[\w-]+(\.[\w-]+)+/.test(s)) return 'https://' + s;
  if (s === 'localhost' || /^localhost:/.test(s)) return 'http://' + s;
  return 'https://www.bing.com/search?q=' + encodeURIComponent(s);
}

function brNavigate(raw, fromStack) {
  const url = normalizeUrl(raw);
  if (!url) return;
  state.browser.url = url;
  $('#br-input').value = url;
  $('#br-blank').classList.add('hidden');
  const f = $('#br-frame');
  f.src = url;
  const host = (() => { try { return new URL(url).host; } catch { return url; } })();
  $('#br-status').textContent = '加载中… ' + host;
  f.onload = () => { $('#br-status').textContent = '已加载 · ' + host; };

  if (!fromStack) {
    state.browser.stack = state.browser.stack.slice(0, state.browser.idx + 1);
    state.browser.stack.push(url);
    state.browser.idx = state.browser.stack.length - 1;
  }
  if (!state.ghost) {
    state.history = [{ url, host, ts: Date.now() }, ...state.history.filter(h => h.url !== url)].slice(0, 40);
    store.set('history', state.history);
  }
}
function brBack() { if (state.browser.idx > 0) { state.browser.idx--; brNavigate(state.browser.stack[state.browser.idx], true); } }
function brFwd() { if (state.browser.idx < state.browser.stack.length - 1) { state.browser.idx++; brNavigate(state.browser.stack[state.browser.idx], true); } }
function brReload() { if (state.browser.url) { $('#br-frame').src = state.browser.url; $('#br-status').textContent = '刷新中…'; } }

function openExternal(url) {
  const u = url || state.browser.url;
  if (!u) { toast('当前没有打开的页面'); return; }
  if (isNative()) {
    try { Neutralino.window.create(u, { width: 1120, height: 800, title: '豆包', enableInspector: false }); return; } catch {}
  }
  window.open(u, '_blank', 'noopener');
}

function renderHistory() {
  const box = $('#hist-list');
  if (!state.history.length) { box.innerHTML = '<div class="hist-empty">暂无浏览记录' + (state.ghost ? '（无痕模式已开启）' : '') + '</div>'; return; }
  box.innerHTML = '';
  state.history.forEach(h => {
    const el = document.createElement('button');
    el.className = 'hist-item';
    el.innerHTML = `<b></b><i></i>`;
    el.querySelector('b').textContent = h.host;
    el.querySelector('i').textContent = h.url;
    el.onclick = () => { brNavigate(h.url); $('#hist-panel').classList.add('hidden'); };
    box.appendChild(el);
  });
}

/* ---------------- 设置 ---------------- */
const SET_ITEMS = [
  { g: '账号' },
  ['sub', '👑', '#ff9f43', '订阅管理', () => curProfile().plan || ''],
  ['profile', '👤', '#4e6ef2', '个人资料'],
  ['phone', '📱', '#2fbf71', '手机号', () => curProfile().phone || '未同步'],
  ['devices', '💻', '#06b6d4', '登录设备管理', () => String((curProfile().devices && curProfile().devices.length) || (curProfile().demo ? 2 : 1))],
  ['perm', '🔒', '#f43f5e', '权限管理', '1'],
  ['logout-acct', '🌀', '#64748b', '注销或登录账号'],
  ['logout', '⎋', '#ef4444', '退出登录', '', true],
  { g: '通用' },
  ['voice', '🎵', '#a78bfa', '声音与音乐'],
  ['theme', '🎨', '#ec4899', '主题外观'],
  ['general', '⚙️', '#64748b', '通用设置'],
  ['minor', '🧒', '#3b82f6', '未成年人模式'],
  ['cache', '🧹', '#f97316', '清理缓存', () => fmtMB(storageSizeMB())],
  ['feedback', '💬', '#10b981', '问题反馈'],
  ['privacy', '📄', '#94a3b8', '隐私政策'],
  ['terms', '📑', '#94a3b8', '用户协议'],
  ['about', 'ℹ️', '#4e6ef2', '关于豆包'],
];
let curSet = 'profile';

function renderSettings(item) {
  curSet = item || curSet;
  const nav = $('#set-nav-scroll');
  nav.innerHTML = '';
  for (const it of SET_ITEMS) {
    if (it.g) {
      const g = document.createElement('div');
      g.className = 'set-group'; g.textContent = it.g;
      nav.appendChild(g); continue;
    }
    const [id, ic, color, label, badge, danger] = it;
    const b = document.createElement('button');
    b.className = 'set-item' + (id === curSet ? ' on' : '') + (danger ? ' danger' : '');
    const bv = typeof badge === 'function' ? badge() : badge;
    b.innerHTML = `<span class="s-ic" style="background:${color}">${ic}</span><span></span>${bv ? `<span class="s-badge"></span>` : ''}`;
    b.children[1].textContent = label;
    if (bv) b.querySelector('.s-badge').textContent = bv;
    b.onclick = () => renderSettings(id);
    nav.appendChild(b);
  }
  renderSetDetail();
}

const swRow = (k, label, sub) => `<div class="sd-row"><div class="k">${label}${sub ? `<small>${sub}</small>` : ''}</div>
  <button class="switch ${state.settings.sw[k] ? 'on' : ''}" data-sw="${k}"></button></div>`;

function renderSetDetail() {
  const d = $('#set-detail');
  const s = state.settings;
  const p = curProfile();
  const thisDevice = /Android/i.test(navigator.userAgent) ? '本机 · Android'
    : /iPhone|iPad/i.test(navigator.userAgent) ? '本机 · iOS'
    : /Windows/i.test(navigator.userAgent) ? '本机 · Windows'
    : /Macintosh|Mac OS/i.test(navigator.userAgent) ? '本机 · Mac'
    : '本机 · ' + (navigator.platform || '当前设备');
  const extraDevices = (p.devices && p.devices.length) ? p.devices
    : (p.demo ? [{ name: 'Android 手机', time: '2 小时前活跃（演示）' }] : []);
  const deviceRows = `<div class="sd-row"><div class="k">${thisDevice}<small>刚刚活跃 · 当前设备</small></div><div class="v" style="color:var(--green)">当前设备</div></div>`
    + extraDevices.map(dv => `<div class="sd-row"><div class="k">${escHtml(dv.name)}<small>${escHtml(dv.time || dv.lastActive || '已登录')}</small></div><div class="v">退出 <svg class="ico14 chev"><use href="#i-chev-r"/></svg></div></div>`).join('');
  const P = {
    profile: `<h3>个人资料</h3><div class="sd-sub">管理你的公开信息 · ${p.demo ? '当前为演示账户，同步后自动替换为登录账户信息' : '已跟随网页版登录账户同步'}</div>
      <div class="acct-hero"><span class="avatar av-me" style="width:64px;height:64px;font-size:22px">${avatarInner(p)}</span>
        <div><div class="ah-name">${escHtml(p.name)}</div><div class="ah-sub">豆包号：${escHtml(p.doubaoId || '未同步')} · ${escHtml(p.plan || '')}${p.demo ? '（演示）' : ''}</div></div></div>
      <div class="sd-card">
        <div class="sd-row"><div class="k">昵称</div><div class="v">${escHtml(p.name)} <svg class="ico14 chev"><use href="#i-chev-r"/></svg></div></div>
        <div class="sd-row"><div class="k">头像</div><div class="v">${validAvatarUrl(p.avatarUrl) ? '已同步网页版头像' : '未同步'} <svg class="ico14 chev"><use href="#i-chev-r"/></svg></div></div>
        <div class="sd-row"><div class="k">简介</div><div class="v">${escHtml(p.bio || '这个人很懒，什么都没写')}</div></div>
        <div class="sd-row"><div class="k">登录状态<small>${p.demo ? '尚未同步网页版登录账户' : '来源：' + escHtml(p.source || '同步脚本') + ' · ' + escHtml(p.syncedAt ? new Date(p.syncedAt).toLocaleString('zh-CN') : '')}</small></div><div class="v">${p.demo ? '未同步' : '已同步'}</div></div>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <button class="btn-primary" data-act="sync-open">同步登录账户</button>
        <button class="btn-ghost" data-act="sync-web">打开网页版登录</button>
      </div>`,
    sub: `<h3>订阅管理</h3><div class="sd-sub">当前：${escHtml(p.plan || '免费版')} · 额度每日重置${p.demo ? '（演示账户）' : ''}</div>
      <div class="plan-grid">
        <div class="plan"><div class="p-name">免费版</div><div class="p-price">¥0<small>/月</small></div>
          <ul><li>每日基础对话次数</li><li>标准响应速度</li><li>网页版全功能</li></ul>
          ${p.plan === '专业版' ? '<button class="p-btn ghost" data-act="upgrade">切换到免费版</button>' : '<button class="p-btn ghost" disabled style="opacity:.6">当前方案</button>'}</div>
        <div class="plan hot"><span class="p-tag">推荐</span><div class="p-name">专业版</div><div class="p-price">¥19.9<small>/月</small></div>
          <ul><li>80,000 深度思考点数</li><li>极速响应 · 优先体验新功能</li><li>图像生成加量</li></ul>
          ${p.plan === '专业版' ? '<button class="p-btn ghost" disabled style="opacity:.6">当前方案</button>' : '<button class="p-btn" data-act="upgrade">立即开通</button>'}</div>
      </div>
${state.quota && state.quota.pools && state.quota.pools.length ? `<div class="sd-card"><div class="sd-row"><div class="k">网页版额度（爬虫同步）</div><div class="v">实时抓取</div></div>${state.quota.pools.map(pl => `<div class="sd-row"><div class="k">${escHtml(pl.name)}<small>${pl.endTime ? new Date(pl.endTime * 1000).toLocaleDateString('zh-CN') + ' 重置' : '额度池'}</small></div><div class="v">已用 ${escHtml(pl.usedPercent)}%</div></div>`).join('')}</div>` : ''}
      <div class="sd-card"><div class="sd-row"><div class="k">兑换码</div><div class="v">去兑换 <svg class="ico14 chev"><use href="#i-chev-r"/></svg></div></div>
      <div class="sd-row"><div class="k">订阅记录</div><div class="v">暂无 <svg class="ico14 chev"><use href="#i-chev-r"/></svg></div></div></div>`,
    phone: `<h3>手机号</h3><div class="sd-sub">用于登录与安全验证</div>
      <div class="sd-card"><div class="sd-row"><div class="k">当前手机号</div><div class="v">${escHtml(p.phone || '未同步（同步后显示）')}</div></div>
      <div class="sd-row"><div class="k">更换手机号</div><div class="v"><svg class="ico14 chev"><use href="#i-chev-r"/></svg></div></div></div>`,
    devices: `<h3>登录设备管理</h3><div class="sd-sub">当前登录 ${1 + extraDevices.length} 台设备${p.demo ? '（含演示设备）' : ''}</div>
      <div class="sd-card">${deviceRows}</div>`,
    perm: `<h3>权限管理</h3><div class="sd-sub">控制应用可以访问的系统能力</div>
      <div class="sd-card">${swRow('cam', '相机', '用于拍照识图与视频通话')}${swRow('mic', '麦克风', '用于语音输入与通话')}${swRow('loc', '位置', '用于本地化推荐')}</div>`,
    'logout-acct': `<h3>注销或登录账号</h3><div class="sd-sub">切换账号或注销后数据将被清除</div>
      <div class="sd-card"><div class="sd-row"><div class="k" style="color:#ff7b76">注销账号<small>注销后 15 天内可登录恢复</small></div><div class="v"><svg class="ico14 chev"><use href="#i-chev-r"/></svg></div></div>
      <div class="sd-row"><div class="k">登录其他账号</div><div class="v"><svg class="ico14 chev"><use href="#i-chev-r"/></svg></div></div></div>`,
    logout: `<h3>退出登录</h3><div class="sd-sub">退出后可随时重新登录</div>
      <button class="danger-btn" data-act="logout">退出登录</button>`,
    voice: `<h3>声音与音乐</h3><div class="sd-sub">选择豆包的回复音色</div>
      <div class="sd-card"><div class="voice-list">${['默认音色', '茉莉 · 温柔女声', '白桦 · 沉稳男声', '苏糖 · 活泼少女'].map((v, i) => `
        <div class="voice-item ${s.voice === v.split(' ')[0] || (i === 0 && !s.voice) ? 'on' : ''}" data-voice="${v.split(' ')[0]}">
          <span class="vi-play">▶</span><span class="vi-name">${v}</span><span class="vi-check">✓</span></div>`).join('')}</div></div>
      <div class="sd-card">${swRow('voiceAuto', '通话自动播放语音', '通话结束后自动朗读回复')}</div>`,
    theme: `<h3>主题外观</h3><div class="sd-sub">选择界面的显示风格</div>
      <div class="sd-card"><div class="sd-row"><div class="k">外观</div>
        <div class="seg-sm" id="theme-seg">
          <button data-t="dark" class="${s.theme === 'dark' ? 'on' : ''}">深色</button>
          <button data-t="light" class="${s.theme === 'light' ? 'on' : ''}">浅色</button>
          <button data-t="auto" class="${s.theme === 'auto' ? 'on' : ''}">跟随系统</button>
        </div></div>
      <div class="sd-row"><div class="k">聊天气泡</div><div class="v">经典蓝 <svg class="ico14 chev"><use href="#i-chev-r"/></svg></div></div></div>`,
    general: `<h3>通用设置</h3><div class="sd-sub">日常使用偏好</div>
      <div class="sd-card">${swRow('enterSend', 'Enter 发送消息', '关闭后用 Ctrl + Enter 发送')}${swRow('autoSave', '自动保存对话', '对话记录保存在本机')}${swRow('startup', '启动时恢复上次会话')}<div class="sd-row"><div class="k">本地爬虫服务<small>抓取网页版数据并发起真实对话</small></div><div class="v"><span id="set-svc-state">${svc.mode ? (svc.ready ? '已连接' : '已启动·未配置') : '未启动'}</span><button class="link-btn" data-act="sync-open">去连接</button></div></div></div>
      <div class="sd-card"><div class="sd-row"><div class="k">语言</div><div class="v">简体中文 <svg class="ico14 chev"><use href="#i-chev-r"/></svg></div></div>
      <div class="sd-row"><div class="k">快捷键</div><div class="v">Ctrl+Shift+B 浏览器 · Ctrl+N 新对话</div></div></div>`,
    minor: `<h3>未成年人模式</h3><div class="sd-sub">开启后将限制部分功能与内容</div>
      <div class="sd-card">${swRow('minor', '青少年模式', '22:00 - 06:00 禁用语音通话')}</div>`,
    cache: `<h3>清理缓存</h3><div class="sd-sub">按实际本地数据占用计算（localStorage）</div>
      <div class="sd-card"><div class="sd-row"><div class="k">本地数据（对话/设置/同步账户）<small>保存在本机浏览器存储中</small></div><div class="v" id="cache-size">${fmtMB(storageSizeMB())}</div></div>
      <div class="sd-row"><div class="k">浏览器历史</div><div class="v">${state.history.length} 条</div></div></div>
      <button class="btn-primary" data-act="clean">立即清理</button>`,
    feedback: `<h3>问题反馈</h3><div class="sd-sub">遇到问题？告诉我们</div>
      <div class="sd-card"><div class="sd-row"><div class="k">在线客服</div><div class="v">7×24 小时 <svg class="ico14 chev"><use href="#i-chev-r"/></svg></div></div>
      <div class="sd-row"><div class="k">用户社群</div><div class="v">加入 <svg class="ico14 chev"><use href="#i-chev-r"/></svg></div></div></div>`,
    privacy: `<h3>隐私政策</h3><div class="sd-sub">最后更新：2026-12-01</div>
      <div class="sd-card" style="padding:18px;font-size:13.5px;line-height:1.9;color:var(--tx-2)">
      本客户端为网页套壳演示项目。对话记录、浏览历史与设置均保存在本机浏览器存储中，不会上传到任何服务器。<br><br>
      内嵌网页版与浏览器模式下的网站访问，均直接由你的设备发起，账号 Cookie 由网页版自行管理。</div>`,
    terms: `<h3>用户协议</h3><div class="sd-sub">最后更新：2026-12-01</div>
      <div class="sd-card" style="padding:18px;font-size:13.5px;line-height:1.9;color:var(--tx-2)">
      本软件仅供个人学习与研究使用，界面还原仅用于 UI 学习演示，与官方豆包无关联。<br><br>
      使用内嵌浏览器访问第三方网站时，请遵守当地法律法规与网站服务条款。</div>`,
    about: `<h3>关于豆包</h3><div class="sd-sub">豆包 mini 客户端</div>
      <div class="sd-card">
        <div class="sd-row"><div class="k">版本号</div><div class="v">1.0.0 (mini)</div></div>
        <div class="sd-row"><div class="k">内核</div><div class="v">${navigator.userAgent.includes('Chrome') ? 'Chromium' : 'WebKit'} ${navigator.userAgent.match(/(Chrome|Firefox|Safari)\/[\d.]+/)?.[1] || ''}</div></div>
        <div class="sd-row"><div class="k">运行模式</div><div class="v">${isNative() ? '独立应用 (Neutralino)' : '浏览器预览'}</div></div>
        <div class="sd-row"><div class="k">账户同步</div><div class="v">${p.demo ? '未同步（演示账户）' : '已同步「' + escHtml(p.name) + '」'}</div></div>
      </div>
      <button class="btn-primary" data-act="update">检查更新</button>`,
  };
  d.innerHTML = P[curSet] || P.profile;

  // 绑定
  $$('.switch', d).forEach(b => b.onclick = () => {
    const k = b.dataset.sw;
    state.settings.sw[k] = !state.settings.sw[k];
    b.classList.toggle('on', state.settings.sw[k]);
    saveSettings();
  });
  $$('#theme-seg button', d).forEach(b => b.onclick = () => {
    state.settings.theme = b.dataset.t; saveSettings(); applyTheme();
    renderSetDetail(); renderSettings();
  });
  $$('.voice-item', d).forEach(v => v.onclick = () => {
    state.settings.voice = v.dataset.voice; saveSettings(); renderSetDetail(); toast('音色已切换：' + v.dataset.voice);
  });
  $$('[data-act]', d).forEach(b => b.onclick = () => {
    const a = b.dataset.act;
    if (a === 'clean') { const freed = cleanCacheData(); renderSetDetail(); renderSettings(); toast(freed > 0.005 ? '已清理 ' + fmtMB(freed) + ' 缓存' : '没有可清理的缓存'); }
    if (a === 'sync-open') openSync();
    if (a === 'sync-web') { if (isNative()) openExternal('https://www.doubao.com/chat'); else window.open('https://www.doubao.com/chat', '_blank'); }
    if (a === 'upgrade') toast('演示环境暂不支持支付');
    if (a === 'logout') toast('已退出登录（演示）');
    if (a === 'update') toast('已是最新版本 1.0.0');
  });
}

function applyTheme() {
  const t = state.settings.theme;
  const dark = t === 'auto' ? !window.matchMedia('(prefers-color-scheme: light)').matches : t === 'dark';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}

/* ---------------- 登录账户同步（网页版登录态 → 本地账户数据） ---------------- */
/* 同步脚本：在 doubao.com 页面域名内运行，提取账户与对话后回传/复制。切勿在脚本里写反引号或 ${} */
const SYNC_SNIPPET = `(async()=>{
  var out={source:'doubao-web-v2',syncedAt:new Date().toISOString(),page:location.href,profile:{},conversations:[],currentConversation:null,deviceParams:{},pageCookieNames:[]};
  function pick(o,ks){
    if(!o||typeof o!=='object')return '';
    if(Array.isArray(o)){for(var i=0;i<o.length;i++){var r=pick(o[i],ks);if(r)return r;}return '';}
    for(var j=0;j<ks.length;j++){if(typeof o[ks[j]]==='string'&&o[ks[j]])return o[ks[j]];}
    var vs=Object.values(o);
    for(var k=0;k<vs.length;k++){var r2=pick(vs[k],ks);if(r2)return r2;}
    return '';
  }
  var entries=[];
  try{entries=performance.getEntriesByType('resource').map(function(e){return e.name;});}catch(e){}
  var paramKeys=['device_id','web_id','tea_uuid','fp','pc_version','version_code'];
  entries.forEach(function(u){
    if(u.indexOf('doubao.com')<0)return;
    var q=u.split('?')[1]||'';
    q.split('&').forEach(function(kv){var pp=kv.split('=');if(pp[0]&&paramKeys.indexOf(pp[0])>=0&&pp[1]&&!out.deviceParams[pp[0]]){try{out.deviceParams[pp[0]]=decodeURIComponent(pp[1]);}catch(e){out.deviceParams[pp[0]]=pp[1];}}});
  });
  try{out.pageCookieNames=document.cookie.split(';').map(function(c){return c.split('=')[0].trim();}).filter(Boolean);}catch(e){}
  var apis=['/api/user/info?aid=497858','/samantha/user/info?aid=497858','/api/user/profile?aid=497858','/api/user/get_info?aid=497858'];
  for(var a=0;a<apis.length;a++){
    try{
      var resp=await fetch(apis[a],{credentials:'include',headers:{accept:'application/json'}});
      if(!resp.ok)continue;
      var jj=await resp.json();
      var nm=pick(jj,['nickname','nick_name','user_name','display_name','name']);
      var av=pick(jj,['avatar_url','avatarUrl','avatar','head_img','headImg']);
      var ph=pick(jj,['phone','mobile','phone_number','mobile_phone']);
      var uid=pick(jj,['user_id','uid','doubao_id']);
      if(nm)out.profile.name=nm;
      if(av)out.profile.avatarUrl=av;
      if(ph)out.profile.phone=ph;
      if(uid)out.profile.userId=String(uid);
      if(nm||av)break;
    }catch(e){}
  }
  if(!out.profile.name){
    var nel=document.querySelector('[class*="nickname"],[class*="user-name"],[class*="userName"]');
    if(nel)out.profile.name=(nel.textContent||'').trim();
  }
  if(!out.profile.avatarUrl){
    var imgs=Array.prototype.slice.call(document.querySelectorAll('img'));
    var im=null;
    for(var m=0;m<imgs.length;m++){var cls=(imgs[m].className||'')+' '+(imgs[m].alt||'');if(/avatar|头像/i.test(cls)){im=imgs[m];break;}}
    if(!im)im=document.querySelector('header img,[class*="avatar"] img,[class*="user"] img');
    if(im&&im.src)out.profile.avatarUrl=im.src;
  }
  var txt0=(document.body&&document.body.innerText||'').slice(0,8000);
  if(/专业版/.test(txt0))out.profile.plan='专业版';else if(/免费版/.test(txt0))out.profile.plan='免费版';
  function imQuery(){
    var pp=out.deviceParams;
    return 'version_code='+(pp.version_code||'20800')+'&language=zh&device_platform=web&aid=497858&real_aid=497858&pkg_type=release_version&device_id='+(pp.device_id||'')+'&pc_version='+(pp.pc_version||'3.22.5')+'&web_id='+(pp.web_id||'')+'&tea_uuid='+(pp.tea_uuid||pp.device_id||'')+'&region=CN&sys_region=CN&samantha_web=1&web_platform=browser&use-olympus-account=1&web_tab_id='+Math.random().toString(36).slice(2)+Math.random().toString(36).slice(2);
  }
  function imPost(path,body){
    return fetch(path+'?'+imQuery(),{method:'POST',credentials:'include',headers:{'Content-Type':'application/json','agw-js-conv':'str'},body:JSON.stringify(body)}).then(function(r){return r.json();});
  }
  try{
    var rc=await imPost('/im/chain/recent_conv',{cmd:3200,uplink_body:{pull_recent_conv_chain_uplink_body:{limit:40,message_count_per_conv:0,api_version:1,conv_version:0,direction:3,option:{not_need_message:true,need_complete_conversation:true,need_coco_conversation:true,need_coco_bot:true}}},sequence_id:''+Date.now()+Math.random(),channel:2,version:'1'});
    var cells=(((rc.downlink_body||{}).pull_recent_conv_chain_downlink_body||{}).cells||[]);
    var seen2={};
    cells.forEach(function(cell){var c=(cell&&cell.conversation)||{};if(c.conversation_id&&!seen2[c.conversation_id]){seen2[c.conversation_id]=1;out.conversations.push({id:String(c.conversation_id),title:c.name||'未命名对话',url:'https://www.doubao.com/chat/'+c.conversation_id});}});
  }catch(e){}
  var mm2=location.pathname.match(/\\/chat\\/(\\d+)/);
  if(mm2){
    try{
      var sc=await imPost('/im/chain/single',{cmd:3100,uplink_body:{pull_singe_chain_uplink_body:{conversation_id:mm2[1],anchor_index:9007199254740991,conversation_type:3,direction:1,limit:50,ext:{},filter:{index_list:[]}}},sequence_id:''+Date.now(),channel:2,version:'1'});
      var msgs=(((sc.downlink_body||{}).pull_singe_chain_downlink_body||{}).messages||[]);
      var parsed=[];
      msgs.forEach(function(one){
        var role=Number(one.user_type)===1?'user':'assistant';var text='';var images=[];
        var blocks=one.content_block||[];
        if(Number(one.content_type)===9999&&blocks.length){
          var ts=[];
          blocks.forEach(function(b){
            var bc=b.content||{};
            if(b.block_type===10000&&bc.text_block&&bc.text_block.text)ts.push(bc.text_block.text);
            if(b.block_type===10052&&bc.attachment_block){(bc.attachment_block.attachments||[]).forEach(function(at){if(at.type===1&&at.image&&at.image.image_ori&&at.image.image_ori.url)images.push(at.image.image_ori.url);});}
            if(b.block_type===2074){var cb=bc.creation_block||bc;(cb.creations||[]).forEach(function(cr){if(cr.image_raw&&cr.image_raw.url)images.push(cr.image_raw.url);});}
          });
          text=ts.join('\\n');
        }else{
          try{var cj=typeof one.content==='string'?JSON.parse(one.content):one.content;text=(cj&&cj.text)||'';}catch(e){text=typeof one.content==='string'?one.content:'';}
        }
        if(text||images.length)parsed.push({role:role,text:text,images:images,ts:Number(one.create_time||0)});
      });
      parsed.sort(function(x,y){return x.ts-y.ts;});
      out.currentConversation={id:mm2[1],messages:parsed};
    }catch(e){}
  }
  if(!out.conversations.length){
    var seen={};
    document.querySelectorAll('a[href*="/chat/"]').forEach(function(a){
      var h=a.getAttribute('href')||'';
      var t=(a.innerText||a.title||'').trim().replace(/\\s+/g,' ');
      if(h&&t&&!seen[h]){seen[h]=1;out.conversations.push({title:t.slice(0,60),url:h.indexOf('http')===0?h:('https://www.doubao.com'+(h.charAt(0)==='/'?h:'/'+h))});}
    });
    out.conversations=out.conversations.slice(0,60);
  }
  var payload=JSON.stringify(out,null,2);
  try{await navigator.clipboard.writeText(payload);}catch(e){}
  try{if(window.opener&&window.opener!==window)window.opener.postMessage({type:'doubao-mini-sync',data:out},'*');}catch(e){}
  alert('豆包 mini 同步：账户「'+(out.profile.name||'未识别，请确认已登录')+'」，对话 '+out.conversations.length+' 条'+(out.currentConversation?('，当前对话 '+out.currentConversation.messages.length+' 条消息'):'')+'。\\n数据已复制到剪贴板，如未自动回传，请回到豆包 mini 粘贴应用。');
})()`;

function deepPick(obj, keys, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 6) return '';
  if (Array.isArray(obj)) { for (const v of obj) { const r = deepPick(v, keys, depth + 1); if (r) return r; } return ''; }
  for (const k of keys) { const v = obj[k]; if ((typeof v === 'string' && v) || (typeof v === 'number' && v)) return String(v); }
  for (const v of Object.values(obj)) { const r = deepPick(v, keys, depth + 1); if (r) return r; }
  return '';
}
function unwrapSync(raw) {
  if (!raw || typeof raw !== 'object') return {};
  if (raw.profile && typeof raw.profile === 'object' && !Array.isArray(raw.profile)) return raw;
  if (raw.data && typeof raw.data === 'object') return unwrapSync(raw.data);
  if (raw.user && typeof raw.user === 'object') return { profile: raw.user, conversations: raw.conversations || raw.chats };
  return raw;
}
function normalizeConversations(list) {
  if (!Array.isArray(list)) return [];
  const out = [], seen = new Set();
  for (const it of list) {
    if (!it || typeof it !== 'object') continue;
    const title = deepPick(it, ['title', 'name', 'chat_name', 'session_title', 'conversation_title']);
    let url = deepPick(it, ['url', 'link', 'href']);
    const id = deepPick(it, ['id', 'chat_id', 'session_id', 'conversation_id']);
    if (url && !url.startsWith('http')) url = 'https://www.doubao.com' + (url.startsWith('/') ? url : '/' + url);
    if (!url && id && /^[\w-]+$/.test(id)) url = 'https://www.doubao.com/chat/' + id;
    if (!title || !url || seen.has(url)) continue;
    seen.add(url);
    out.push({ id: id || url, title: title.slice(0, 60), url });
  }
  return out.slice(0, 60);
}
function setSyncStatus(txt, isErr) {
  const el = $('#sync-status');
  if (!el) return;
  el.textContent = txt || '';
  el.classList.toggle('err', !!isErr);
}
function applySyncData(raw, sourceLabel) {
  const data = unwrapSync(raw);
  const profIn = (data.profile && typeof data.profile === 'object') ? data.profile : {};
  const merged = { ...profIn, ...data };
  const name = deepPick(profIn, ['nickname', 'nick_name', 'user_name', 'username', 'display_name', 'name'])
    || deepPick(data, ['nickname', 'nick_name', 'user_name', 'display_name']);
  const avatarUrl = deepPick(merged, ['avatar_url', 'avatarUrl', 'avatar', 'head_img', 'headImg', 'profile_image_url']);
  const phone = deepPick(merged, ['phone', 'mobile', 'phone_number', 'mobile_phone']);
  const userId = deepPick(profIn, ['user_id', 'uid', 'doubao_id', 'doubaoId']) || deepPick(data, ['user_id', 'uid']);
  const bio = deepPick(merged, ['bio', 'description', 'signature', 'intro']);
  let plan = deepPick(merged, ['plan_name', 'plan', 'subscription_type', 'sub_name', 'vip_type', 'member_type']);
  if (!plan) { const blob = JSON.stringify(data).slice(0, 8000); if (/专业版|pro版/i.test(blob)) plan = '专业版'; else if (/免费版/.test(blob)) plan = '免费版'; }
  if (/专业|pro/i.test(plan) && !/免费/.test(plan)) plan = '专业版'; else if (/免费/.test(plan)) plan = '免费版'; else if (plan) plan = plan.slice(0, 20);
  const prof = { ...(state.profile || { ...DEMO_PROFILE }), demo: false, source: sourceLabel || data.source || '同步脚本', syncedAt: data.syncedAt || new Date().toISOString() };
  if (name) prof.name = name;
  if (validAvatarUrl(avatarUrl)) prof.avatarUrl = avatarUrl;
  if (phone) prof.phone = formatPhone(phone);
  if (userId) prof.doubaoId = String(userId);
  if (bio) prof.bio = bio;
  if (plan) prof.plan = plan;
  const devs = Array.isArray(data.devices) ? data.devices.map(dv => ({ name: String(dv.name || dv.device || '已登录设备'), time: String(dv.time || dv.lastActive || '已登录') })).filter(dv => dv.name) : null;
  if (devs && devs.length) prof.devices = devs;
  state.profile = prof; store.set('profile', prof);
  const convs = normalizeConversations(data.conversations || data.chats || data.chatList || data.sessions || data.session_list);
  if (convs.length) { state.syncedChats = convs; store.set('syncedChats', convs); state.activeSyncedId = null; }
  // 页面桥接捕获的设备参数: 爬虫服务在运行时自动写入服务配置 (与账号同源设备面)
  const dp = data.deviceParams || {};
  if (svc.mode && (dp.device_id || dp.web_id)) {
    svcFetch('/v1/config', { method: 'POST', body: JSON.stringify({ deviceId: dp.device_id, webId: dp.web_id, teaUuid: dp.tea_uuid }) }).catch(() => {});
  }
  // 页面桥接抓到的当前对话历史: 落到本地卡片 (serviceId 关联, 服务模式发送可续接)
  const curConv = data.currentConversation;
  if (curConv && curConv.id && Array.isArray(curConv.messages) && curConv.messages.length) {
    let chat = state.chats.find(x => x.serviceId === curConv.id);
    const msgs = curConv.messages.map(m => ({ role: m.role === 'user' ? 'me' : 'bot', text: m.text || '', atts: (m.images || []).map(u => ({ type: 'img', src: u })) }));
    if (!chat) { chat = { id: 'svc_' + curConv.id, serviceId: curConv.id, title: '网页版对话', ts: Date.now(), msgs }; state.chats.unshift(chat); }
    else chat.msgs = msgs;
    saveChats();
    if (state.activeId === chat.id) renderMsgs();
  }
  renderAccount();
  renderChatList($('#sb-search-input')?.value || '');
  if (state.view === 'settings') renderSettings(curSet);
  const msg = '已同步「' + (prof.name || '登录账户') + '」' + (convs.length ? ('，对话 ' + convs.length + ' 条') : '');
  toast(msg); setSyncStatus(msg);
  return prof;
}
function clearSyncData() {
  state.profile = null; store.set('profile', null);
  state.syncedChats = []; store.set('syncedChats', []);
  state.activeSyncedId = null;
  renderAccount(); renderChatList($('#sb-search-input')?.value || '');
  if (state.view === 'settings') renderSettings(curSet);
  setSyncStatus('已清除同步账户，恢复显示演示账户。');
  toast('已清除同步账户');
}
function openSync() {
  $('#ov-sync').classList.remove('hidden');
  probeService();
  const p = curProfile();
  setSyncStatus(p.demo
    ? '尚未同步，当前显示演示账户 HongBin2。登录网页版后运行脚本即可自动替换为你的账户。'
    : '当前账户：' + (p.name || '') + '（' + (p.plan || '') + '），同步于 ' + (p.syncedAt ? new Date(p.syncedAt).toLocaleString('zh-CN') : ''));
}
function closeSync() { stopQrPoll(); $('#ov-sync').classList.add('hidden'); }
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch {}
  const ta = document.createElement('textarea');
  ta.value = t; document.body.appendChild(ta); ta.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch {}
  ta.remove(); return ok;
}
async function autoProbeSync() {
  setSyncStatus('正在尝试从 doubao.com 直接获取登录信息…');
  const urls = ['https://www.doubao.com/api/user/info?aid=497858', 'https://www.doubao.com/samantha/user/info?aid=497858', 'https://www.doubao.com/api/user/profile?aid=497858'];
  for (const u of urls) {
    try {
      const r = await fetch(u, { credentials: 'include', headers: { accept: 'application/json' } });
      if (!r.ok) continue;
      const j = await r.json();
      if (deepPick(j, ['nickname', 'nick_name', 'user_name', 'display_name', 'name'])) { applySyncData(j, '一键自动获取'); return; }
    } catch {}
  }
  setSyncStatus('自动获取未成功（同源/CORS 限制多半如此），请用第 2 步的同步脚本在豆包页面内获取。', true);
  toast('自动获取失败，请运行同步脚本');
}
function applyPastedSync() {
  const ta = $('#sync-paste');
  const txt = (ta.value || '').trim();
  if (!txt) { setSyncStatus('请先粘贴同步脚本复制出的数据。', true); return; }
  let data;
  try {
    const sIdx = txt.indexOf('{'), eIdx = txt.lastIndexOf('}');
    data = JSON.parse(sIdx >= 0 && eIdx > sIdx ? txt.slice(sIdx, eIdx + 1) : txt);
  } catch (err) { setSyncStatus('数据解析失败，请确认粘贴了完整的同步数据：' + err.message, true); return; }
  applySyncData(data, '粘贴同步数据');
}
/* 书签脚本自动回传 (仅接受 doubao.com 域名消息) */
window.addEventListener('message', e => {
  if (!e.data || e.data.type !== 'doubao-mini-sync' || !e.data.data) return;
  if (e.origin && e.origin !== 'https://www.doubao.com') return;
  applySyncData(e.data.data, '书签脚本自动回传');
  closeSync();
});

/* ---------------- 本地爬虫服务对接 (UI <-> service <-> 网页版) ---------------- */
/* 服务在本机抓取网页版接口; UI 打开自服务同源 (127.0.0.1:8787) 时走相对路径, 否则直连本机端口。 */
const SVC = (location.protocol.startsWith('http') && (location.hostname === '127.0.0.1' || location.hostname === 'localhost') && location.port === '8787') ? '' : 'http://127.0.0.1:8787';
const svc = { mode: false, ready: false, checked: false, config: null };

function svcUrl(path) { return SVC + path; }
async function svcFetch(path, opts = {}) {
  const r = await fetch(svcUrl(path), { headers: { 'Content-Type': 'application/json' }, ...opts });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && j.error.message) || ('HTTP ' + r.status));
  return j;
}
function serviceEventFromLine(line) {
  if (!line || !line.startsWith('data:')) return null;
  const raw = line.slice(5).trim();
  if (!raw || raw === '[DONE]') return null;
  try { return JSON.parse(raw); } catch { return null; }
}
function updateSvcUI(note) {
  const badge = $('#svc-badge'), st = $('#svc-status'), setRow = $('#set-svc-state');
  const txt = !svc.mode ? '未连接服务' : (svc.ready ? '已连接（Cookie 完整）' : '服务已启动，未配置完整 Cookie');
  if (badge) { badge.textContent = txt; badge.classList.toggle('ok', svc.mode && svc.ready); }
  if (setRow) setRow.textContent = txt;
  if (st) {
    st.textContent = note || (svc.mode
      ? (svc.ready ? '服务已连接：对话与发送将直连网页版账号数据。' : '服务已检测到，但 Cookie 未配置完整（发送对话需要 8 项齐全）。')
      : '未检测到本地服务：先运行 npm run service 启动，再点重新检测。');
    st.classList.toggle('err', !svc.mode);
  }
}
async function probeService() {
  try {
    const ctrl = new AbortController();
    const tm = setTimeout(() => ctrl.abort(), 1800);
    const r = await fetch(svcUrl('/health'), { signal: ctrl.signal });
    clearTimeout(tm);
    if (!r.ok) throw new Error('bad health');
    const j = await r.json();
    svc.mode = true; svc.checked = true; svc.config = j.config || null;
    svc.ready = !!(j.config && j.config.configured && j.config.complete);
    updateSvcUI();
    if (svc.ready) loadServiceData();
    return true;
  } catch {
    svc.mode = false; svc.checked = true; svc.ready = false;
    updateSvcUI();
    return false;
  }
}
async function loadServiceData() {
  try {
    const [profR, convR, quotaR] = await Promise.allSettled([
      svcFetch('/v1/profile'),
      svcFetch('/v1/conversations?limit=40'),
      svcFetch('/v1/quota'),
    ]);
    if (profR.status === 'fulfilled' && profR.value && profR.value.profile && profR.value.profile.name)
      applySyncData({ profile: profR.value.profile }, '爬虫服务');
    if (convR.status === 'fulfilled' && convR.value && Array.isArray(convR.value.conversations) && convR.value.conversations.length) {
      applySyncData({ conversations: convR.value.conversations }, '爬虫服务');
      toast('已从网页版同步 ' + convR.value.conversations.length + ' 个对话');
    }
    if (quotaR.status === 'fulfilled' && quotaR.value && quotaR.value.quota && quotaR.value.quota.pools && quotaR.value.quota.pools.length) {
      state.quota = quotaR.value.quota;
      if (state.view === 'settings') renderSettings(curSet);
    }
  } catch {}
}
async function openServiceChat(c) {
  let chat = state.chats.find(x => x.serviceId === c.id);
  if (!chat) {
    chat = { id: 'svc_' + c.id, serviceId: c.id, title: c.title, ts: Date.now(), msgs: [] };
    state.chats.unshift(chat);
  }
  state.activeId = chat.id; state.activeSyncedId = c.id;
  saveChats(); renderChatList($('#sb-search-input').value);
  switchView('chat');
  $('#topbar-title').textContent = chat.title;
  renderMsgs();
  const box = $('#msgs');
  const loading = document.createElement('div');
  loading.className = 'msg bot';
  loading.innerHTML = '<div class="m-av"><svg class="ico16" style="color:#fff"><use href="#i-logo"/></svg></div><div class="m-body"><div class="m-name">豆包</div><div class="m-bubble"><span class="typing"><i></i><i></i><i></i></span></div></div>';
  box.appendChild(loading); scrollMsgs();
  try {
    const data = await svcFetch('/v1/conversations/' + encodeURIComponent(c.id));
    loading.remove();
    const msgs = (data.messages || []).map(m => ({
      role: m.role === 'user' ? 'me' : 'bot',
      text: m.text || '',
      atts: (m.images || []).map(u => ({ type: 'img', src: u })),
    }));
    if (msgs.length) { chat.msgs = msgs; saveChats(); renderMsgs(); }
    if (data.conversation && data.conversation.title) {
      chat.title = data.conversation.title; c.title = data.conversation.title;
      saveChats(); $('#topbar-title').textContent = chat.title;
      renderChatList($('#sb-search-input').value);
    }
    if (!msgs.length) toast('该对话暂无可加载的历史消息');
  } catch (e) {
    loading.remove();
    toast('加载网页版对话失败：' + e.message);
  }
}
function deleteSyncedChat(c) {
  if (svc.ready) {
    svcFetch('/v1/conversations/' + encodeURIComponent(c.id), { method: 'DELETE' })
      .then(() => toast('已在网页版删除该对话'))
      .catch(e => toast('网页版删除失败，仅本地移除：' + e.message));
  }
  state.syncedChats = state.syncedChats.filter(x => x.id !== c.id);
  store.set('syncedChats', state.syncedChats);
  if (state.activeSyncedId === c.id) state.activeSyncedId = null;
  renderChatList($('#sb-search-input').value);
  if (!svc.ready) toast('已移除（仅本地）');
}
async function sendViaService(c, text, typingEl) {
  typingEl.remove();
  const rm = { role: 'bot', text: '' };
  c.msgs.push(rm);
  const box = $('#msgs');
  const el = msgEl(rm);
  const target = el.querySelector('.m-text');
  box.appendChild(el); scrollMsgs();
  let full = '', convId = c.serviceId ? String(c.serviceId) : '';
  try {
    const resp = await fetch(svcUrl('/v1/chat'), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, conversationId: convId || undefined, mode: state.mode === 'work' ? 'doubao-auto' : 'doubao-fast' }),
    });
    const reader = resp.body && resp.body.getReader();
    if (!resp.ok || !reader) {
      const j = await resp.json().catch(() => ({}));
      throw new Error((j.error && j.error.message) || ('HTTP ' + resp.status));
    }
    const dec = new TextDecoder();
    let buf = '';
    const handleFrame = frame => {
      for (const line of frame.split('\n')) {
        const ev = serviceEventFromLine(line);
        if (!ev) continue;
        if (ev.type === 'delta') { full += ev.text || ''; target.textContent = full; scrollMsgs(); }
        else if (ev.type === 'meta' && ev.conversationId) { convId = String(ev.conversationId); c.serviceId = convId; }
        else if (ev.type === 'done') { if (ev.conversationId) { convId = String(ev.conversationId); c.serviceId = convId; } if (ev.text) full = ev.text; }
        else if (ev.type === 'error') throw new Error(ev.message || '上游错误');
      }
    };
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let idx;
      while ((idx = buf.indexOf('\n\n')) >= 0) { handleFrame(buf.slice(0, idx)); buf = buf.slice(idx + 2); }
    }
    if (buf.trim()) handleFrame(buf);
    if (!full) full = '（网页版未返回内容，可打开网页版对话查看。）';
    rm.text = full;
    target.innerHTML = md(full);
    if (convId) {
      c.serviceId = convId;
      if (!state.syncedChats.some(x => String(x.id) === String(convId))) {
        state.syncedChats.unshift({ id: convId, title: c.title, url: 'https://www.doubao.com/chat/' + convId });
        store.set('syncedChats', state.syncedChats);
      }
    }
    saveChats(); renderChatList($('#sb-search-input').value); scrollMsgs();
  } catch (e) {
    const note = '（对接网页版失败：' + e.message + '。可检查服务连接，或点侧栏「浏览器」在网页版继续。）';
    rm.text = full ? (full + '\n\n' + note) : note;
    target.innerHTML = md(rm.text);
    saveChats();
    toast('网页版对接失败：' + e.message);
  } finally { replying = false; }
}
async function svcSaveConfig() {
  const ta = $('#svc-cookie');
  const cookie = (ta.value || '').trim();
  if (!cookie) { updateSvcUI('请先粘贴 doubao.com 登录 Cookie。'); return; }
  try {
    const j = await svcFetch('/v1/config', { method: 'POST', body: JSON.stringify({ cookie }) });
    svc.config = j.config; svc.mode = true; svc.checked = true;
    svc.ready = !!(j.config && j.config.configured && j.config.complete);
    const missing = (j.config && j.config.missingCookies) || [];
    updateSvcUI(svc.ready ? '保存成功，Cookie 完整，正在同步网页版数据…' : '已保存但 Cookie 不完整，缺少：' + missing.join(', ') + '。对话列表可能可用，发送需要补齐。');
    if (j.config && j.config.configured) loadServiceData();
    toast(svc.ready ? '爬虫服务已连接' : 'Cookie 已保存（不完整，见提示）');
  } catch (e) { updateSvcUI('保存失败：' + e.message + '（服务未启动？先运行 npm run service）'); }
}
async function svcDisconnect() {
  try { await svcFetch('/v1/config', { method: 'DELETE' }); } catch {}
  svc.ready = false; svc.config = null;
  const ta = $('#svc-cookie'); if (ta) ta.value = '';
  updateSvcUI('已断开并清除服务中的 Cookie（本地已同步数据保留，可清除同步账户恢复演示）。');
  toast('已清除服务 Cookie');
}

/* ---------------- 扫码登录 UI (服务扫码 -> 自动收 Cookie) ---------------- */
let qrTimer = null;
function setQrStatus(t) { const el = $('#svc-qr-status'); if (el) el.textContent = t; }
function stopQrPoll() { if (qrTimer) { clearInterval(qrTimer); qrTimer = null; } }
async function pollQr() {
  try {
    const j = await svcFetch('/v1/qr/poll');
    const q = j.qr || {};
    if (q.qrcodeDataUri) { const img = $('#svc-qr-img'); img.src = q.qrcodeDataUri; img.classList.remove('hidden'); }
    if (q.refreshed) setQrStatus('二维码已刷新，请重新扫码');
    else if (q.status === 'scanned') setQrStatus('已扫码，请在手机上确认登录…');
    else if (q.status === 'confirmed') {
      setQrStatus('已确认登录，正在获取 Cookie…');
      stopQrPoll();
      const cj = await svcFetch('/v1/qr/collect', { method: 'POST' });
      svc.config = cj.config; svc.mode = true; svc.checked = true;
      svc.ready = !!(cj.config && cj.config.configured && cj.config.complete);
      updateSvcUI('扫码登录成功，Cookie 已保存，正在同步网页版数据…');
      toast('扫码登录成功，已连接网页版账号');
      loadServiceData();
    }
    else if (q.status === 'expired') setQrStatus('二维码过期，自动换新中…');
    else setQrStatus(q.description ? ('等待扫码：' + q.description) : '等待扫码…（请用豆包 App 扫一扫）');
    if (q.errorCode === 2035) setQrStatus('接口返回 2035（CSRF 头异常），请点重新获取二维码');
  } catch (e) { setQrStatus('轮询失败：' + e.message); }
}
async function startQrLogin() {
  if (!svc.mode) {
    const ok = await probeService();
    if (!ok) { setQrStatus('本地服务未启动，请先运行 npm run service'); toast('本地爬虫服务未启动'); return; }
  }
  setQrStatus('正在获取二维码…');
  try {
    const j = await svcFetch('/v1/qr/start', { method: 'POST' });
    const img = $('#svc-qr-img');
    if (j.qr && j.qr.qrcodeDataUri) { img.src = j.qr.qrcodeDataUri; img.classList.remove('hidden'); }
    setQrStatus('请用豆包 App 扫码登录（约 60 秒有效，过期自动换新）');
    stopQrPoll();
    qrTimer = setInterval(pollQr, 2000);
    pollQr();
  } catch (e) { setQrStatus('获取二维码失败：' + e.message); }
}

/* ---------------- 通话/相机按钮事件等 ---------------- */
function wire() {
  // 侧栏
  $('#btn-new-chat').onclick = newChat;
  $('#btn-fold').onclick = $('#btn-menu').onclick = () => $('#app').classList.toggle('sb-off');
  $('#sb-search-input').oninput = e => renderChatList(e.target.value);
  $$('.sb-nav-btn').forEach(b => b.onclick = () => switchView(b.dataset.view));
  $('#sb-account').onclick = () => switchView('settings', { setting: 'profile' });
  $('#btn-sync').onclick = openSync;

  // 顶栏
  $('#btn-call').onclick = openCall;
  $$('.wc').forEach(b => b.onclick = () => {
    const act = b.dataset.act;
    if (isNative()) {
      if (act === 'min') Neutralino.window.minimize();
      if (act === 'max') Neutralino.window.toggleMaximize();
      if (act === 'close') Neutralino.window.close();
    } else if (act === 'max') {
      document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {});
    } else toast('该功能在独立应用中可用');
  });

  // 首页
  $$('#seg-mode button').forEach(b => b.onclick = () => {
    state.mode = b.dataset.mode;
    $$('#seg-mode button').forEach(x => x.classList.toggle('on', x === b));
    $('#greet').textContent = GREET[state.mode];
    renderQuick();
  });

  // 输入
  const input = $('#input');
  input.oninput = autoGrow;
  input.onkeydown = e => {
    if (e.key === 'Enter' && !e.shiftKey) {
      const enterSend = state.settings.sw.enterSend !== false;
      if (enterSend && !e.isComposing) { e.preventDefault(); sendMsg(); }
      else if (!enterSend && (e.ctrlKey || e.metaKey)) { e.preventDefault(); sendMsg(); }
    }
  };
  $('#btn-send').onclick = sendMsg;

  // 模式 chips
  $$('#mode-chips .mchip').forEach(c => c.onclick = () => {
    const k = c.dataset.chip;
    if (k === 'chat') { $$('#mode-chips .mchip').forEach(x => x.classList.toggle('on', x === c)); return; }
    if (k === 'gift') { toast('🎁 今日礼盒已领取（演示）'); return; }
    if (k === 'rec') { openCall(); return; }
    if (k === 'ai') { input.value = '请帮我创作：'; autoGrow(); input.focus(); }
  });

  // 附件
  $$('[data-act]', $('#dock')).forEach(b => {
    const a = b.dataset.act;
    if (b.closest('.attach-panel') || b.classList.contains('icon-btn')) {
      b.onclick = e => {
        e.stopPropagation();
        if (a === 'camera') openCamera();
        if (a === 'album') { closePops(); $('#file-album').click(); }
        if (a === 'file') { closePops(); $('#file-doc').click(); }
        if (a === 'call') { closePops(); openCall(); }
      };
    }
  });
  $('#input-card').addEventListener('click', e => {
    if (e.target.closest('.icon-btn') || e.target.closest('.send-btn')) return;
    // 点击卡片空白不关面板（保留）
  });
  // 点击 dock 外部关闭浮层
  document.addEventListener('click', e => {
    if (!e.target.closest('#attach-panel') && !e.target.closest('[data-act="album"]') && !e.target.closest('[data-act="file"]') && !e.target.closest('[data-act="camera"]') && !e.target.closest('[data-act="call"]') && !e.target.closest('#attach-panel'))
      $('#attach-panel').classList.add('hidden');
    if (!e.target.closest('#emoji-pop') && !e.target.closest('#btn-emoji')) $('#emoji-pop').classList.add('hidden');
    if (!e.target.closest('#hist-panel') && !e.target.closest('#br-hist')) $('#hist-panel').classList.add('hidden');
  });

  // 最近照片（演示占位）
  const rec = $('#ap-recent');
  GRADS.forEach(g => {
    const d = document.createElement('div');
    d.className = 'ap-ph'; d.style.background = g;
    d.onclick = () => { addAtt({ type: 'grad', css: g }); closePops(); };
    rec.appendChild(d);
  });

  // 表情
  const emojis = ['😀','😄','😂','🥰','😍','🤔','😅','😭','👍','👏','🙏','💪','🎉','❤️','🔥','✨','🌙','☀️','🍀','🌈','☕','🍔','⚽','🎵','📚','💻','🧠','🚀','🐱','🐶','🌸','⭐'];
  const ep = $('#emoji-pop');
  emojis.forEach(em => {
    const b = document.createElement('button'); b.textContent = em;
    b.onclick = () => { input.value += em; autoGrow(); input.focus(); };
    ep.appendChild(b);
  });
  $('#btn-emoji').onclick = e => { e.stopPropagation(); ep.classList.toggle('hidden'); $('#attach-panel').classList.add('hidden'); };
  $('#btn-mic').onclick = () => toast('按住说话：长按输入框麦克风（演示）');

  // 文件
  $('#file-album').onchange = e => {
    [...e.target.files].slice(0, 6).forEach(f => {
      const r = new FileReader();
      r.onload = () => addAtt({ type: 'img', src: r.result });
      r.readAsDataURL(f);
    });
    e.target.value = '';
  };
  $('#file-doc').onchange = e => {
    const f = e.target.files[0];
    if (f) addAtt({ type: 'file', name: f.name });
    e.target.value = '';
  };

  // 相机
  $('#cam-cancel').onclick = closeCamera;
  $('#cam-shot').onclick = () => {
    const v = $('#cam-video');
    const c = document.createElement('canvas');
    c.width = v.videoWidth || 640; c.height = v.videoHeight || 480;
    c.getContext('2d').drawImage(v, 0, 0);
    addAtt({ type: 'img', src: c.toDataURL('image/jpeg', .85) });
    closeCamera(); toast('照片已添加');
  };

  // 通话
  $('#ca-end').onclick = closeCall;
  $('#ca-mic').onclick = toggleMic;
  $('#call-mute').onclick = toggleMic;
  $('#ca-video').onclick = () => toast('视频画面将显示在通话中（演示）');
  $('#ca-share').onclick = () => toast('共享屏幕在独立应用中可用');
  let scene = 0;
  $('#call-scene').onclick = () => {
    scene = (scene + 1) % 3;
    $('#orb').style.filter = `blur(2px) hue-rotate(${scene * 120}deg)`;
    toast(['情景：默认光球', '情景：极光', '情景：落日'][scene]);
  };

  // 发现
  $('#bot-search').oninput = renderDiscover;

  // 浏览器
  $('#br-go').onclick = () => brNavigate($('#br-input').value);
  $('#br-input').onkeydown = e => { if (e.key === 'Enter') brNavigate($('#br-input').value); };
  $('#br-back').onclick = brBack;
  $('#br-fwd').onclick = brFwd;
  $('#br-reload').onclick = brReload;
  $('#br-ext').onclick = () => openExternal();
  $('#br-ghost').onclick = () => {
    state.ghost = !state.ghost; store.set('ghost', state.ghost);
    $('#br-ghost').classList.toggle('on', state.ghost);
    $('#br-status').textContent = state.ghost ? '无痕模式 · 不保存记录' : '就绪';
    toast(state.ghost ? '无痕模式已开启' : '无痕模式已关闭');
  };
  $('#br-hist').onclick = e => { e.stopPropagation(); renderHistory(); $('#hist-panel').classList.toggle('hidden'); };
  $('#hist-clear').onclick = () => { state.history = []; store.set('history', []); renderHistory(); toast('历史已清空'); };
  $('#bb-retry').onclick = () => { $('#br-blank').classList.add('hidden'); brReload(); };
  $('#bb-open').onclick = () => { $('#br-blank').classList.add('hidden'); openExternal(); };
  $('.sb-right').onclick = () => $('#br-blank').classList.remove('hidden');
  $('.sb-right').style.cursor = 'pointer';
  $('.sb-right').title = '页面空白？点这里';

  // 设置
  $('#set-close').onclick = () => switchView('home');

  // 账户同步弹窗
  $('#sync-close').onclick = closeSync;
  $('#sync-open').onclick = () => {
    setSyncStatus('已打开网页版（新标签页）。登录后在该页面运行脚本，数据会自动回传到本页。');
    if (isNative()) openExternal('https://www.doubao.com/chat');
    else window.open('https://www.doubao.com/chat', '_blank');
  };
  $('#sync-open-inapp').onclick = () => { closeSync(); switchView('browser'); setTimeout(() => brNavigate('https://www.doubao.com/chat'), 60); };
  $('#sync-bookmarklet').href = 'javascript:' + encodeURIComponent(SYNC_SNIPPET);
  $('#sync-bookmarklet').onclick = e => { e.preventDefault(); toast('把这个按钮拖到浏览器书签栏，在豆包页面点它运行'); };
  $('#sync-copy').onclick = async () => {
    const ok = await copyText(SYNC_SNIPPET);
    toast(ok ? '同步脚本已复制，去豆包页面控制台粘贴运行' : '复制失败，请改用书签按钮方式');
    setSyncStatus(ok ? '脚本已复制：去 doubao.com 页面按 F12，粘贴到控制台运行。' : '复制失败，可改用书签按钮拖拽方式。', !ok);
  };
  $('#sync-auto').onclick = autoProbeSync;
  $('#sync-apply').onclick = applyPastedSync;
  $('#sync-clear').onclick = clearSyncData;
  $('#svc-save').onclick = svcSaveConfig;
  $('#svc-refresh').onclick = () => { probeService(); toast('正在重新检测本地服务…'); };
  $('#svc-disconnect').onclick = svcDisconnect;
  $('#svc-qr-btn').onclick = startQrLogin;

  // 快捷键
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey) {
      if (e.shiftKey && e.key.toLowerCase() === 'b') { e.preventDefault(); switchView('browser'); }
      if (e.key.toLowerCase() === 'n' && !e.shiftKey) { e.preventDefault(); newChat(); }
    }
    if (e.key === 'Escape') { closePops(); closeSync(); if ($('#ov-call').classList.contains('hidden') === false) closeCall(); if (!$('#ov-camera').classList.contains('hidden')) closeCamera(); }
  });
}

/* ---------------- Neutralino ---------------- */
function initNative() {
  if (!window.Neutralino) return;
  try {
    Neutralino.init();
    Neutralino.events.on('windowClose', () => Neutralino.window.close());
  } catch (e) { console.warn('Neutralino init:', e); }
}

/* ---------------- 启动 ---------------- */
function boot() {
  applyTheme();
  renderAccount();
  renderChatList();
  renderQuick();
  renderDiscover();
  renderBookmarks();
  renderSettings();
  renderAtts();
  wire();
  probeService();
  autoGrow();
  $('#br-ghost').classList.toggle('on', state.ghost);
  initNative();
  switchView('home');
}
document.addEventListener('DOMContentLoaded', boot);
