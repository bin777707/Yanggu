/* ================================================================
   豆包 — app.js  (vanilla JS, 无构建依赖)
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
    theme: 'light', voice: '默认', fontScale: 1, defaultMode: '对话', msgBehavior: '引导',
    customInstr: '', compliance: false, wmDoc: '有水印', wmImg: '有水印',
    defModelChat: '记忆上次', defModelWork: '记忆上次', avatarPick: 'female', inputMode: 'fast',
    voiceName: '温柔妹子（升级版）', voicePitch: 100, voiceSpeed: 100, subTab: 'standard', subPlan: 0,
    sw: { enterSend: true, autoSave: true, minor: false, cam: true, mic: true, loc: false, startup: true,
      remind: true, memory: true, voiceBg: true,
      nBanner: true, nPreview: true, nChat: true, nTask: true, nActive: true,
      cookieRemote: true, clipRead: false, minorMode: false, minorRemind: true, minorWeb: true, minorAi: true },
  }, store.get('settings', {})),
  browser: { stack: [], idx: -1, url: '' },
  history: store.get('history', []),
};
try {
  if (!localStorage.getItem('db_theme_v2')) {
    state.settings.theme = 'light';
    localStorage.setItem('db_theme_v2', '1');
    store.set('settings', state.settings);
  }
} catch {}

function seedChats() {
  const c = [{ id: 'main', title: '主对话', ts: Date.now(), msgs: [] }];
  store.set('chats', c);
  return c;
}
const SEED_TITLES = ['新对话', '文章提取整理与衔接', '图片相关', '英语听力问答任务说明', '学科名作业（2026年12月17日）', '解答（Markdown格式）', '对话主题'];
function cleanupSeedChats() {
  try {
    let ids = store.get('seedIds', null);
    if (!Array.isArray(ids)) {
      ids = state.chats.filter(c => c.id !== 'main' && !c.serviceId && !(c.msgs || []).length && (c.seed || SEED_TITLES.includes(c.title))).map(c => c.id);
      store.set('seedIds', ids);
    }
    const idSet = new Set(ids);
    const before = state.chats.length;
    state.chats = state.chats.filter(c => !idSet.has(c.id) && !c.seed);
    if (state.chats.length !== before) {
      if (!state.chats.some(c => c.id === state.activeId)) state.activeId = state.chats[0] ? state.chats[0].id : 'main';
      saveChats();
      renderChatList($('#sb-search-input')?.value || '');
    }
  } catch {}
}
const saveChats = () => store.set('chats', state.chats.map(ch => ({
  ...ch,
  msgs: (ch.msgs || []).map(m => m && m.atts ? { ...m, atts: m.atts.map(a => a && a.type === 'file' ? { type: 'file', name: a.name, size: a.size } : a) } : m),
})));
const saveSettings = () => store.set('settings', state.settings);

/* ---------------- 账户（跟随网页版登录账户同步，未同步时用演示账户） ---------------- */
const DEMO_PROFILE = {
  name: '用户', plan: '免费版', phone: '',
  doubaoId: '', bio: '', demo: true,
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
  if (p && p.avatarData) return `<img src="${escHtml(p.avatarData)}" alt="">`;
  if (p && validAvatarUrl(p.avatarUrl)) return `<img src="${escHtml(p.avatarUrl)}" alt="">`;
  return escHtml(accInitials(p && p.name));
}
window.__nativeAvatar = (url, data) => {
  try {
    if (!data) return;
    const prof = state.profile;
    if (prof && prof.avatarUrl === url) { prof.avatarData = data; prof.avatarSrc = url; store.set('profile', prof); renderAccount(); }
  } catch {}
};
async function cacheAvatarImage(p) {
  try {
    const url = p.avatarUrl;
    if (!url || p.avatarSrc === url) return;
    if (nativeBridge()) {
      try { window.MiniBridge.postMessage(JSON.stringify({ action: 'cacheAvatar', url })); } catch {}
      setTimeout(() => { const pr = state.profile; if (pr && pr.avatarUrl === url && !pr.avatarData) cacheAvatarImageWeb(p); }, 6000);
      return;
    }
    cacheAvatarImageWeb(p);
  } catch {}
}
async function cacheAvatarImageWeb(p) {
  try {
    const url = p.avatarUrl;
    if (!url || p.avatarSrc === url) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
    const cv = document.createElement('canvas');
    const S = 96; cv.width = S; cv.height = S;
    const cx = cv.getContext('2d');
    const r = Math.max(S / img.width, S / img.height);
    const w = img.width * r, h = img.height * r;
    cx.drawImage(img, (S - w) / 2, (S - h) / 2, w, h);
    const data = cv.toDataURL('image/jpeg', 0.82);
    const prof = state.profile;
    if (!prof || prof.avatarUrl !== url) return;
    prof.avatarData = data; prof.avatarSrc = url;
    store.set('profile', prof);
    renderAccount();
  } catch {}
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

/* 原生存储占用（临时文件/网页缓存/其他缓存，字节；由 MiniBridge 回传） */
let nativeStorage = null;
let storageReqAt = 0;
let storageCleanPending = '';
function fmtBytes(n) {
  n = Number(n) || 0;
  if (n < 1024) return n + ' B';
  if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
  if (n < 1073741824) return (n / 1048576).toFixed(1) + ' MB';
  return (n / 1073741824).toFixed(2) + ' GB';
}
function requestNativeStorage(force) {
  const now = Date.now();
  if (!force && now - storageReqAt < 4000) return;
  storageReqAt = now;
  if (nativeBridge()) {
    try { window.MiniBridge.postMessage(JSON.stringify({ action: 'storageInfo' })); } catch {}
  }
}
window.__nativeStorage = function (info) {
  nativeStorage = info || null;
  storageReqAt = Date.now();
  if (storageCleanPending) {
    const w = storageCleanPending; storageCleanPending = '';
    toast(w === 'temp' ? '临时文件已清理' : w === 'web' ? '网页缓存已清理' : '已全部清理');
  }
  try {
    if (typeof setStack !== 'undefined' && setStack.length && setStack[setStack.length - 1] === 'storage') renderSetPage();
  } catch {}
};
function clearNativeStorage(what) {
  if (!nativeBridge()) { toast('演示环境无原生存储'); return; }
  storageCleanPending = what;
  storageReqAt = 0;
  toast('清理中…');
  try { window.MiniBridge.postMessage(JSON.stringify({ action: 'clearStorage', what })); }
  catch { storageCleanPending = ''; toast('清理失败，请重试'); }
}

/* ---------------- Toast ---------------- */
let toastT;
function hideToast() { try { const el = $('#toast'); if (el) el.classList.remove('show'); } catch {} clearTimeout(toastT); }
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => el.classList.remove('show'), 1800);
}
try { document.addEventListener('pointerdown', hideToast, true); } catch {}
try { document.addEventListener('contextmenu', e => { e.preventDefault(); }); } catch {}

/* ---------------- 视图切换 ---------------- */
const TITLES = { home: '豆包', chat: '对话', plugins: '技能与插件', aicreate: 'AI 创作', tasks: '定时任务', library: '资料库', projects: '项目', settings: '设置', via: '浏览器' };
let navPrevView = null;
function backTarget() { return (navPrevView && navPrevView !== 'via') ? navPrevView : 'home'; }
function switchView(v, opts = {}) {
  const fromView = state.view;
  if (fromView && fromView !== v && fromView !== 'via') navPrevView = fromView;
  state.view = v;
  $$('.view').forEach(el => el.classList.add('hidden'));
  const vel = $('#view-' + v);
  if (vel) { vel.classList.remove('hidden'); vel.classList.remove('view-in'); void vel.offsetWidth; vel.classList.add('view-in'); }

  // 输入坞跟随首页/对话
  const dock = $('#dock');
  if (v === 'home') $('#dock-slot-home').appendChild(dock);
  if (v === 'chat') $('#dock-slot-chat').appendChild(dock);
  dock.style.display = (v === 'home' || v === 'chat') ? '' : 'none';
  document.body.classList.toggle('dock-on', v === 'home' || v === 'chat');

  // 顶栏：仅首页/对话显示（其余页面自带页头）
  const inChat = v === 'chat';
  const tbEl = $('#topbar'); if (tbEl) { tbEl.style.visibility = ''; tbEl.classList.toggle('hidden', !(v === 'home' || inChat)); }
  $('#btn-new-topic').classList.toggle('hidden', !inChat);
  $('#topbar-chev').classList.toggle('hidden', !inChat);
  $('#topbar-sub').classList.toggle('hidden', !inChat);
  $('#btn-call').style.display = (v === 'home' || inChat) ? '' : 'none';
  $('#btn-vcall').style.display = (v === 'home' || inChat) ? '' : 'none';
  if (inChat) {
    const c = activeChat();
    $('#topbar-title').textContent = c ? (c.id === 'main' ? '豆包' : (c.title || '对话')) : '豆包';
  } else if (v === 'home') {
    $('#topbar-title').textContent = '豆包';
  }

  // 抽屉菜单高亮
  $$('#dr-menu .dr-item[data-nav]').forEach(b => b.classList.toggle('on', b.dataset.nav === v));
  renderChatList($('#sb-search-input')?.value || '');

  if (v === 'chat') scrollMsgs();
  if (v === 'via') viaOnShow();
  if (v === 'tasks') renderTasks();
  if (v === 'library') renderLibrary();
  if (v === 'projects') renderProjects();
  if (v === 'settings') {
    if (opts.setting) openSetPage(opts.setting, true);
    else { if (fromView !== 'via') setStack = ['home']; renderSetPage(); }
  }
  // 移动宽度下关抽屉
  if (window.innerWidth < 980) {
    $('#app').classList.remove('sb-open');
    $('#dr-scrim').classList.add('hidden');
  }
}

/* ---------------- 侧栏：对话列表 ---------------- */
const activeChat = () => state.chats.find(c => c.id === state.activeId);

function openWebChat(c) {
  state.activeSyncedId = c.id; state.activeId = null;
  renderChatList($('#sb-search-input').value);
  if (navigator.onLine === false) { openDirectChat(c); return; }
  cacheConvMessages(c);
  // 本地直连层：会话一律走直连渲染（缓存先行、联网再拉取），不再套壳网页
  openDirectChat(c);
}

/* AI 创作页：与会话相同的套壳逻辑（内嵌网页版创作页 + 原生屏蔽多余元素） */
function openCreationWeb() {
  const url = 'https://www.doubao.com/chat/creation';
  if (navigator.onLine === false) { switchView('aicreate'); renderAiCreate(); toast('当前离线，已打开本地示例页'); return; }
  if (nativeBridge()) {
    try {
      applyTheme();
      window.MiniBridge.postMessage(JSON.stringify({ action: 'openChatWeb', url, title: 'AI 创作', cookie: (state.settings && state.settings.cookie) || '' }));
      return;
    } catch {}
  }
  if (isNative()) openExternal(url); else openVia(url);
  toast('已在新窗口打开 AI 创作');
}

/* 抽屉状态：搜索 / 已归档筛选 / 管理模式 / 更多展开（按原版层级） */
let drArchivedMode = false;
let drManageMode = false;
let drExpanded = false;
let drSearchText = '';
let archivedSyncedIds = new Set((store.get('archivedSyncedIds', []) || []).map(String));
let deletedSyncedIds = new Set((store.get('deletedSyncedIds', []) || []).map(String));
let drListSig = '';
function persistSyncedMarks() {
  store.set('archivedSyncedIds', [...archivedSyncedIds]);
  store.set('deletedSyncedIds', [...deletedSyncedIds]);
}

function syncDrawerChrome() {
  const searching = !!drSearchText.trim();
  const sep = $('#dr-sep');
  if (sep) sep.classList.toggle('hidden', drExpanded || searching);
  const chipsRow = $('#dr-chips-row');
  if (chipsRow) chipsRow.classList.toggle('hidden', !(drArchivedMode && !searching));
  const head = $('#dr-recent-head');
  const title = $('#dr-recent-title');
  const moreBtn = $('#dr-recent-more');
  const doneBtn = $('#dr-recent-done');
  if (head) head.classList.toggle('hidden', drArchivedMode && !searching);
  if (title) title.textContent = searching ? '搜索结果' : (drArchivedMode ? '已归档' : '最近对话');
  if (moreBtn) moreBtn.classList.toggle('hidden', searching || drManageMode);
  if (doneBtn) doneBtn.classList.toggle('hidden', searching || !drManageMode);
  const sb = $('#sidebar');
  if (sb) sb.classList.toggle('dr-manage', drManageMode);
}

function setManageMode(on) {
  drManageMode = !!on;
  syncDrawerChrome();
}

function toggleArchiveChat(kind, c) {
  if (kind === 'synced') {
    const sid = String(c.id);
    if (archivedSyncedIds.has(sid)) archivedSyncedIds.delete(sid); else archivedSyncedIds.add(sid);
    c.archived = archivedSyncedIds.has(sid);
    persistSyncedMarks();
  } else {
    c.archived = !c.archived;
    saveChats();
  }
  toast(c.archived ? '已归档' : '已取消归档');
  renderChatList(drSearchText);
  syncDrawerChrome();
}

function deleteLocalChat(id) {
  const c = state.chats.find(x => x.id === id);
  state.chats = state.chats.filter(x => x.id !== id);
  if (c && c.serviceId) {
    if (hasDirectCookie()) dbxDeleteConversation(c.serviceId).catch(() => {});
    deletedSyncedIds.add(String(c.serviceId));
    archivedSyncedIds.delete(String(c.serviceId));
    persistSyncedMarks();
    state.syncedChats = state.syncedChats.filter(x => String(x.id) !== String(c.serviceId));
    store.set('syncedChats', state.syncedChats);
    if (state.activeSyncedId === c.serviceId) state.activeSyncedId = null;
  }
  if (state.activeId === id) { state.activeId = null; switchView('home'); }
  saveChats();
  renderChatList(drSearchText);
}

function renderChatList(filter = '') {
  const box = $('#chat-list');
  if (!box) return;
  drSearchText = filter || '';
  const f = drSearchText.trim();
  const searching = !!f;
  const archivedView = drArchivedMode && !searching;
  for (const c of state.syncedChats) c.archived = archivedSyncedIds.has(String(c.id));
  const sigParts = [archivedView ? 'A' : 'R', f, String(state.activeSyncedId || ''), String(state.activeId || '')];
  for (const c of state.syncedChats) sigParts.push('s' + c.id + ':' + (c.title || '') + ':' + (c.archived ? 1 : 0));
  for (const c of state.chats) { if (c.id !== 'main') sigParts.push('l' + c.id + ':' + (c.title || '') + ':' + (c.archived ? 1 : 0)); }
  const sig = sigParts.join('|');
  if (sig === drListSig && box.children && box.children.length) { syncDrawerChrome(); return; }
  drListSig = sig;
  let any = false;
  box.innerHTML = '';
  const mk = (kind, c, tag) => {
    if (archivedView ? !c.archived : c.archived) return;
    if (f && !c.title.includes(f)) return;
    any = true;
    const active = kind === 'synced' ? c.id === state.activeSyncedId : c.id === state.activeId;
    const el = document.createElement('button');
    el.className = 'dr-item2 dr-item2-in' + (active ? ' on' : '');
    el.style.animationDelay = Math.min(box.children.length * 28, 280) + 'ms';
    el.innerHTML = `<span class="dr-conv-ic"><svg><use href="#i-convcirc"/></svg></span><span class="t"></span>${tag ? `<span class="dr-tag">${tag}</span>` : ''}<span class="arch" title="${c.archived ? '取消归档' : '归档'}"><svg class="ico16"><use href="#i-archive"/></svg></span><span class="del" title="删除"><svg class="ico16"><use href="#i-trash"/></svg></span>`;
    el.querySelector('.t').textContent = c.title;
    const k2 = kind === 'synced' ? 'synced' : 'local';
    el.onclick = e => {
      if (e.target.closest('.del')) { kind === 'synced' ? deleteSyncedChat(c) : deleteLocalChat(c.id); return; }
      if (e.target.closest('.arch')) { toggleArchiveChat(k2, c); return; }
      if (drManageMode) setManageMode(false);
      if (kind === 'synced') openWebChat(c); else openChat(c.id);
    };
    let lpT = null;
    el.addEventListener('pointerdown', e => {
      if (e.target.closest('.del,.arch')) return;
      lpT = setTimeout(() => toggleArchiveChat(k2, c), 550);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => el.addEventListener(ev, () => clearTimeout(lpT)));
    el.addEventListener('contextmenu', e => { e.preventDefault(); toggleArchiveChat(k2, c); });
    box.appendChild(el);
  };
  for (const c of state.syncedChats) mk('synced', c, '');
  for (const c of state.chats) { if (c.id !== 'main' && !(c.serviceId && state.syncedChats.some(s => String(s.id) === String(c.serviceId)))) mk('local', c, ''); }
  if (!any) box.innerHTML = searching ? '<div class="dr-empty">没有匹配的对话</div>' : (archivedView ? '' : '<div class="dr-empty">暂无对话</div>');
  syncDrawerChrome();
}

function ensureMainChat() {
  let m = state.chats.find(c => c.id === 'main');
  if (!m) {
    m = { id: 'main', title: '主对话', ts: Date.now(), msgs: [] };
    state.chats.unshift(m);
    saveChats();
  }
  return m;
}
function openMainChat() {
  const m = ensureMainChat();
  state.activeSyncedId = null;
  state.activeId = m.id;
  renderChatList($('#sb-search-input')?.value || '');
  renderMsgs();
  switchView('chat');
}

function newChat() {
  const c = { id: 'c' + Date.now(), title: '新对话', ts: Date.now(), msgs: [] };
  state.chats.unshift(c);
  state.activeId = c.id;
  state.activeSyncedId = null;
  saveChats();
  renderMsgs();
  switchView('chat');
  $('#input').focus();
}

function openChat(id) {
  state.activeId = id;
  state.activeSyncedId = null;
  renderChatList($('#sb-search-input')?.value || '');
  renderMsgs();
  switchView('chat');
}

/* ---------------- 首页 ---------------- */
const QUICK = {
  chat: [
    ['doc', '解题答疑', '帮我解答这道题：'],
    ['doc', '作业批改', '请帮我批改这份作业：'],
    ['music', 'AI 写歌', '帮我写一首歌，主题是冬日'],
    ['layers', '更多技能', ''],
  ],
  work: [
    ['briefcase', '工作台', ''],
    ['sparkbox', '作品商城', ''],
    ['edit', 'AI 写作', '帮我写一篇文章，主题是：'],
    ['layers', '更多技能', ''],
  ],
};
const GREET = { chat: '有什么我能帮你的吗？', work: '今天有什么工作要处理？' };

function renderQuick() {
  const box = $('#quick-chips');
  box.innerHTML = '';
  for (const [icon, name, prompt] of QUICK[state.mode]) {
    const b = document.createElement('button');
    b.className = 'q-chip';
    b.innerHTML = `<svg class="ico16"><use href="#i-${icon}"/></svg><span></span>${name === '更多技能' ? '<svg class="ico14"><use href="#i-chev-r"/></svg>' : ''}`;
    b.children[1].textContent = name;
    b.onclick = () => {
      if (name === '更多技能') { switchView('plugins'); return; }
      if (name === '工作台') { toggleWorkPanel(true); return; }
      if (name === '作品商城') { openCreationWeb(); return; }
      if (prompt) { $('#input').value = prompt; autoGrow(); $('#input').focus(); }
    };
    box.appendChild(b);
  }
}

const WP_TOOLS = [
  ['cal', '#8e5cf6', '目标', '梳理工作目标，拆解关键成果'],
  ['chat', '#2b7fff', '反馈', '收集反馈，快速整理成洞察'],
  ['sparkle', '#f65e7a', '画板', '自由创作与创意表达'],
  ['doc', '#2b7fff', 'Markterm 笔记', '随手记录，自动整理归档'],
  ['check', '#2fbf71', '任务', '项目任务管理，提醒与跟进'],
  ['doc', '#19b5c9', '云文档', '在线文档与多人协同编辑'],
  ['file', '#ff9500', 'PPT', '输入主题，生成并美化 PPT'],
  ['mic', '#8e5cf6', '会议', '会议记录与结构化纪要'],
  ['micwave', '#fa3e3e', '录音转写', '语音转文字，支持多说话人'],
  ['grid', '#2fbf71', '多维表格', '结构化数据管理与分析'],
  ['cloud', '#2b7fff', '云盘', '文件存储与分享'],
  ['db', '#8e5cf6', '知识库', '个人知识沉淀与检索'],
  ['grid', '#19b5c9', '表格', '数据处理与公式计算'],
  ['video', '#f65e7a', 'AI Mediakit', '视频智能处理工具'],
  ['image', '#ff9500', '图像生成工具', '文生图与风格化创作'],
  ['code', '#2b7fff', 'HTML', '生成网页与互动页面'],
  ['doc', '#1f6ae0', 'Word', '生成编辑 Office Word 文档'],
  ['file', '#fa3e3e', 'PDF', '智能问答、速览、编辑、转换与分析'],
  ['desktop', '#2fbf71', '操作电脑', '远程操作电脑帮你执行任务'],
  ['sparkle', '#8e5cf6', '创意视频', '生成短视频脚本与成片'],
];
function renderWorkPanel() {
  const box = $('#work-panel');
  if (!box) return;
  box.innerHTML = `<div class="wp-head"><span>工作台</span><button class="icon-btn" id="wp-close" title="关闭"><svg class="ico16"><use href="#i-x"/></svg></button></div>` +
    WP_TOOLS.map(([icon, color, name, desc]) => `
      <button class="wp-row" data-tool="${escHtml(name)}">
        <span class="wp-ic" style="background:${color}"><svg class="ico16"><use href="#i-${icon}"/></svg></span>
        <span class="wp-name">${escHtml(name)}</span><span class="wp-desc">${escHtml(desc)}</span>
      </button>`).join('') +
    `<button class="wp-row wp-create" id="wp-create"><span class="wp-ic" style="background:var(--card3)"><svg class="ico16"><use href="#i-plus"/></svg></span><span class="wp-name">创建新项目</span></button>`;
  const close = $('#wp-close');
  if (close) close.onclick = () => setHomeMode('chat');
  $$('.wp-row[data-tool]', box).forEach(r => r.onclick = () => {
    $('#input').value = `请使用「${r.dataset.tool}」：`;
    autoGrow(); $('#input').focus();
    toast('已选择：' + r.dataset.tool);
  });
  const cr = $('#wp-create');
  if (cr) cr.onclick = () => { newChat(); $('#input').value = '帮我创建一个新项目，目标是：'; autoGrow(); toast('已新建项目对话'); };
}
function toggleWorkPanel(show) {
  const p = $('#work-panel');
  if (!p) return;
  p.classList.toggle('hidden', !show);
  if (show) renderWorkPanel();
}
function setHomeMode(mode) {
  state.mode = mode;
  $$('#seg-mode button').forEach(x => x.classList.toggle('on', x.dataset.mode === mode));
  $('#greet').textContent = GREET[mode];
  renderQuick();
  toggleWorkPanel(mode === 'work');
}

function connectWebDoubao() {
  if (isNative()) {
    openExternal('https://www.doubao.com/chat/');
    toast('已在应用窗口中打开网页版豆包');
  } else {
    openVia('https://www.doubao.com/chat/');
  }
}

/* ---------------- 输入坞 ---------------- */
function autoGrow() {
  const t = $('#input');
  t.style.height = 'auto';
  t.style.height = Math.min(t.scrollHeight, 160) + 'px';
  const has = !!t.value.trim() || !!state.atts.length;
  const send = $('#btn-send'), voice = $('#btn-voice'), mic = $('#btn-mic');
  const voiceMode = t.dataset.voiceMode === '1';
  if (send) { send.classList.toggle('hidden', !has); send.disabled = !has; }
  if (voice) voice.classList.toggle('hidden', has || voiceMode);
  if (mic) mic.classList.toggle('hidden', !voiceMode);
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
  if (state.atts.length >= 9) { toast('最多添加 9 个附件'); return; }
  state.atts.push(a);
  renderAtts(); autoGrow();
}

/* 演示回复脑 */
function brain(text, atts) {
  if (atts && atts.some(a => a.type !== 'file'))
    return '我看到了你发送的图片。**演示模式**下我无法真正识别图片内容 —— 通过抽屉右下角齿轮进入「关于豆包」→「关于豆包大模型」，在该页底部空白处打开内置浏览器进入网页版豆包，就能上传图片获得完整的视觉理解能力。';
  if (atts && atts.some(a => a.type === 'file'))
    return '文件已收到。在网页版豆包中我可以直接解析文档内容（PDF / Word / 表格都可以），本地演示模式暂不支持读取文件。';
  const t = text.toLowerCase();
  const has = (...k) => k.some(x => t.includes(x));
  if (has('你好', '您好', 'hi', 'hello', '在吗')) return '你好呀！我是豆包的本地演示助手 👋\n\n当前是**离线演示模式**，回复由本地生成。在设置里点「同步登录账户」、用应用内浏览器登录豆包后，即可使用你自己账号的完整能力。';
  if (has('周报', '工作总结')) return '好的，帮你拟一份周报框架：\n\n**本周进展**\n1. 完成 Doubao-enhance 客户端 UI 高仿还原\n2. 打通网页版嵌入与内核浏览器\n3. 语音通话、附件面板联调完成\n\n**下周计划**\n1. 打包发布 mini 安装包\n2. 补充浅色主题\n\n**风险与求助**\n- 需要确认应用商店上架材料';
  if (has('翻译', 'translate', '英文')) return 'Sure! Here is the translation:\n\n> 今天天气真不错\n\n**Today the weather is really nice.**\n\n需要更口语化或更正式的版本可以告诉我～';
  if (has('代码', 'python', '脚本', 'code')) return '这是一个批量重命名文件的 Python 示例：\n\n```python\nfrom pathlib import Path\n\nfor i, p in enumerate(sorted(Path(".").glob("*.jpg")), 1):\n    p.rename(p.with_name(f"img_{i:03d}{p.suffix}"))\n```\n\n把 `Path(".")` 换成你的目录即可运行。';
  if (has('画', '图像', '柴犬', '图片生成')) return '🎨 图像生成已就绪（演示）：\n\n「一只戴红色围巾的柴犬，吉卜力动画风格，冬日雪景」\n\n在网页版中点击输入框的 **✨ AI创作** 即可生成真实图片。';
  if (has('搜索', '新闻', '大事')) return '🔍 AI 搜索（演示）：本周行业热点摘要 —\n\n1. 多模态智能体正在从「对话」转向「干活」\n2. 端侧小模型 + 云端大模型混合架构成为主流\n3. 浏览器形态的 AI 客户端重新受到关注\n\n完整实时搜索请接入网页版。';
  if (has('你是谁', '介绍', '能做什么')) return '我是 **豆包** —— 一个网页套壳 + 高仿 UI 的轻量客户端：\n\n- 🎯 高仿豆包 App 界面（首页 / 对话 / 通话 / 设置）\n- 🌐 应用内浏览器登录后直连网页版账号\n- 🕶️ 「关于豆包大模型」页面底部空白处藏有内置浏览器，支持无痕浏览\n- 📦 独立打包，体积只有几 MB';
  if (has('谢谢', '感谢', '3q')) return '不客气，随时找我～ 😄';
  if (has('再见', '拜拜', 'bye')) return '再见！保持联系 👋';
  return `我收到了你的消息：「${text.slice(0, 40)}${text.length > 40 ? '…' : ''}」\n\n这是**本地演示回复**。登录你的豆包账号后，这里会是真正的豆包在回答 —— 点侧栏头像或设置里的「同步登录账户」试试。`;
}

const TEX_GREEK = { alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω', Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω' };
const TEX_SYM = { infty: '∞', cdot: '·', times: '×', div: '÷', approx: '≈', le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', equiv: '≡', propto: '∝', pm: '±', mp: '∓', rightarrow: '→', leftarrow: '←', Rightarrow: '⇒', Leftarrow: '⇐', uparrow: '↑', downarrow: '↓', angle: '∠', perp: '⊥', parallel: '∥', in: '∈', notin: '∉', subset: '⊂', supset: '⊃', cup: '∪', cap: '∩', emptyset: '∅', nabla: '∇', partial: '∂', sum: 'Σ', prod: 'Π', int: '∫', sqrt: '√', ast: '∗', circ: '°', degree: '°', prime: '′', forall: '∀', exists: '∃', neg: '¬', land: '∧', lor: '∨', oplus: '⊕', otimes: '⊗', to: '→', gets: '←', implies: '⇒', iff: '⇔' };
function texCe(s) {
  let out = '', prev = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch >= '0' && ch <= '9') {
      let j = i; while (j < s.length && s[j] >= '0' && s[j] <= '9') j++;
      out += '<sub>' + s.slice(i, j) + '</sub>'; prev = '9'; i = j - 1;
    } else if (ch === '+' || ch === '-') {
      let j = i; while (j < s.length && (s[j] === '+' || s[j] === '-')) j++;
      const isCharge = prev !== '' && (j >= s.length || s[j] === ')' || s[j] === ',' || s[j] === '.');
      out += (isCharge ? '<sup>' + s.slice(i, j) + '</sup>' : ch);
      prev = ch; i = j - 1;
    } else { out += ch; prev = ch; }
  }
  return out;
}
function texLite(raw) {
  let s = String(raw);
  s = s.replace(/\\ce\{([^{}]*)\}/g, (m, f) => texCe(f));
  s = s.replace(/\\(?:boldSymbol|boldsymbol|mathbf|bm|bf)\{([^{}]*)\}/g, (m, a) => '<b>' + texLite(a) + '</b>');
  s = s.replace(/\\(?:frac|tfrac|dfrac)\{([^{}]*)\}\{([^{}]*)\}/g, (m, a, b) => '<span class="tex-frac">' + texLite(a) + '<span class="tex-frac-bar"></span>' + texLite(b) + '</span>');
  s = s.replace(/\\sqrt\{([^{}]*)\}/g, (m, a) => '√' + texLite(a));
  s = s.replace(/\\text(?:rm|sf|tt|normal)?\{([^{}]*)\}/g, (m, a) => a);
  s = s.replace(/_\{([^{}]*)\}/g, (m, a) => '<sub>' + texLite(a) + '</sub>');
  s = s.replace(/\^\{([^{}]*)\}/g, (m, a) => '<sup>' + texLite(a) + '</sup>');
  s = s.replace(/_([A-Za-z0-9])/g, '<sub>$1</sub>');
  s = s.replace(/\^([A-Za-z0-9])/g, '<sup>$1</sup>');
  s = s.replace(/\^\\([A-Za-z]+)/g, (m, name) => '<sup>' + (TEX_GREEK[name] || TEX_SYM[name] || name) + '</sup>');
  s = s.replace(/_\\([A-Za-z]+)/g, (m, name) => '<sub>' + (TEX_GREEK[name] || TEX_SYM[name] || name) + '</sub>');
  s = s.replace(/\\([A-Za-z]+)/g, (m, name) => TEX_GREEK[name] || TEX_SYM[name] || '');
  s = s.replace(/\\[A-Za-z]*\{([^{}]*)\}/g, (m, a) => texLite(a));
  s = s.replace(/\\[,;:!]/g, ' ');
  s = s.replace(/\\(.)/g, '$1');
  s = s.replace(/[{}]/g, '');
  return s;
}
function mdInline(t) {
  let s = t;
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(?<![\w*])\*([^\s*][^*]*?[^\s*]|[^\s*])\*(?![\w*])/g, '<em>$1</em>');
  s = s.replace(/(?<![A-Za-z0-9])_([^_\n]+)_(?![A-Za-z0-9])/g, '<em>$1</em>');
  s = s.replace(/~~([^~]+)~~/g, '<s>$1</s>');
  return s;
}
function mdPara(lines) {
  const isNum = l => /^\s*\d+[.)]\s/.test(l);
  const isBul = l => /^\s*•\s/.test(l) || /^\s*[-*]\s/.test(l);
  const out = []; let buf = [], list = null;
  const flushP = () => { if (buf.length) { out.push('<p>' + buf.join('<br>') + '</p>'); buf = []; } };
  const flushL = () => { if (list && list.items.length) out.push('<' + list.tag + '>' + list.items.map(t => '<li>' + t + '</li>').join('') + '</' + list.tag + '>'); list = null; };
  lines.forEach(l => {
    if (!l.trim()) { flushP(); flushL(); return; }
    if (isNum(l) || isBul(l)) {
      flushP();
      const tag = isNum(l) ? 'ol' : 'ul';
      if (!list || list.tag !== tag) { flushL(); list = { tag, items: [] }; }
      list.items.push(l.replace(/^\s*(?:\d+[.)]|•|[-*])\s+/, ''));
    } else { flushL(); buf.push(l); }
  });
  flushP(); flushL();
  return out.join('');
}
function md(src) {
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const codes = [], maths = [], blocks = [], heads = [];
  let s = esc(src).replace(/```(\w*)\n?([\s\S]*?)```/g, (_, l, c) => {
    codes.push(`<pre><code>${c.replace(/\n$/, '')}</code></pre>`);
    return `\u0000${codes.length - 1}\u0000`;
  });
  s = s.replace(/\$\$([\s\S]+?)\$\$/g, (_, t) => { maths.push('<span class="tex tex-block">' + texLite(t.trim()) + '</span>'); return `\u0001${maths.length - 1}\u0001`; });
  s = s.replace(/\$([^$\n]+?)\$/g, (_, t) => { maths.push('<span class="tex">' + texLite(t) + '</span>'); return `\u0001${maths.length - 1}\u0001`; });
  s = s.replace(/`([^`\n]+)`/g, '<code>$1</code>');
  s = s.replace(/^(#{1,6})\s+(.+)$/gm, (_, h, t) => { const lv = Math.min(h.length + 2, 6); heads.push(`<h${lv} class="md-h">${mdInline(t.trim())}</h${lv}>`); return `\u0003${heads.length - 1}\u0003`; });
  s = s.replace(/(?:^[ \t]*\|.*\|[ \t]*\n?)+/gm, block => {
    const rows = block.trim().split('\n').map(r => r.trim()).filter(Boolean);
    if (rows.length < 2) return block;
    const isSep = r => /^\|?[\s:|-]+\|?$/.test(r) && r.includes('-');
    if (!isSep(rows[1])) return block;
    const cells = r => r.replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => mdInline(c.trim()));
    const head = cells(rows[0]);
    const body = rows.slice(2).filter(r => !isSep(r)).map(cells);
    blocks.push('<table class="md-table"><thead><tr>' + head.map(c => '<th>' + c + '</th>').join('') + '</tr></thead><tbody>' + body.map(r => '<tr>' + r.map(c => '<td>' + c + '</td>').join('') + '</tr>').join('') + '</tbody></table>');
    return `\u0002${blocks.length - 1}\u0002`;
  });
  s = mdInline(s);
  s = s.replace(/(?<![\w"=\/])https?:\/\/[^\s<]+/g, u => { const m = u.match(/^(.*?)([.,;:!?)\]]*)$/); const url = m[1], tail = m[2] || ''; return `<a href="${url}" target="_blank" rel="noopener">${url}</a>${tail}`; });
  s = s.replace(/^&gt; (.*)$/gm, '<p style="opacity:.75;border-left:3px solid var(--line-2);padding-left:10px">$1</p>');
  s = s.replace(/^[ \t]*(-{3,}|\*{3,}|_{3,})[ \t]*$/gm, () => { blocks.push('<hr>'); return `\u0002${blocks.length - 1}\u0002`; });
  s = s.split(/\n{2,}/).map(p => {
    const lines = p.split('\n');
    const isPh = l => /^[\u0000-\u0003]\d+[\u0000-\u0003]$/.test(l.trim());
    if (lines.some(isPh)) {
      const out = []; let buf = [];
      const flush = () => { if (buf.length) { out.push(mdPara(buf)); buf = []; } };
      lines.forEach(l => { if (isPh(l)) { flush(); out.push(l.trim()); } else if (l.trim()) buf.push(l); });
      flush();
      return out.join('');
    }
    return mdPara(lines);
  }).join('');
  return s.replace(/\u0002(\d+)\u0002/g, (_, i) => blocks[+i])
    .replace(/\u0003(\d+)\u0003/g, (_, i) => heads[+i])
    .replace(/\u0001(\d+)\u0001/g, (_, i) => maths[+i])
    .replace(/\u0000(\d+)\u0000/g, (_, i) => codes[+i]);
}
function attsHTML(atts = []) {
  return atts.map(a => {
    if (a.type === 'img') { const rs = resolveImg(a.src); if (/^https?:/i.test(a.src || '')) queueImgCache(a.src); return `<div class="m-thumbs"><img src="${escHtml(rs)}" data-imgsrc="${escHtml(a.src)}" onerror="this.style.opacity='0'" alt=""></div>`; }
    if (a.type === 'video') return `<div class="m-thumbs"><video src="${a.src}" controls playsinline preload="metadata"></video></div>`;
    if (a.type === 'grad') return `<div class="m-thumbs"><div style="width:88px;height:88px;border-radius:10px;background:${a.css}"></div></div>`;
    if (a.type === 'file') return `<div class="m-thumbs"><div class="f">📄 ${a.name}</div></div>`;
    return '';
  }).join('');
}

function msgEl(m, opts = {}) {
  const el = document.createElement('div');
  el.className = 'msg msg-in ' + (m.role === 'me' ? 'me' : 'bot');
  if (m.role === 'bot') {
    el.innerHTML = `<div class="m-av"><img src="${botAvatar()}" alt=""></div>
      <div class="m-body"><div class="m-bubble"><div class="m-imgs-live">${attsHTML(m.atts)}</div><div class="m-text"></div></div>
      <div class="m-acts"><button class="act-copy">复制</button><button class="act-speak">朗读</button><button class="act-like ${m.feedback === 1 ? 'on' : ''}" title="点赞"><svg class="ico16"><use href="#i-like"/></svg></button><button class="act-dislike ${m.feedback === 2 ? 'on' : ''}" title="点踩"><svg class="ico16"><use href="#i-unlike"/></svg></button>${opts.lastBot ? '<button class="act-regen"><svg class="ico14"><use href="#i-refresh"/></svg>重新生成</button>' : ''}<button class="act-share"><svg class="ico14"><use href="#i-share"/></svg>分享</button><button class="act-del" title="删除这条消息"><svg class="ico14"><use href="#i-trash"/></svg></button></div></div>`;
    el.querySelector('.m-text').innerHTML = md(m.text);
    el.querySelector('.act-copy').onclick = async () => { await copyText(m.text); toast('已复制'); };
    const speakBtn = el.querySelector('.act-speak');
    speakBtn.onclick = () => {
      if (speakingBtn === speakBtn) { try { speechSynthesis.cancel(); } catch {} speakingBtn.textContent = '朗读'; speakingBtn = null; return; }
      if (speakingBtn) speakingBtn.textContent = '朗读';
      speakingBtn = speakBtn; speakBtn.textContent = '停止';
      speakText(m.text, () => { if (speakingBtn === speakBtn) { speakBtn.textContent = '朗读'; speakingBtn = null; } });
    };
    const likeBtn = el.querySelector('.act-like'), dislikeBtn = el.querySelector('.act-dislike');
    const setFeedbackUI = () => { likeBtn.classList.toggle('on', m.feedback === 1); dislikeBtn.classList.toggle('on', m.feedback === 2); };
    likeBtn.onclick = async () => { const t = m.feedback === 1 ? 0 : 1; m.feedback = t; setFeedbackUI(); saveChats(); const ok = await msgFeedback(m, t); toast(t === 0 ? '已取消反馈' : ok ? '已点赞' : '已点赞（仅本地，未同步网页版）'); };
    dislikeBtn.onclick = async () => { const t = m.feedback === 2 ? 0 : 2; m.feedback = t; setFeedbackUI(); saveChats(); const ok = await msgFeedback(m, t); toast(t === 0 ? '已取消反馈' : ok ? '已点踩' : '已点踩（仅本地，未同步网页版）'); };
    const regenBtn = el.querySelector('.act-regen'); if (regenBtn) regenBtn.onclick = () => msgRegenerate(m);
    el.querySelector('.act-share').onclick = async () => {
      const c = activeChat();
      const link = c && c.serviceId ? ('https://www.doubao.com/chat/' + c.serviceId) : m.text;
      await copyText(link); toast(c && c.serviceId ? '对话链接已复制' : '内容已复制，可分享');
    };
    el.querySelector('.act-del').onclick = () => showConfirm('删除这条消息', '删除后将从对话中移除。', '删除', true, async () => {
      const c = activeChat(); if (!c) return;
      await msgDelete(m);
      const i = c.msgs.indexOf(m); if (i >= 0) c.msgs.splice(i, 1);
      saveChats(); renderMsgs(); toast('已删除');
    });
  } else {
    el.innerHTML = `<div class="m-body"><div class="m-bubble">${attsHTML(m.atts)}<div class="m-text"></div></div>
      <div class="m-acts m-acts-me"><button class="act-copy-me">复制</button><button class="act-del-me" title="删除这条消息"><svg class="ico14"><use href="#i-trash"/></svg>删除</button></div></div>`;
    el.querySelector('.m-text').innerHTML = md(m.text);
    el.querySelector('.act-copy-me').onclick = async () => {
      if (!m.text) { toast('这条消息没有文字内容'); return; }
      await copyText(m.text); toast('已复制');
    };
    el.querySelector('.act-del-me').onclick = () => showConfirm('删除这条消息', '删除后将从对话中移除。', '删除', true, async () => {
      const c = activeChat(); if (!c) return;
      await msgDelete(m);
      const i = c.msgs.indexOf(m); if (i >= 0) c.msgs.splice(i, 1);
      saveChats(); renderMsgs(); toast('已删除');
    });
  }
  return el;
}
function speakText(text, onend) {
  const done = () => { if (onend) onend(); };
  try {
    const u = new SpeechSynthesisUtterance(String(text).replace(/[#*`>~-]/g, '').slice(0, 2000));
    u.lang = 'zh-CN';
    u.onend = done; u.onerror = done;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  } catch { toast('当前环境不支持朗读'); done(); }
}

let speakingBtn = null;
function dbxIMPost(pathname, cmd, uplinkKey, body) {
  return dbxPostIm(pathname, { cmd, uplink_body: { [uplinkKey]: body }, sequence_id: dbxUuid(), channel: 2, version: '1' });
}
async function msgFeedback(m, type) {
  const c = activeChat();
  const convId = c && c.serviceId ? String(c.serviceId) : '';
  if (!m.mid || !convId || !hasDirectCookie()) return false;
  try {
    await dbxIMPost('/im/message/feedback_msg', 2220, 'feedback_msg_uplink_body', {
      conversation_id: convId, message_id: String(m.mid), conversation_type: 3,
      feedback_source: 0, feedback_type: type, feedback_detail_types: [],
    });
    return true;
  } catch { return false; }
}
async function msgDelete(m) {
  const c = activeChat();
  const convId = c && c.serviceId ? String(c.serviceId) : '';
  if (!m.mid || !convId || !hasDirectCookie()) return false;
  try {
    await dbxIMPost('/im/message/batch_update_status', 2210, 'batch_update_msg_status_uplink_body', {
      conversation_id: convId, conversation_type: 3,
      message_body_list: [{ message_id: String(m.mid), status: 5, local_message_id: String(m.mid) }],
    });
    return true;
  } catch { return false; }
}
async function msgRegenerate(m) {
  const c = activeChat();
  if (!c || replying) return;
  if (m.mid && m.replyId && c.serviceId && hasDirectCookie()) {
    try {
      await dbxIMPost('/im/message/switch_regenerate', 2232, 'switch_regenerate_msg_uplink_body', { message_id: String(m.mid), reply_id: String(m.replyId) });
      toast('已重新生成');
      await refreshDirectChat(c);
      return;
    } catch { /* 回落为重发上一问 */ }
  }
  const idx = c.msgs.indexOf(m);
  let q = '';
  for (let i = idx - 1; i >= 0; i--) { if (c.msgs[i].role === 'me') { q = c.msgs[i].text; break; } }
  if (!q) { toast('没有找到对应的问题'); return; }
  const inp = $('#input');
  inp.value = q; autoGrow();
  sendMsg();
}
function startSpeechInput(targetEl, after) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { toast('当前环境不支持语音识别，请使用输入框旁的语音按钮'); return; }
  let rec;
  try { rec = new SR(); } catch { toast('语音识别不可用'); return; }
  rec.lang = 'zh-CN'; rec.interimResults = true; rec.maxAlternatives = 1;
  const base = targetEl.value || '';
  rec.onresult = e => {
    let t = '';
    for (const r of e.results) t += r[0].transcript;
    targetEl.value = base + t;
    if (after) after();
  };
  rec.onerror = e => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') toast('麦克风权限未开启');
    else if (e.error === 'no-speech') toast('没有听到声音');
    else if (e.error !== 'aborted') toast('语音识别失败（' + e.error + '）');
  };
  try { rec.start(); toast('正在聆听，说完即停…'); } catch { toast('语音识别启动失败'); }
}

function heroHTML() {
  const sugg = ['帮我写个 C++ 圣诞树代码', '什么是奔猫效应？它如何影响人', '1 的无穷次方为什么不是 1？', '3A 游戏中的 3A 指的是什么？', '上传照片 · 生成真实 3D 建模', '为什么越来越多的家长开始重视阅读？'];
  return `<div class="main-hero">
    <img class="main-face" src="${botAvatar()}" alt="">
    <div class="main-intro">嗨，我是豆包，可以帮你解答问题，给你工作和学习提供帮助，也能陪你聊天。今天有什么可以帮助你的吗？</div>
    <div class="suggest-wrap"><div class="suggest-grid">
      ${sugg.map(sg => `<button class="sug" data-sug="${escHtml(sg)}">${escHtml(sg)}</button>`).join('')}
    </div></div>
    <button class="newtopic-link" id="hero-newtopic">聊聊新话题</button>
  </div>`;
}
function renderMsgs() {
  const box = $('#msgs');
  const c = activeChat();
  box.innerHTML = '';
  if (c && c.id === 'main' && !c.msgs.length) {
    box.innerHTML = heroHTML();
    $$('.sug', box).forEach(b => b.onclick = () => {
      const t = b.dataset.sug;
      const input = $('#input');
      input.value = t.startsWith('上传照片') ? '' : t;
      autoGrow(); input.focus();
      if (t.startsWith('上传照片')) openPicker();
    });
    const nt = $('#hero-newtopic');
    if (nt) nt.onclick = () => newChat();
    return;
  }
  if (!c || !c.msgs.length) {
    box.innerHTML = '<div class="msg-note">发送消息开始新对话</div>';
    return;
  }
  let lastBot = -1;
  c.msgs.forEach((m, i) => { if (m.role === 'bot') lastBot = i; });
  c.msgs.forEach((m, i) => box.appendChild(msgEl(m, { lastBot: i === lastBot })));
  scrollMsgs();
}
const scrollMsgs = () => { const b = $('#msgs'); b.scrollTop = b.scrollHeight; };

let replying = false;
function setReplying(v) {
  replying = v;
  try { const b = $('#btn-send'); if (b) b.classList.toggle('busy', v); } catch {}
}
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
  const heroEl = box.querySelector('.main-hero');
  if (heroEl) box.innerHTML = '';
  box.appendChild(msgEl(msg)); scrollMsgs();

  // 打字中
  setReplying(true);
  const typing = document.createElement('div');
  typing.className = 'msg bot';
  typing.innerHTML = `<div class="m-av"><img src="${botAvatar()}" alt=""></div>
    <div class="m-body"><div class="m-bubble"><span class="typing"><i></i><i></i><i></i></span></div></div>`;
  box.appendChild(typing); scrollMsgs();

  if (hasDirectCookie()) { sendDirect(c, text, typing, atts); return; }
  const reply = brain(text, atts);
  setTimeout(() => {
    typing.remove();
    const rm = { role: 'bot', text: reply };
    c.msgs.push(rm); saveChats();
    const el = msgEl(rm, { lastBot: true });
    const target = el.querySelector('.m-text');
    target.textContent = '';
    box.appendChild(el); scrollMsgs();
    let i = 0;
    const tick = () => {
      i += 2 + Math.floor(Math.random() * 3);
      target.textContent = reply.slice(0, i);
      scrollMsgs();
      if (i < reply.length) setTimeout(tick, 16);
      else { target.innerHTML = md(reply); setReplying(false); scrollMsgs(); }
    };
    tick();
  }, 650 + Math.random() * 500);
}

/* ---------------- 附件 / 相机 / 通话 ---------------- */

/* ---------------- 图片离线缓存（远程图落盘，离线优先本地缓存，修「最近」破图） ---------------- */
let imgCache = {};
try { imgCache = JSON.parse(localStorage.getItem('dbxImgCacheV1') || '{}'); } catch { imgCache = {}; }
const imgCachePending = new Set();
function imgCacheSave() {
  try {
    const keys = Object.keys(imgCache);
    let total = keys.reduce((s, k) => s + (imgCache[k] ? imgCache[k].length : 0), 0);
    while (total > 4500000 && keys.length > 1) { const k = keys.shift(); total -= imgCache[k].length; delete imgCache[k]; }
    localStorage.setItem('dbxImgCacheV1', JSON.stringify(imgCache));
  } catch { try { const ks = Object.keys(imgCache).slice(-24); const keep = {}; ks.forEach(k => { keep[k] = imgCache[k]; }); imgCache = keep; localStorage.setItem('dbxImgCacheV1', JSON.stringify(imgCache)); } catch {} }
}
function resolveImg(src) { return (src && imgCache[src]) || src || ''; }
function queueImgCache(src) {
  if (!src || src.indexOf('data:') === 0 || src.indexOf('blob:') === 0 || imgCache[src] || imgCachePending.has(src)) return;
  imgCachePending.add(src);
  try {
    if (window.MiniBridge && window.MiniBridge.postMessage) { window.MiniBridge.postMessage(JSON.stringify({ action: 'cacheImg', url: src })); return; }
  } catch {}
  if (typeof fetch !== 'function') { imgCachePending.delete(src); return; }
  fetch(src).then(r => r.blob()).then(b => new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => res(null); fr.readAsDataURL(b); }))
    .then(d => { if (d && window.__nativeImgCache) window.__nativeImgCache(src, d); else imgCachePending.delete(src); })
    .catch(() => imgCachePending.delete(src));
}
window.__nativeImgCache = (url, dataUrl) => {
  imgCachePending.delete(url);
  if (!url || !dataUrl) return;
  imgCache[url] = dataUrl;
  imgCacheSave();
  try {
    document.querySelectorAll('img[data-imgsrc]').forEach(im => { if (im.dataset && im.dataset.imgsrc === url) { im.src = dataUrl; im.style.opacity = ''; } });
  } catch {}
  try { renderAttachRecent(); } catch {}
};
function warmImgCache() {
  try {
    const seen = new Set(); const list = [];
    (state.chats || []).forEach(c => (c.msgs || []).forEach(m => (m.atts || []).forEach(a => {
      if (a.type === 'img' && a.src && /^https?:/i.test(a.src) && !seen.has(a.src)) { seen.add(a.src); list.push(a.src); }
    })));
    list.slice(-40).forEach(u => queueImgCache(u));
  } catch {}
}
try {
  window.addEventListener('online', () => {
    try { renderAttachRecent(); } catch {}
    try { document.querySelectorAll('img[data-imgsrc]').forEach(im => { const u = im.dataset && im.dataset.imgsrc; if (u && !imgCache[u]) queueImgCache(u); else if (u) { im.src = resolveImg(u); im.style.opacity = ''; } }); } catch {}
  });
} catch {}

function renderAttachRecent() {
  const rec = $('#ap-recent'); if (!rec) return;
  rec.innerHTML = '';
  const seen = new Set();
  const imgs = [];
  (state.chats || []).forEach(c => (c.msgs || []).forEach(m => ((m.atts || []).forEach(a => {
    if (a.type === 'img' && a.src && !seen.has(a.src)) { seen.add(a.src); imgs.push(a.src); }
  }))));
  const head = document.querySelector('.ap-recent-head');
  const show = imgs.length > 0;
  if (head) { head.classList.toggle('hidden', !show); head.textContent = '最近（点按多选，再点取消）'; }
  rec.classList.toggle('hidden', !show);
  imgs.slice(-12).forEach(src => {
    const d = document.createElement('div');
    const chosen = state.atts.some(a => a.type === 'img' && a.src === src);
    d.className = 'ap-ph' + (chosen ? ' sel' : '');
    const cachedImg = imgCache[src];
    const onlineNow = (typeof navigator === 'undefined') || navigator.onLine !== false;
    if (cachedImg || onlineNow) {
      if (/^https?:/i.test(src)) queueImgCache(src);
      d.innerHTML = '<img src="' + escHtml(resolveImg(src)) + '" data-imgsrc="' + escHtml(src) + '" alt="" onerror="this.style.opacity=\'0\'">' + (chosen ? '<span class="ap-ph-check">✓</span>' : '');
    } else {
      if (/^https?:/i.test(src)) queueImgCache(src);
      d.innerHTML = '<span class="ap-ph-none">离线无缓存</span>' + (chosen ? '<span class="ap-ph-check">✓</span>' : '');
    }
    d.onclick = () => {
      const idx = state.atts.findIndex(a => a.type === 'img' && a.src === src);
      if (idx >= 0) state.atts.splice(idx, 1);
      else addAtt({ type: 'img', src });
      renderAtts(); autoGrow(); renderAttachRecent();
    };
    rec.appendChild(d);
  });
}
function openAttach() { $('#attach-panel').classList.remove('hidden'); $('#emoji-pop').classList.add('hidden'); document.body.classList.add('attach-on'); renderAttachRecent(); }
function closePops() { $('#attach-panel').classList.add('hidden'); $('#emoji-pop').classList.add('hidden'); document.body.classList.remove('attach-on'); }

function nativeBridge() { return !!(window.MiniBridge && window.MiniBridge.postMessage); }

/* 原生桥回传：权限状态 / 系统相机照片 / 相册列表 / 选中原图 */
window.__nativePerms = status => {
  window.__nativePermStatus = status || {};
  try { if (setStack && setStack[setStack.length - 1] === 'privacy') renderSetPage(); } catch {}
};
window.__nativePhoto = (dataUrl, nameOrReason) => {
  if (dataUrl) { addAtt({ type: 'img', src: dataUrl, name: nameOrReason || '相机照片.jpg' }); savePhotoAlbum(dataUrl, nameOrReason || '相机照片.jpg'); toast('照片已添加'); return; }
  const r = nameOrReason || '';
  if (r === 'cancel') return;
  if (r === 'denied') { toast('相机权限未开启，请允许后重试'); return; }
  if (r === 'nocamera') { toast('未找到相机应用，改用应用内相机'); openInAppCamera(); return; }
  toast('系统相机打开失败，改用应用内相机');
  openInAppCamera();
};

function savePhotoAlbum(dataUrl, name) {
  try { if (nativeBridge() && dataUrl) window.MiniBridge.postMessage(JSON.stringify({ action: 'savePhoto', data: dataUrl, name: name || ('IMG_' + Date.now() + '.jpg') })); } catch {}
}
async function openCamera() {
  closePops();
  closeCamera();
  const ok = await openInAppCamera(true);
  if (!ok && nativeBridge()) {
    toast('正在打开系统相机…');
    try { window.MiniBridge.postMessage(JSON.stringify({ action: 'takePhoto' })); } catch {}
  }
}
async function openInAppCamera(silent) {
  const ov = $('#ov-camera'), v = $('#cam-video');
  try { window.MiniBridge?.postMessage?.(JSON.stringify({ action: 'mediaPerms', for: 'camera' })); } catch {}
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    v.srcObject = stream;
    ov._stream = stream;
    ov.classList.remove('hidden');
    try { if (v.play) v.play().catch(() => {}); } catch {}
    return true;
  } catch { if (!silent) toast('无法访问摄像头（请允许相机权限）'); return false; }
}
function closeCamera() {
  const ov = $('#ov-camera');
  ov._stream?.getTracks().forEach(t => t.stop());
  ov._stream = null;
  ov.classList.add('hidden');
}

/* ---------------- 离线游戏库（隐藏入口在「使用规范」页底部） ---------------- */
const GAMES = [
  { id: 'minigames', name: 'MiniGames 街机合集', desc: '打砖块 / 颜色反应 / 无尽跑酷等 8 款', size: '1.5 MB', entry: 'games/minigames/index.html', profile: 'none' },
  { id: 'troll', name: 'Troll Adventure', desc: '横版跳跃解谜 · 五个主题世界', size: '0.2 MB', entry: 'games/troll-adventure/index.html', profile: 'none' },
  { id: 'g2048', name: '2048', desc: '经典数字合并', size: '0.6 MB', entry: 'games/2048/index.html', profile: 'g2048' },
  { id: 'radius', name: 'Radius Raid', desc: '太空射击 · js13k 2016', size: '130 KB', entry: 'games/radius-raid/index.html', orientation: 'landscape', profile: 'radius' },
  { id: 'onoff', name: 'ONOFF', desc: '维度切换平台跳跃 · 25 关', size: '27 KB', entry: 'games/onoff/index.html', orientation: 'landscape', profile: 'onoff' },
  { id: 'norman', name: 'Norman the Necromancer', desc: '俯视角动作 · js13k 2022', size: '28 KB', entry: 'games/norman/index.html', orientation: 'landscape', profile: 'norman' },
  { id: 'holesq', name: 'Black Hole Square', desc: '点触解谜 · js13k 2021', size: '42 KB', entry: 'games/black-hole-square/index.html', profile: 'none' },
  { id: 'spartan', name: 'The Last Spartan', desc: '砍杀生存 · js13k 2020', size: '35 KB', entry: 'games/spartan/index.html', orientation: 'landscape', profile: 'spartan' },
  { id: 'bounce', name: 'Bounce Back', desc: '回旋镖 roguelike · js13k 2019', size: '110 KB', entry: 'games/bounceback/index.html', orientation: 'landscape', profile: 'bounce' },
  { id: 'edge', name: 'Edge Not Found', desc: '无限循环推箱子 · js13k 2020', size: '95 KB', entry: 'games/edge/index.html', orientation: 'portrait', profile: 'edge' },
  { id: 'spacehuggers', name: 'Space Huggers', desc: 'roguelike 平台射击 · js13k 2017', size: '227 KB', entry: 'games/spacehuggers/index.html', orientation: 'landscape', profile: 'spacehuggers' },
  { id: 'golf13k', name: 'Golf 13K', desc: '迷你高尔夫 · js13k', size: '17 KB', entry: 'games/golf13k/index.html', orientation: 'landscape', profile: 'none' },
  { id: 'celestial', name: 'Celestial Lighthouse', desc: '圆形重力放置解谜 · js13k 2021', size: '128 KB', entry: 'games/celestial/index.html', orientation: 'portrait', profile: 'celestial' },
  { id: 'backgammonics', name: 'Backgammonics', desc: '西洋双陆棋 · 对战 AI', size: '672 KB', entry: 'games/backgammonics/index.html', profile: 'none' },
];
let gamesBuilt = false;
let gameStatus = { mc: false };
function ensureGamesPanel() {
  if (gamesBuilt) return;
  gamesBuilt = true;
  const d = document.createElement('div');
  d.className = 'overlay hidden';
  d.id = 'ov-games';
  d.innerHTML = '<div class="games-wrap"><div class="games-head"><button id="games-back" aria-label="返回">‹</button><div class="games-title">离线游戏库</div><span class="games-sub">完全离线 · 无广告</span></div><div class="games-list" id="game-list"></div><p class="games-foot">操作键已按游戏布局在屏幕上；点小白点可显示/隐藏虚拟按键、返回游戏库</p></div>';
  document.body.appendChild(d);
  d.querySelector('#games-back').onclick = closeGames;
}
function openGames() {
  ensureGamesPanel();
  $('#ov-games').classList.remove('hidden');
  renderGames();
  try { if (nativeBridge()) window.MiniBridge.postMessage(JSON.stringify({ action: 'gameStatus' })); } catch {}
}
function closeGames() { const ov = $('#ov-games'); if (ov) ov.classList.add('hidden'); }
window.__gameStatus = s => { try { gameStatus = JSON.parse(s || '{}'); } catch { gameStatus = {}; } renderGames(); };
window.__gameImported = ok => { if (ok) { gameStatus.mc = true; toast('Minecraft HTML 已导入'); } else toast('导入失败，请重试'); renderGames(); };
function renderGames() {
  const list = $('#game-list');
  if (!list) return;
  list.innerHTML = GAMES.map(g => {
    let badge = '', act = '开始';
    return '<div class="game-row" data-gid="' + g.id + '"><div class="game-info"><div class="game-name">' + escHtml(g.name) + (badge ? '<span class="game-badge">' + badge + '</span>' : '') + '</div><div class="game-desc">' + escHtml(g.desc) + '</div></div><span class="game-size">' + escHtml(g.size) + '</span><button class="game-btn">' + act + '</button>' + '</div>';
  }).join('');
  list.querySelectorAll('.game-row').forEach(row => {
    const btn = row.querySelector('.game-btn');
    if (!btn) return;
    btn.onclick = () => {
      const g = GAMES.find(x => x.id === row.dataset.gid);
      if (!g) return;
      if (!nativeBridge()) { toast('请在 App 内打开游戏'); return; }
      window.MiniBridge.postMessage(JSON.stringify({ action: 'openGame', entry: g.entry, title: g.name, orientation: g.orientation || '', gameId: g.id, profile: g.profile || '' }));
    };
  });
}

/* ---------------- 内置图片选择器（多选） ---------------- */
let pickerItems = [];
let pickerSel = new Map();
let pickerRendered = 0;
function pkUpdateFoot() {
  const n = pickerSel.size;
  const add = $('#picker-add'), crop = $('#picker-crop'), ttl = $('#picker-title');
  if (add) { add.disabled = n === 0; add.textContent = n ? ('添加（' + n + '）') : '添加'; }
  if (crop) crop.disabled = n !== 1;
  if (ttl) ttl.textContent = n ? ('选择图片（已选 ' + n + '）') : '选择图片';
}
function pkItemEl(it) {
  const order = [...pickerSel.keys()];
  const b = document.createElement('button');
  const k = String(it.id), on = pickerSel.has(k);
  b.className = 'pk-item' + (on ? ' sel' : '');
  const src = it.thumb || it.uri || '';
  if (src) {
    const im = document.createElement('img');
    im.loading = 'lazy'; im.alt = '';
    let triedFull = false;
    im.onerror = () => { if (!triedFull && it.uri && im.src !== it.uri) { triedFull = true; im.src = it.uri; } else { im.style.display = 'none'; } };
    im.src = src;
    b.appendChild(im);
  } else {
    const sp = document.createElement('span'); sp.className = 'pk-nothumb'; b.appendChild(sp);
  }
  if (on) { const bd = document.createElement('span'); bd.className = 'pk-badge'; bd.textContent = order.indexOf(k) + 1; b.appendChild(bd); }
  b.onclick = () => {
    if (pickerSel.has(k)) pickerSel.delete(k);
    else {
      const room = 9 - state.atts.length;
      if (pickerSel.size >= room) { toast('最多再选 ' + Math.max(room, 0) + ' 张'); return; }
      pickerSel.set(k, it);
    }
    pkRenderGrid(); pkUpdateFoot();
  };
  return b;
}
function pkAppendNew() {
  const grid = $('#picker-grid'); if (!grid) return;
  if (pickerRendered === 0) grid.innerHTML = '';
  while (pickerRendered < pickerItems.length) {
    grid.appendChild(pkItemEl(pickerItems[pickerRendered]));
    pickerRendered++;
  }
}
function pkRenderGrid() {
  const grid = $('#picker-grid'); if (!grid) return;
  grid.innerHTML = '';
  if (!pickerItems.length) { grid.innerHTML = '<div class="empty-state">加载中…</div>'; pickerRendered = 0; return; }
  pickerItems.forEach(it => grid.appendChild(pkItemEl(it)));
  pickerRendered = pickerItems.length;
}
window.__nativeImageList = (payload, done) => {
  try { (JSON.parse(payload || '[]') || []).forEach(it => pickerItems.push(it)); } catch {}
  pkAppendNew();
  if (done && !pickerItems.length) {
    const grid = $('#picker-grid');
    if (grid) {
      grid.innerHTML = '<div class="empty-state">相册为空或照片权限未开启<br><br><button class="btn-primary" id="pk-empty-sys">打开系统选择器</button></div>';
      const b = $('#pk-empty-sys');
      if (b) b.onclick = () => { closePicker(); $('#file-album').click(); };
    }
  }
};
function closePicker() { const ov = $('#ov-picker'); if (ov) ov.classList.add('hidden'); }
function openPicker() {
  closePops();
  if (!nativeBridge()) { $('#file-album').click(); return; }
  pickerItems = []; pickerSel = new Map(); pickerRendered = 0;
  const ov = $('#ov-picker'); ov.classList.remove('hidden');
  const grid = $('#picker-grid'); grid.innerHTML = '<div class="pk-skel"></div>'.repeat(12);
  pkUpdateFoot();
  try { window.MiniBridge.postMessage(JSON.stringify({ action: 'listImages' })); }
  catch { closePicker(); $('#file-album').click(); }
}
function pkFetchFiles(ids) {
  return new Promise(resolve => {
    const got = [];
    let received = 0, settled = false;
    const finish = () => { if (!settled) { settled = true; window.__nativeImageFile = null; resolve(got); } };
    window.__nativeImageFile = payload => {
      received++;
      try { const o = JSON.parse(payload || '{}'); if (o && o.url) got.push({ id: o.id, name: o.name || 'image.jpg', url: o.url }); } catch {}
      if (received >= ids.length) finish();
    };
    setTimeout(finish, 25000);
    try { window.MiniBridge.postMessage(JSON.stringify({ action: 'fetchImages', ids })); } catch { finish(); }
  });
}
async function pkConfirm(crop) {
  const ids = [...pickerSel.keys()].map(x => Number(x));
  if (!ids.length) return;
  closePicker();
  toast('正在读取所选图片…');
  const files = await pkFetchFiles(ids);
  if (!files.length) { toast('图片读取失败，可改用系统选择器'); return; }
  if (crop && files.length === 1) { openCrop(files[0].url, files[0].name); return; }
  let added = 0;
  files.forEach(f => { const before = state.atts.length; addAtt({ type: 'img', src: f.url, name: f.name }); if (state.atts.length > before) added++; });
  if (added) toast('已添加 ' + added + ' 张图片');
}

/* ---------------- 图片裁剪编辑器 ---------------- */
let cropState = null;
function cropOutName() {
  const n = (cropState && cropState.name) || 'image.jpg';
  return n.replace(/\.[^.]+$/, '') + '.jpg';
}
function cropApplyBox() {
  const el = $('#crop-box');
  if (!el || !cropState || !cropState.box) return;
  const b = cropState.box;
  el.style.left = (b.x * 100) + '%';
  el.style.top = (b.y * 100) + '%';
  el.style.width = (b.w * 100) + '%';
  el.style.height = (b.h * 100) + '%';
}
function cropFitAspect() {
  const wrap = $('#crop-wrap');
  if (!wrap || !cropState || !cropState.aspect) return;
  const r = wrap.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const b = cropState.box, asp = cropState.aspect;
  let pw = b.w * r.width, ph = pw / asp;
  if (ph > r.height * .98) { ph = r.height * .98; pw = ph * asp; }
  b.w = pw / r.width; b.h = ph / r.height;
  b.x = Math.min(Math.max(b.x, 0), 1 - b.w);
  b.y = Math.min(Math.max(b.y, 0), 1 - b.h);
}
function cropResetBox() {
  if (!cropState) return;
  cropState.box = { x: .06, y: .06, w: .88, h: .88 };
  cropFitAspect();
  cropApplyBox();
}
function openCrop(url, name, fromCamera) {
  cropState = { url, name: name || 'image.jpg', aspect: 0, box: null, fromCamera: !!fromCamera };
  const ov = $('#ov-crop');
  ov.classList.remove('hidden');
  $$('#crop-aspects button').forEach(x => x.classList.toggle('on', !x.dataset.aspect));
  const img = $('#crop-img');
  img.onload = () => cropResetBox();
  img.src = url;
  if (img.complete && img.naturalWidth) cropResetBox();
}
function closeCrop() { const ov = $('#ov-crop'); if (ov) ov.classList.add('hidden'); cropState = null; }
function cropRotate() {
  if (!cropState) return;
  const img = $('#crop-img');
  const t = new Image();
  t.onload = () => {
    const c = document.createElement('canvas');
    c.width = t.naturalHeight; c.height = t.naturalWidth;
    const ctx = c.getContext('2d');
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(t, -t.naturalWidth / 2, -t.naturalHeight / 2);
    cropState.url = c.toDataURL('image/jpeg', .92);
    img.onload = () => cropResetBox();
    img.src = cropState.url;
  };
  t.src = cropState.url;
}
function cropResultUrl() {
  const img = $('#crop-img'), b = cropState && cropState.box;
  if (!img.naturalWidth || !b) return null;
  const nw = img.naturalWidth, nh = img.naturalHeight;
  const sx = b.x * nw, sy = b.y * nh, sw = Math.max(1, b.w * nw), sh = Math.max(1, b.h * nh);
  const c = document.createElement('canvas');
  c.width = Math.round(sw); c.height = Math.round(sh);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', .9);
}
function bindPickerCrop() {
  const on = (sel, fn) => { const el = $(sel); if (el) el.onclick = fn; };
  on('#picker-close', closePicker);
  on('#picker-all', () => {
    const room = Math.max(0, 9 - state.atts.length);
    pickerSel = new Map(pickerItems.slice(0, room).map(it => [String(it.id), it]));
    pkRenderGrid(); pkUpdateFoot();
  });
  on('#picker-scrim', closePicker);
  on('#picker-add', () => pkConfirm(false));
  on('#picker-crop', () => pkConfirm(true));
  on('#picker-sys', () => { closePicker(); $('#file-album').click(); });
  on('#crop-cancel', closeCrop);
  on('#crop-ok', () => {
    if (!cropState) return;
    const u = cropResultUrl();
    if (u) { addAtt({ type: 'img', src: u, name: cropOutName() }); if (cropState.fromCamera) savePhotoAlbum(u, cropOutName()); toast('已裁剪并添加'); }
    closeCrop();
  });
  on('#crop-skip', () => {
    if (!cropState) return;
    addAtt({ type: 'img', src: cropState.url, name: cropState.name });
    if (cropState.fromCamera) savePhotoAlbum(cropState.url, cropState.name);
    toast('照片已添加');
    closeCrop();
  });
  on('#crop-rotate', cropRotate);
  $$('#crop-aspects button').forEach(b => {
    b.onclick = () => {
      if (!cropState) return;
      $$('#crop-aspects button').forEach(x => x.classList.toggle('on', x === b));
      cropState.aspect = parseFloat(b.dataset.aspect || '0') || 0;
      if (cropState.aspect) cropFitAspect();
      cropApplyBox();
    };
  });
  // 裁剪框拖动/缩放（pointer 事件，触摸+鼠标通用）
  const box = $('#crop-box');
  if (box && !box._cropBound) {
    box._cropBound = true;
    let drag = null;
    const frac = e => {
      const r = $('#crop-wrap').getBoundingClientRect();
      return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
    };
    box.addEventListener('pointerdown', e => {
      if (!cropState || !cropState.box) return;
      const isHandle = e.target && e.target.id === 'crop-handle';
      const f = frac(e);
      drag = { mode: isHandle ? 'resize' : 'move', sx: f.x, sy: f.y, box: { ...cropState.box } };
      try { box.setPointerCapture(e.pointerId); } catch {}
      e.preventDefault();
    });
    box.addEventListener('pointermove', e => {
      if (!drag || !cropState) return;
      const f = frac(e), b = cropState.box, o = drag.box;
      if (drag.mode === 'move') {
        b.x = Math.min(Math.max(o.x + f.x - drag.sx, 0), 1 - o.w);
        b.y = Math.min(Math.max(o.y + f.y - drag.sy, 0), 1 - o.h);
      } else {
        b.w = Math.min(Math.max(o.w + f.x - drag.sx, .08), 1 - o.x);
        b.h = Math.min(Math.max(o.h + f.y - drag.sy, .08), 1 - o.y);
        if (cropState.aspect) cropFitAspect();
      }
      cropApplyBox();
    });
    const end = () => { drag = null; };
    box.addEventListener('pointerup', end);
    box.addEventListener('pointercancel', end);
  }
}
bindPickerCrop();

/* 通话 */
let callStream = null, audioCtx = null, rafId = 0;
async function openCall(videoMode) {
  closePops();
  $('#ov-call').classList.remove('hidden');
  $('#call-video').classList.add('hidden');
  $('#orb').style.visibility = '';
  $('#ca-video').classList.toggle('on-white', !!videoMode);
  try { window.MiniBridge?.postMessage?.(JSON.stringify({ action: 'mediaPerms', for: 'call' })); } catch {}
  await new Promise(r => setTimeout(r, 700));
  try {
    callStream = await navigator.mediaDevices.getUserMedia(videoMode ? { audio: true, video: { facingMode: 'user' } } : { audio: true });
    if (videoMode && callStream && callStream.getVideoTracks().length) {
      const v = $('#call-video');
      v.srcObject = new MediaStream(callStream.getVideoTracks());
      v.classList.remove('hidden');
      $('#orb').style.visibility = 'hidden';
    }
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
    toast('麦克风未授权，通话为本地预览模式');
    $('#call-video').classList.add('hidden');
    $('#orb').style.visibility = '';
    $('#orb').classList.add('speaking');
    $('#orb').style.setProperty('--lvl', '.14');
  }
}
function closeCall() {
  cancelAnimationFrame(rafId);
  callStream?.getTracks().forEach(t => t.stop()); callStream = null;
  audioCtx?.close().catch(() => {}); audioCtx = null;
  $('#orb').classList.remove('speaking');
  $('#orb').style.visibility = '';
  const cv = $('#call-video');
  if (cv) { cv.srcObject = null; cv.classList.add('hidden'); }
  const ca = $('#ca-video'); if (ca) ca.classList.remove('on-white');
  $('#ov-callend').classList.add('hidden');
  $('#ov-call').classList.add('hidden');
}
function toggleMic() {
  if (!callStream) { toast('麦克风未连接'); return; }
  const track = callStream.getAudioTracks()[0];
  track.enabled = !track.enabled;
  uiTone(track.enabled ? 'start' : 'done');
  $('#ca-mic').classList.toggle('off', !track.enabled);
  $('#call-mute').style.color = track.enabled ? '' : 'var(--red)';
  $('#speak-pill').textContent = track.enabled ? '请说话' : '已静音';
}

/* ---------------- 技能与插件 ---------------- */
const PLUG_CATS = ['精选', '办公管理', '金融', '内容创作', '电商', '产品研发', '效率工具', '医疗'];
const PLUGS = [
  ['飞书企业号', '把飞书文档与消息接入豆包，边聊边查', '已使用 10.6万 次', '#2b7fff', '飞', '办公管理', 'plug'],
  ['企业微信', '企业微信助手，快速检索工作消息', '已使用 9.8万 次', '#2fbf71', '企', '办公管理', 'plug'],
  ['任务云盘', '云端任务与文件同步管理', '已使用 8.1万 次', '#19b5c9', '云', '办公管理', 'plug'],
  ['Notion', '连接 Notion 进行资料检索与整理', '已使用 11.9万 次', '#111114', 'N', '办公管理', 'plug'],
  ['TikTok for Business', '跨境广告投放与素材管理', '已使用 7.6万 次', '#fa3e3e', 'T', '电商', 'plug'],
  ['抖音生活服务经营', '门店经营数据与订单助手', '已使用 6.5万 次', '#111114', '抖', '电商', 'plug'],
  ['快递100', '实时查询快递进度与异常处理', '已使用 13.2万 次', '#ff9500', '快', '效率工具', 'plug'],
  ['麦当劳', '门店查询与点餐服务', '已使用 5.9万 次', '#f2b705', '麦', '精选', 'plug'],
  ['手机充值', '话费流量一键充值', '已使用 4.8万 次', '#2b7fff', '充', '金融', 'plug'],
  ['携程旅行', '机票酒店火车票预订助手', '已使用 12.4万 次', '#315efb', '携', '精选', 'plug'],
  ['顺丰同城', '同城跑腿与寄件服务', '已使用 6.1万 次', '#111114', '顺', '效率工具', 'plug'],
  ['UU跑腿', '跑腿代办，一键下单', '已使用 5.2万 次', '#fa3e3e', 'UU', '效率工具', 'plug'],
  ['Word文档处理', '新建文档、批注与格式处理', '已使用 9.3万 次', '#2b5cff', 'W', '办公管理', 'skill'],
  ['PPT生成与美化', '一键生成并美化演示文稿', '已使用 15.7万 次', '#f65e7a', 'P', '办公管理', 'skill'],
  ['讲稿整理', '材料整理与论述框架搭建', '已使用 7.4万 次', '#8e5cf6', '稿', '办公管理', 'skill'],
  ['数据分析', '上传数据自动生成分析报告', '已使用 11.1万 次', '#19b5c9', '数', '金融', 'skill'],
  ['创意技能', '文案、图片与视频创意生成', '已使用 13.9万 次', '#ff9500', '创', '内容创作', 'skill'],
  ['AI应用聚合', '聚合常用 AI 应用一键调用', '已使用 8.8万 次', '#2fbf71', 'AI', '内容创作', 'skill'],
  ['电商商品素材', '生成商品图与营销素材', '已使用 10.2万 次', '#fa3e3e', '电', '电商', 'skill'],
  ['跨境商品本地化', '商品信息多语言本地化处理', '已使用 6.7万 次', '#8e5cf6', '外', '电商', 'skill'],
  ['医学文献解读', '文献速览、翻译与要点提取', '已使用 5.5万 次', '#f65e7a', '医', '医疗', 'skill'],
  ['操作电脑', '远程操作电脑执行重复任务', '已使用 9.9万 次', '#2fbf71', '电', '产品研发', 'skill'],
  ['系统清理助手', '设备清理与优化建议', '已使用 4.6万 次', '#19b5c9', '清', '效率工具', 'skill'],
  ['可视化图表', '把数据变成专业图表', '已使用 7.1万 次', '#2b7fff', '图', '金融', 'skill'],
];
let plugTab = 'plug', plugCat = '精选', plugQuery = '';
const plugState = store.get('plugState', {});
function renderPlugins() {
  const cats = $('#plug-cats');
  cats.innerHTML = '';
  PLUG_CATS.forEach(c => {
    const b = document.createElement('button');
    b.className = 'cat' + (c === plugCat ? ' on' : '');
    b.textContent = c;
    b.onclick = () => { plugCat = c; renderPlugins(); };
    cats.appendChild(b);
  });
  $('#plug-sec-label').textContent = plugCat === '精选' ? '大家都在用' : plugCat;
  const list = $('#plug-list');
  list.innerHTML = '';
  PLUGS.filter(x => x[6] === plugTab && (plugCat === '精选' || x[5] === plugCat || x[5] === '精选') && (!plugQuery || (x[0] + ' ' + x[1]).toLowerCase().includes(plugQuery))).forEach(([name, desc, uses, color, letter]) => {
    const on = !!plugState[name];
    const row = document.createElement('div');
    row.className = 'plug-row';
    row.innerHTML = `<span class="plug-ic" style="background:${color}">${escHtml(letter)}</span>
      <div class="plug-meta"><div class="plug-name"></div><div class="plug-desc"></div><div class="plug-uses">${escHtml(uses)}</div></div>
      <button class="plug-btn ${on ? 'on' : ''}">${on ? '已连接' : (plugTab === 'plug' ? '连接' : '安装')}</button>`;
    row.querySelector('.plug-name').textContent = name;
    row.querySelector('.plug-desc').textContent = desc;
    row.querySelector('.plug-desc').title = desc;
    row.querySelector('.plug-btn').onclick = () => {
      plugState[name] = !plugState[name];
      store.set('plugState', plugState);
      toast(plugState[name] ? `已连接「${name}」` : `已断开「${name}」`);
      renderPlugins();
    };
    list.appendChild(row);
  });
  if (!list.children.length) list.innerHTML = '<div class="empty-state">' + (plugQuery ? '没有找到相关插件' : '该分类暂无插件') + '</div>';
}
function bindPlugins() {
  $$('#plug-tabs button').forEach(b => b.onclick = () => {
    plugTab = b.dataset.pt;
    $$('#plug-tabs button').forEach(x => x.classList.toggle('on', x === b));
    renderPlugins();
  });
  $('#plug-search-btn').onclick = () => {
    const row = $('#plug-searchrow');
    const nowHidden = row.classList.toggle('hidden');
    if (!nowHidden) { const inp = $('#plug-search-input'); if (inp && inp.focus) inp.focus(); }
    else { plugQuery = ''; const inp = $('#plug-search-input'); if (inp) inp.value = ''; renderPlugins(); }
  };
  const psi = $('#plug-search-input');
  if (psi) psi.oninput = () => { plugQuery = psi.value.trim().toLowerCase(); renderPlugins(); };
}

/* ---------------- AI 创作 ---------------- */
const AI_CATS = ['推荐', '视频', 'P图', '萌宠', '宝可梦', '动漫'];
const AI_WORKS = [
  ['linear-gradient(150deg,#f6d365,#fda085)', '小满', '328', '动漫', '夏日动漫风景', 'i-image'],
  ['linear-gradient(150deg,#a18cd1,#fbc2eb)', 'Luna', '517', '动漫', '梦幻少女插画', 'i-sparkle'],
  ['linear-gradient(150deg,#ff5e7a,#ff9a5a)', '阿桔', '164', 'P图', '城市夜景P图', 'i-image'],
  ['linear-gradient(150deg,#43e97b,#38f9d7)', 'momo', '209', '萌宠', '治愈萌宠瞬间', 'i-smile'],
  ['linear-gradient(150deg,#4facfe,#00f2fe)', '晚风', '432', '视频', '短视频封面图', 'i-play'],
  ['linear-gradient(150deg,#fbc2eb,#a6c1ee)', '星野', '286', '宝可梦', '宝可梦风格插画', 'i-star'],
  ['linear-gradient(150deg,#30cfd0,#330867)', 'Kira', '118', '视频', '霓虹人像视频', 'i-video'],
  ['linear-gradient(150deg,#fddb92,#d1fdff)', '团子', '764', '萌宠', '团子表情包', 'i-face'],
  ['linear-gradient(150deg,#9890e3,#b0f3cd)', '白昼', '193', 'P图', '春日清新P图', 'i-camera'],
  ['linear-gradient(150deg,#f6d365,#ffa18e)', '橘子汽水', '541', '宝可梦', '橘子汽水海报', 'i-sparkbox'],
];
let aiCat = '推荐';
let aiChipMode = '';
const AI_CHIP_PREFIX = {
  '生图': '帮我生成一张图片：',
  '做视频': '帮我生成一段视频：',
  '照片动起来': '请让附件照片动起来，',
  '创意扩图': '请对附件图片进行创意扩图，',
};
/* 创作社区真实图片：登录态请求推荐接口，响应形状不固定则深扫图片 URL；失败回落本地示例卡 */
let aiFeedWorks = null, aiFeedTried = false;
function dbxParseAiFeed(j) {
  const out = [], seen = new Set();
  const urlOf = node => {
    const keys = ['image_url', 'img_url', 'cover_url', 'thumb_url', 'origin_url', 'url'];
    for (const k of keys) {
      const v = node[k];
      if (typeof v === 'string' && /^https?:\/\/\S+/.test(v) && /\.(jpe?g|png|webp|gif|avif)(\?|$)/i.test(v)) return v;
    }
    const nested = [node.image_raw, node.image_ori, node.image, node.cover, node.thumb];
    for (const n of nested) {
      if (n && typeof n === 'object') {
        const u = n.url || n.origin_url || n.image_url || '';
        if (u) return u;
        const inner = dbxParseAiFeed._img(n);
        if (inner) return inner;
      }
    }
    return '';
  };
  dbxParseAiFeed._img = node => {
    if (!node || typeof node !== 'object') return '';
    return node.image_raw?.url || node.image_ori?.url || node.image_thumb?.url || '';
  };
  const pick = (node, ks) => {
    for (const k of ks) {
      const v = node[k];
      if (typeof v === 'string' && v.trim()) return v.trim();
      if (v && typeof v === 'object') { const s = v.nickname || v.user_name || v.name || v.title || ''; if (s) return String(s); }
    }
    return '';
  };
  const walk = (node, depth) => {
    if (!node || typeof node !== 'object' || depth > 8 || out.length >= 24) return;
    if (Array.isArray(node)) { node.forEach(x => walk(x, depth + 1)); return; }
    const u = urlOf(node);
    if (u && !seen.has(u)) {
      seen.add(u);
      const likesRaw = node.like_count !== undefined ? node.like_count : (node.likes !== undefined ? node.likes : node.digg_count);
      out.push({
        img: u,
        title: pick(node, ['title', 'name', 'desc', 'description', 'prompt', 'text']),
        author: pick(node, ['author_name', 'nickname', 'author', 'user']) || '豆包创作',
        likes: String(likesRaw === undefined || likesRaw === null ? '' : likesRaw).replace(/\D/g, '') || '0',
      });
    }
    Object.values(node).forEach(v => { if (v && typeof v === 'object') walk(v, depth + 1); });
  };
  walk(j, 0);
  return out;
}
async function dbxFetchAiFeed() {
  if (!hasDirectCookie()) return null;
  const hdr = { 'content-type': 'application/json', accept: 'application/json' };
  const seed = Date.now();
  // 先取 tab_list 拿真实 tab_id（探针确证：{recommend_type} -> data.tab_list[{id,name}]）
  let realTab = '';
  for (const rt of [1, 'AiGenImg']) {
    try {
      const tr = await nativeApi(DBX_UP + '/creativity/community/creation/tab_list', { method: 'POST', headers: hdr, body: JSON.stringify({ recommend_type: rt }) });
      if (tr && tr.status >= 200 && tr.status < 300 && tr.body) {
        const tl = (((JSON.parse(tr.body) || {}).data || {}).tab_list) || [];
        if (Array.isArray(tl) && tl.length && (tl[0].id || tl[0].category_id)) { realTab = String(tl[0].id || tl[0].category_id); break; }
      }
    } catch {}
  }
  // 探针确证请求体字段；recommend_type 枚举值未确证，按候选顺序试到 creation_list 非空为止
  const mk = (rt, tab) => ({ recommend_type: rt, page_index: 1, page_size: 20, cold_start: true, random_seed: seed, tab_id: tab });
  const tries = [mk(1, realTab), mk(1, ''), mk('AiGenImg', realTab), mk(0, realTab), mk(2, realTab), mk('ai_gen_img', realTab)];
  for (const b of tries) {
    try {
      const r = await nativeApi(DBX_UP + '/creativity/community/creation/recommend', {
        method: 'POST', headers: hdr, body: JSON.stringify(b),
      });
      if (r && r.status >= 200 && r.status < 300 && r.body) {
        const j = JSON.parse(r.body);
        const works = dbxParseAiFeed(j);
        if (works.length) return works;
      }
    } catch {}
  }
  return null;
}
function renderAiCreate() {
  if (!aiFeedTried && hasDirectCookie()) {
    aiFeedTried = true;
    dbxFetchAiFeed().then(w => {
      if (w && w.length) { aiFeedWorks = w; if (state.view === 'aicreate') renderAiCreate(); }
    }).catch(() => {});
  }
  const cats = $('#ai-cats');
  cats.innerHTML = '';
  AI_CATS.forEach(c => {
    const b = document.createElement('button');
    b.className = 'cat' + (c === aiCat ? ' on' : '');
    b.textContent = c;
    b.onclick = () => { aiCat = c; renderAiCreate(); };
    cats.appendChild(b);
  });
  const grid = $('#ai-grid');
  grid.innerHTML = '';
  const chips = $('#ai-dock-chips');
  chips.innerHTML = ['生图', '做视频', '照片动起来', '创意扩图'].map(c => `<button class="mchip${c === aiChipMode ? ' on' : ''}" data-aichip="${c}">${c}</button>`).join('');
  $$('[data-aichip]', chips).forEach(b => b.onclick = () => {
    aiChipMode = aiChipMode === b.dataset.aichip ? '' : b.dataset.aichip;
    $$('[data-aichip]', chips).forEach(x => x.classList.toggle('on', x.dataset.aichip === aiChipMode));
    const inp = $('#ai-input');
    inp.placeholder = aiChipMode ? ('描述你想' + aiChipMode + '的内容…') : '描述你想创作的内容...';
    inp.focus();
  });
  const cardList = (aiFeedWorks && aiFeedWorks.length)
    ? aiFeedWorks.map(w => [null, w.author || '豆包创作', w.likes || '0', '推荐', w.title || 'AI 生成作品', 'i-image', w.img])
    : AI_WORKS.filter(w => aiCat === '推荐' || w[3] === aiCat).map(w => [...w, '']);
  cardList.forEach(([grad, author, likes, cat2, title, icon, imgUrl], idx) => {
    const el = document.createElement('button');
    el.className = 'ai-card';
    el.style.animationDelay = (idx * 45) + 'ms';
    el.innerHTML = `<div class="ai-thumb" style="background:${grad || 'linear-gradient(150deg,#5B8CFF,#2E4BE0)'}">${imgUrl ? `<img class="ai-thumb-img" loading="lazy" src="${escHtml(imgUrl)}" alt="" onerror="this.remove()">` : ''}<svg class="ico40"><use href="#${icon || 'i-image'}"/></svg><div class="ai-title"></div></div>
      <div class="ai-card-meta"><span class="a-av" style="background:${grad}">${escHtml(author[0])}</span><span class="a-name"></span><span class="a-like" title="喜欢">♥ ${likes}</span></div>`;
    el.querySelector('.a-name').textContent = author;
    el.querySelector('.ai-title').textContent = title || '';
    el.querySelector('.a-like').onclick = ev => {
      ev.stopPropagation();
      const lab = ev.currentTarget;
      const n = parseInt(lab.textContent.replace(/\D/g, ''), 10) || 0;
      if (lab.classList.toggle('on')) lab.textContent = '♥ ' + (n + 1);
      else lab.textContent = '♥ ' + Math.max(0, n - 1);
    };
    el.onclick = () => {
      const inp = $('#ai-input');
      const isVideo = cat2 === '视频';
      aiChipMode = isVideo ? '做视频' : '生图';
      $$('[data-aichip]', chips).forEach(x => x.classList.toggle('on', x.dataset.aichip === aiChipMode));
      inp.value = (isVideo ? '帮我生成一段视频：' : '帮我生成一张图片：') + (title || '春天里盛开的樱花');
      inp.focus();
    };
    grid.appendChild(el);
  });
  if (!grid.children.length) grid.innerHTML = '<div class="empty-state">该分类暂无作品</div>';
}
function bindAiCreate() {
  const send = () => {
    const v = $('#ai-input').value.trim();
    if (!v) { toast('先描述你想创作的内容'); return; }
    $('#ai-input').value = '';
    let out = v;
    const pre = AI_CHIP_PREFIX[aiChipMode];
    if (pre && !v.startsWith(pre) && !v.startsWith('帮我生成') && !v.startsWith('请让') && !v.startsWith('请对')) out = pre + v;
    if ((aiChipMode === '照片动起来' || aiChipMode === '创意扩图') && !state.atts.length)
      toast('建议点 + 附上参考图片，效果更好');
    switchView('chat');
    const inp = $('#input');
    inp.value = out; autoGrow();
    if (!replying) sendMsg(); else toast('上一条还在回复中，稍后再试');
  };
  $('#ai-input').onkeydown = e => { if (e.key === 'Enter') send(); };
  $('#ai-plus').onclick = openPicker;
  $('#ai-cam').onclick = openCamera;
  $('#ai-mic').onclick = () => startSpeechInput($('#ai-input'));
  $('#ai-dots').onclick = e => showPopMenu(e.currentTarget, [
    { icon: 'i-chip', label: '选择模型', fn: () => openModelSheet() },
    { icon: 'i-history', label: '在对话中继续', fn: () => switchView('chat') },
  ]);
}

/* ---------------- 定时任务 / 资料库 / 项目 ---------------- */
const taskList = [];
const TASK_RECS = [
  ['通勤路况提醒', '工作日每天出发前推送通勤路况'],
  ['竞品动态监测', '实时监测竞品动态并汇总推送'],
  ['股价波动提醒', '定期分析自选股波动成因'],
  ['每日新闻速递', '每天早上汇总重要新闻动态'],
  ['学点新知识', '每天推送一个实用小知识'],
];
function renderTasks() {
  const box = $('#task-scroll');
  if (!box) return;
  let html = '';
  if (taskList.length) {
    html += '<div class="sec-title">已安排的任务</div>';
    html += taskList.map((t, i) => `<div class="plug-row"><span class="plug-ic" style="background:#8e5cf6"><svg class="ico20"><use href="#i-clock"/></svg></span><div class="plug-meta"><div class="plug-name">${escHtml(t.text)}</div><div class="plug-desc">${escHtml(t.time)} \u00b7 \u6267\u884c\u4e2d</div></div><button class="task-del" data-task-del="${i}" title="\u5220\u9664"><svg class="ico16"><use href="#i-trash"/></svg></button></div>`).join('');
  }
  html += '<div class="sec-title">\u4e3a\u4f60\u63a8\u8350</div>';
  html += TASK_RECS.map((r, i) => `<div class="plug-row"><span class="plug-ic" style="background:#2b7fff"><svg class="ico20"><use href="#i-clock"/></svg></span><div class="plug-meta"><div class="plug-name">${escHtml(r[0])}</div><div class="plug-desc">${escHtml(r[1])}</div></div><button class="task-add" data-task-rec="${i}" title="\u6dfb\u52a0"><svg class="ico16"><use href="#i-plus"/></svg></button></div>`).join('');
  box.innerHTML = html;
  box.querySelectorAll('[data-task-rec]').forEach(b => b.onclick = () => {
    const r = TASK_RECS[+b.dataset.taskRec];
    taskList.unshift({ text: r[0], time: r[1] });
    renderTasks();
    toast('\u5b9a\u65f6\u4efb\u52a1\u5df2\u6dfb\u52a0');
  });
  box.querySelectorAll('[data-task-del]').forEach(b => b.onclick = () => {
    taskList.splice(+b.dataset.taskDel, 1);
    renderTasks();
  });
}
function bindTasks() {
  const add = () => {
    const inp = $('#task-input');
    const v = inp.value.trim();
    if (!v) { toast('\u8bf7\u8f93\u5165\u4efb\u52a1\u5185\u5bb9'); return; }
    inp.value = '';
    taskList.unshift({ text: v, time: '\u81ea\u5b9a\u4e49\u65f6\u95f4' });
    renderTasks();
    toast('\u5b9a\u65f6\u4efb\u52a1\u5df2\u521b\u5efa\uff08\u6f14\u793a\uff09');
  };
  $('#task-input').onkeydown = e => { if (e.key === 'Enter') add(); };
  $('#task-plus').onclick = add;
  $('#task-cam').onclick = openCamera;
  $('#task-mic').onclick = () => toast('\u8bed\u97f3\u8f93\u5165\uff08\u6f14\u793a\uff09');
  $('#task-menu-btn').onclick = toggleDrawer;
}

/* 资料库（按录屏：最近/我的/收藏页签，右上 \u00b7\u00b7\u00b7 菜单，空状态） */
const LIB_DOC_META = {
  doc:    { name: '\u65b0\u5efa\u6587\u6863',     label: '\u6587\u6863',   icon: 'i-docplus' },
  ppt:    { name: '\u65b0\u5efa PPT',     label: 'PPT',    icon: 'i-file' },
  sheet:  { name: '\u65b0\u5efa\u591a\u7ef4\u8868\u683c', label: '\u591a\u7ef4\u8868\u683c', icon: 'i-grid' },
  table:  { name: '\u65b0\u5efa\u8868\u683c',     label: '\u8868\u683c',   icon: 'i-doc' },
  folder: { name: '\u65b0\u5efa\u6587\u4ef6\u5939',   label: '\u6587\u4ef6\u5939', icon: 'i-folder' },
  image:  { name: '\u4e0a\u4f20\u56fe\u7247',     label: '\u56fe\u7247',   icon: 'i-image' },
  file:   { name: '\u4e0a\u4f20\u6587\u4ef6',     label: '\u6587\u4ef6',   icon: 'i-sendup' },
};
let libDocs = [];
let libTab = 'fav';
let libViewMode = 'list';
let libFilter = '\u5168\u90e8';
function renderLibrary() {
  const box = $('#lib-list');
  if (!box) return;
  const q = ($('#lib-search-input')?.value || '').trim();
  const docs = libDocs.filter(d =>
    (libTab === 'fav' ? d.fav : true) &&
    (libFilter === '\u5168\u90e8' || (LIB_DOC_META[d.type] || {}).label === libFilter) &&
    (!q || d.name.includes(q))
  );
  box.classList.toggle('lib-grid', libViewMode === 'grid');
  box.innerHTML = '';
  if (!docs.length) {
    box.innerHTML = `<div class="empty-state"><svg class="ico40 dim"><use href="#i-folder"/></svg><p>${libTab === 'fav' ? '\u6682\u65e0\u6536\u85cf' : '\u6682\u65e0\u5185\u5bb9'}</p></div>`;
    return;
  }
  for (const d of docs) {
    const meta = LIB_DOC_META[d.type] || LIB_DOC_META.doc;
    const row = document.createElement('div');
    row.className = 'plug-row';
    row.innerHTML = `<span class="lib-row-ic"><svg class="ico24"><use href="#${meta.icon}"/></svg></span><div class="plug-meta"><div class="plug-name"></div><div class="plug-desc">${escHtml(d.time)}</div></div><button class="lib-star${d.fav ? ' on' : ''}" title="\u6536\u85cf"><svg class="ico18"><use href="#i-star2"/></svg></button>`;
    row.querySelector('.plug-name').textContent = d.name;
    row.onclick = () => toast('\u6253\u5f00\uff1a' + d.name + '\uff08\u6f14\u793a\uff09');
    row.querySelector('.lib-star').onclick = e => { e.stopPropagation(); d.fav = !d.fav; renderLibrary(); };
    box.appendChild(row);
  }
}
function libCreateDoc(type) {
  const meta = LIB_DOC_META[type];
  libDocs.unshift({ name: meta.name, type, time: '\u521a\u521a\u521b\u5efa', fav: false });
  if (libTab === 'fav') { libTab = 'mine'; $$('#lib-tabs button').forEach(x => x.classList.toggle('on', x.dataset.lt === 'mine')); }
  renderLibrary();
  toast('\u5df2\u521b\u5efa' + meta.name + '\uff08\u6f14\u793a\uff09');
}
function bindLibrary() {
  $$('#lib-tabs button').forEach(b => b.onclick = () => {
    libTab = b.dataset.lt;
    $$('#lib-tabs button').forEach(x => x.classList.toggle('on', x === b));
    renderLibrary();
  });
  $('#lib-menu-btn').onclick = toggleDrawer;
  $('#lib-search-btn').onclick = () => {
    const r = $('#lib-searchrow');
    r.classList.toggle('hidden');
    if (!r.classList.contains('hidden')) $('#lib-search-input').focus();
  };
  $('#lib-search-input').oninput = renderLibrary;
  const menu = $('#lib-menu');
  const syncChecks = () => {
    $('#lib-check-list')?.classList.toggle('hidden', libViewMode !== 'list');
    $('#lib-check-grid')?.classList.toggle('hidden', libViewMode !== 'grid');
  };
  $('#lib-more-btn').onclick = e => { e.stopPropagation(); syncChecks(); menu.classList.toggle('hidden'); };
  document.addEventListener('pointerdown', e => {
    if (!menu.classList.contains('hidden') && !e.target.closest('#lib-menu') && !e.target.closest('#lib-more-btn')) menu.classList.add('hidden');
  });
  menu.querySelectorAll('[data-libact]').forEach(b => b.onclick = () => {
    const act = b.dataset.libact;
    if (act.startsWith('new-')) libCreateDoc(act.slice(4));
    else if (act === 'up-img') { openPicker(); toast('图片将加入对话附件'); }
    else if (act === 'up-file') libCreateDoc('file');
    else if (act === 'view-list') { libViewMode = 'list'; syncChecks(); renderLibrary(); return; }
    else if (act === 'view-grid') { libViewMode = 'grid'; syncChecks(); renderLibrary(); return; }
    else if (act === 'filter') { $('#lib-filterrow').classList.toggle('hidden'); return; }
    menu.classList.add('hidden');
  });
  const fr = $('#lib-filterrow');
  fr.innerHTML = ['\u5168\u90e8','\u6587\u6863','PPT','\u591a\u7ef4\u8868\u683c','\u8868\u683c','\u56fe\u7247','\u6587\u4ef6','\u6587\u4ef6\u5939'].map(x => `<button data-libf="${x}" class="${x === libFilter ? 'on' : ''}">${x}</button>`).join('');
  fr.querySelectorAll('[data-libf]').forEach(b => b.onclick = () => {
    libFilter = b.dataset.libf;
    fr.querySelectorAll('[data-libf]').forEach(x => x.classList.toggle('on', x === b));
    renderLibrary();
  });
}

const PROJS = [];
function renderProjects() {
  const box = $('#proj-list');
  if (!box) return;
  box.innerHTML = '';
  if (!PROJS.length) {
    box.innerHTML = `<div class="empty-state"><svg class="ico40 dim"><use href="#i-folder"/></svg><p>暂无内容</p></div>`;
    return;
  }
  PROJS.forEach(([name, desc]) => {
    const row = document.createElement('button');
    row.className = 'plug-row';
    row.innerHTML = `<span class="plug-ic" style="background:#19b5c9"><svg class="ico20"><use href="#i-briefcase"/></svg></span>
      <div class="plug-meta"><div class="plug-name"></div><div class="plug-desc">${escHtml(desc)}</div></div>`;
    row.querySelector('.plug-name').textContent = name;
    row.onclick = () => { switchView('home'); setHomeMode('work'); toast('已打开项目：' + name); };
    box.appendChild(row);
  });
  const addB = document.createElement('button');
  addB.className = 'blue-cta';
  addB.textContent = '新建项目';
  addB.onclick = () => { PROJS.unshift(['新建项目 ' + PROJS.length, '刚刚创建的项目，点击进入工作台']); renderProjects(); toast('项目已创建'); };
  box.appendChild(addB);
}
function bindProjects() {
  $('#proj-add').onclick = () => {
    PROJS.unshift(['新建项目 ' + PROJS.length, '刚刚创建的项目，点击进入工作台']);
    renderProjects();
    toast('项目已创建');
  };
  $('#proj-menu-btn').onclick = toggleDrawer;
}

/* ---------------- 隐藏浏览器（Via 风格） ---------------- */
function normalizeUrl(raw) {
  const str = String(raw || '').trim();
  if (!str) return null;
  if (/^https?:\/\//i.test(str)) return str;
  if (/^[\w-]+(\.[\w-]+)+/.test(str)) return 'https://' + str;
  if (str === 'localhost' || /^localhost:/.test(str)) return 'http://' + str;
  return 'https://www.bing.com/search?q=' + encodeURIComponent(str);
}
function openExternal(url) {
  const u = url || (viaActiveTab() && viaActiveTab().url);
  if (!u) { toast('当前没有打开的页面'); return; }
  if (window.MiniBridge && window.MiniBridge.postMessage) { window.MiniBridge.postMessage(JSON.stringify({ action: 'openBrowser', url: u })); return; }
  if (isNative()) {
    try { Neutralino.window.create(u, { width: 1120, height: 800, title: '豆包', enableInspector: false }); return; } catch {}
  }
  window.open(u, '_blank', 'noopener');
}

const VIA_HOME = [
  ['豆', '豆包', 'https://www.doubao.com/chat/', '#2e6ae0'],
  ['百', '百度', 'https://www.baidu.com/', '#315efb'],
  ['B', 'Bing', 'https://www.bing.com/', '#0c8a7d'],
  ['G', 'GitHub', 'https://github.com/', '#24292e'],
  ['哔', '哔哩哔哩', 'https://www.bilibili.com/', '#fb7299'],
  ['知', '知乎', 'https://www.zhihu.com/', '#0066ff'],
  ['▶', 'YouTube', 'https://www.youtube.com/', '#ff0000'],
  ['微', '微博', 'https://weibo.com/', '#e6162d'],
];
let viaReturnView = 'settings';
let viaPanelMode = 'normal';
function mkViaTab(incog) {
  return { id: 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), url: '', title: '新标签页', stack: [], idx: -1, incog: !!incog, frame: null, blocked: false };
}
let via = store.get('viaState', null);
if (!via || !Array.isArray(via.tabs) || !via.tabs.length) {
  via = { tabs: [mkViaTab(false)], active: 0, night: false, desktop: false };
}
let viaBookmarks = store.get('viaBookmarks', VIA_HOME.map(([, n, u]) => ({ name: n, url: u })));
const saveVia = () => store.set('viaState', { night: via.night, desktop: via.desktop, tabs: via.tabs.map(t => ({ id: t.id, url: t.url, title: t.title, incog: t.incog })), active: via.active });
const viaActiveTab = () => via.tabs[viaRole()] || via.tabs[0];
function viaRole() { return Math.min(via.active, via.tabs.length - 1); }

function viaEnsureFrame(tab) {
  if (tab.frame) return tab.frame;
  const f = document.createElement('iframe');
  f.setAttribute('referrerpolicy', 'no-referrer');
  f.setAttribute('allow', 'microphone; camera; clipboard-write; fullscreen');
  tab.frame = f;
  $('#via-stage').appendChild(f);
  f.onload = () => {
    try { if (f.contentDocument && f.contentDocument.title) tab.title = f.contentDocument.title; } catch {}
    if (viaActiveTab() === tab) {
      $('#via-spin')?.classList.add('hidden'); $('#via-status-text').textContent = '已加载 · ' + viaHost(tab.url);
      renderViaState();
    }
    // 检测 X-Frame-Options 空白拦截（同源可读的空白页）
    setTimeout(() => {
      try {
        const d = f.contentDocument;
        const empty = d && (!d.head || d.head.childNodes.length === 0) && (!d.body || d.body.childNodes.length === 0);
        tab.blocked = !!empty;
        if (empty && viaActiveTab() === tab && tab.url) { $('#via-blank').classList.remove('hidden'); $('#via-spin')?.classList.add('hidden'); }
      } catch {}
    }, 1600);
  };
  return f;
}
const viaHost = u => { try { return new URL(u).host; } catch { return u || ''; } };

function viaNavigate(raw, opts = {}) {
  const url = normalizeUrl(raw);
  if (!url) { viaGoHome(); return; }
  const tab = opts.tab || viaActiveTab();
  tab.url = url;
  tab.title = viaHost(url);
  tab.blocked = false;
  $('#via-blank').classList.add('hidden');
  const f = viaEnsureFrame(tab);
  f.src = url;
  $('#via-input').value = url;
  $('#via-spin')?.classList.remove('hidden'); $('#via-status-text').textContent = '加载中… ' + viaHost(url);
  if (!opts.fromStack) {
    tab.stack = tab.stack.slice(0, tab.idx + 1);
    tab.stack.push(url);
    tab.idx = tab.stack.length - 1;
  }
  if (!tab.incog && !opts.fromStack) {
    state.history = [{ url, host: viaHost(url), ts: Date.now() }, ...state.history.filter(h => h.url !== url)].slice(0, 60);
    store.set('history', state.history);
  }
  renderViaState();
  saveVia();
}
function viaGoHome() {
  $('#via-spin')?.classList.add('hidden');
  const tab = viaActiveTab();
  tab.url = '';
  $('#via-input').value = '';
  renderViaState();
  saveVia();
}
function viaShowTab(tab) {
  via.tabs.forEach(t => { if (t.frame) t.frame.classList.toggle('hidden', t !== tab); });
  $('#via-home').classList.toggle('hidden', !!tab.url);
  $('#via-blank').classList.toggle('hidden', !(tab.blocked && tab.url));
  $('#via-input').value = tab.url || '';
  renderViaState();
}
function viaBack() { const t = viaActiveTab(); if (t.idx > 0) { t.idx--; viaNavigate(t.stack[t.idx], { fromStack: true }); } }
function viaFwd() { const t = viaActiveTab(); if (t.idx < t.stack.length - 1) { t.idx++; viaNavigate(t.stack[t.idx], { fromStack: true }); } }
function viaReload() { const t = viaActiveTab(); if (t.url && t.frame) t.frame.src = t.url; }
function renderViaState() {
  const tab = viaActiveTab();
  $('#via-tabnum').textContent = via.tabs.length;
  $('#via-incog').classList.toggle('on', !!tab.incog);
  const bm = viaBookmarks.some(b => b.url === tab.url);
  const star = $('#via-star');
  if (star) star.classList.toggle('on', bm);
  const tags = [];
  if (tab.incog) tags.push('无痕');
  if (via.night) tags.push('夜间');
  if (via.desktop) tags.push('电脑模式');
  $('#via-mode-tags').innerHTML = tags.map(t => `<span class="mt">${t}</span>`).join('');
  // 夜间过滤
  via.tabs.forEach(t => { if (t.frame) t.frame.style.filter = via.night ? 'invert(1) hue-rotate(180deg)' : ''; });
}
function viaNewTab(incog, url) {
  const tab = mkViaTab(incog);
  via.tabs.push(tab);
  via.active = via.tabs.length - 1;
  if (url) viaNavigate(url, { tab });
  else { viaShowTab(tab); $('#via-home-input')?.focus(); }
  saveVia();
  return tab;
}
function viaCloseTab(tab) {
  const i = via.tabs.indexOf(tab);
  if (i < 0) return;
  if (tab.frame) tab.frame.remove();
  via.tabs.splice(i, 1);
  if (!via.tabs.length) via.tabs.push(mkViaTab(false));
  via.active = Math.min(i, via.tabs.length - 1);
  viaShowTab(viaActiveTab());
  saveVia();
}
function openVia(url, returnView) {
  if (window.MiniBridge && window.MiniBridge.postMessage) { window.MiniBridge.postMessage(JSON.stringify({ action: 'openBrowser', url: url || '' })); return; }
  if (state.view !== 'via') viaReturnView = returnView || state.view || 'settings';
  switchView('via');
  if (url) viaNavigate(url);
  else viaShowTab(viaActiveTab());
}
function viaOnShow() {
  viaShowTab(viaActiveTab());
}
function viaToggleBookmark() {
  const tab = viaActiveTab();
  if (!tab.url) { toast('当前是主页，没有可收藏的页面'); return; }
  const i = viaBookmarks.findIndex(b => b.url === tab.url);
  if (i >= 0) { viaBookmarks.splice(i, 1); toast('已取消收藏'); }
  else { viaBookmarks.push({ name: tab.title || viaHost(tab.url), url: tab.url }); toast('已加入书签'); }
  store.set('viaBookmarks', viaBookmarks);
  renderViaState();
}
function viaOpenPanel(kind) {
  const card = $('#via-panel-card');
  const panel = $('#via-panel');
  const tab = viaActiveTab();
  if (kind === 'menu') {
    const act = (id, icon, label, on) => `<button class="vp-act ${on ? 'on' : ''}" data-via-act="${id}"><span class="vp-ic"><svg class="ico20"><use href="#i-${icon}"/></svg></span>${label}</button>`;
    card.innerHTML = `<div class="vp-title">Via 浏览器</div><div class="vp-grid">
      ${act('newtab', 'plus', '新标签页')}
      ${act('bookmarks', 'star', '书签')}
      ${act('history', 'history', '历史')}
      ${act('incognitab', 'incog', '无痕标签页', tab.incog)}
      ${act('desktop', 'desktop', '电脑模式', via.desktop)}
      ${act('night', 'moon', '夜间模式', via.night)}
      ${act('find', 'find', '查找页面')}
      ${act('script', 'code', '运行同步脚本')}
      ${act('share', 'share', '分享链接')}
      ${act('ext', 'ext', '系统浏览器打开')}
      ${act('reload', 'refresh', '刷新')}
      ${act('close', 'x', '关闭浏览器')}
    </div>`;
  } else if (kind === 'tabs') {
    const tabs = via.tabs.filter(t => viaPanelMode === 'incog' ? t.incog : !t.incog);
    card.innerHTML = `<div class="vp-title">标签页（${via.tabs.length}）</div>
      <div class="vp-seg"><button data-vp-mode="normal" class="${viaPanelMode === 'normal' ? 'on' : ''}">普通</button><button data-vp-mode="incog" class="${viaPanelMode === 'incog' ? 'on' : ''}">无痕</button></div>
      <div class="via-tabs-grid">${tabs.map(t => `
        <button class="via-tab-card ${t === tab ? 'on' : ''}" data-vp-tab="${t.id}">
          <span class="via-tab-thumb"><span class="t-ic" style="background:${t.incog ? '#8e5cf6' : '#2b7fff'}">${escHtml((t.title || '?')[0])}</span>
          <span class="via-tab-close" data-vp-close="${t.id}"><svg class="ico14"><use href="#i-x"/></svg></span></span>
          <span class="via-tab-meta" style="display:block">${escHtml(t.title || '新标签页')}<small>${escHtml(t.url ? viaHost(t.url) : '主页')}</small></span>
        </button>`).join('') || '<div class="empty-state" style="grid-column:1/-1">没有无痕标签页</div>'}
      </div>
      <button class="via-newtab" data-via-act="newtab"><svg class="ico16"><use href="#i-plus"/></svg> 新建${viaPanelMode === 'incog' ? '无痕' : ''}标签页</button>`;
  } else if (kind === 'bookmarks') {
    card.innerHTML = `<div class="vp-title">我的书签</div>` +
      (viaBookmarks.length ? viaBookmarks.map((b, i) => `
        <div class="vp-list-row"><span class="plug-ic" style="background:#2b7fff;width:36px;height:36px;font-size:15px">${escHtml((b.name || '?')[0])}</span>
          <button class="vp-meta" data-vp-bm="${escHtml(b.url)}" style="text-align:left"><span>${escHtml(b.name)}</span><small>${escHtml(b.url)}</small></button>
          <button class="icon-btn" data-vp-delbm="${i}" title="删除"><svg class="ico16"><use href="#i-trash"/></svg></button></div>`).join('')
        : '<div class="empty-state">暂无书签，点地址栏星标添加</div>');
  } else if (kind === 'history') {
    card.innerHTML = `<div class="vp-title">浏览历史</div>` +
      (state.history.length ? state.history.map((h, i) => `
        <div class="vp-list-row"><span class="plug-ic" style="background:#48484e;width:36px;height:36px;font-size:15px">${escHtml((h.host || '?')[0])}</span>
          <button class="vp-meta" data-vp-hist="${escHtml(h.url)}" style="text-align:left"><span>${escHtml(h.host)}</span><small>${escHtml(h.url)}</small></button>
          <button class="icon-btn" data-vp-delhist="${i}" title="删除"><svg class="ico16"><use href="#i-x"/></svg></button></div>`).join('')
        : '<div class="empty-state">暂无浏览记录（无痕标签页不会被记录）</div>') +
      (state.history.length ? `<button class="danger-btn" data-via-act="clearhist" style="margin-top:12px">清空全部历史</button>` : '');
  }
  panel.classList.remove('hidden');
}
function viaClosePanel() { $('#via-panel').classList.add('hidden'); }
function viaFind(dir) {
  const tab = viaActiveTab();
  const q = $('#via-find-input').value;
  if (!q || !tab.frame) return;
  try {
    const found = tab.frame.contentWindow.find(q, false, dir < 0, true, false, false, false);
    if (!found) toast('未找到或页面禁止查找（跨域限制）');
  } catch { toast('该页面禁止内嵌查找（跨域限制）'); }
}
function viaInit() {
  // 主页快捷方式
  const grid = $('#via-home-grid');
  grid.innerHTML = '';
  VIA_HOME.forEach(([letter, name, url, color]) => {
    const b = document.createElement('button');
    b.className = 'via-shortcut';
    b.innerHTML = `<span class="vs-ic" style="background:${color}">${letter}</span><span></span>`;
    b.lastElementChild.textContent = name;
    b.onclick = () => viaNavigate(url);
    grid.appendChild(b);
  });
  const homeGo = () => { const v = $('#via-home-input').value; viaNavigate(v); $('#via-home-input').value = ''; };
  $('#via-home-go').onclick = homeGo;
  $('#via-home-input').onkeydown = e => { if (e.key === 'Enter') homeGo(); };

  $('#via-back').onclick = viaBack;
  $('#via-fwd').onclick = viaFwd;
  $('#via-reload').onclick = viaReload;
  $('#via-go').onclick = () => viaNavigate($('#via-input').value);
  $('#via-input').onkeydown = e => { if (e.key === 'Enter') viaNavigate($('#via-input').value); };
  $('#via-star').onclick = viaToggleBookmark;
  $('#via-tabs-btn').onclick = () => viaOpenPanel('tabs');
  $('#via-incog').onclick = () => { viaNewTab(true); toast('已开启无痕标签页（不保存历史）'); };
  $('#via-menu-btn').onclick = () => viaOpenPanel('menu');
  $('#via-close').onclick = () => { viaClosePanel(); switchView(viaReturnView === 'via' ? 'settings' : viaReturnView); };
  $('#via-retry').onclick = () => { $('#via-blank').classList.add('hidden'); viaReload(); };
  $('#via-open-ext').onclick = () => openExternal();
  $('#via-find-input').onkeydown = e => { if (e.key === 'Enter') viaFind(e.shiftKey ? -1 : 1); };
  $('#via-find-next').onclick = () => viaFind(1);
  $('#via-find-prev').onclick = () => viaFind(-1);
  $('#via-find-close').onclick = () => $('#via-findbar').classList.add('hidden');
  $('#via-panel').addEventListener('click', e => { if (e.target === e.currentTarget) viaClosePanel(); });

  $('#via-panel-card').addEventListener('click', e => {
    const modeBtn = e.target.closest('[data-vp-mode]');
    if (modeBtn) { viaPanelMode = modeBtn.dataset.vpMode; viaOpenPanel('tabs'); return; }
    const closeBtn = e.target.closest('[data-vp-close]');
    if (closeBtn) { e.stopPropagation(); const t = via.tabs.find(x => x.id === closeBtn.dataset.vpClose); if (t) viaCloseTab(t); viaOpenPanel('tabs'); return; }
    const tabBtn = e.target.closest('[data-vp-tab]');
    if (tabBtn) {
      const idx = via.tabs.findIndex(x => x.id === tabBtn.dataset.vpTab);
      if (idx >= 0) { via.active = idx; viaShowTab(viaActiveTab()); }
      viaClosePanel(); return;
    }
    const bmBtn = e.target.closest('[data-vp-bm]');
    if (bmBtn) { viaNavigate(bmBtn.dataset.vpBm); viaClosePanel(); return; }
    const delBm = e.target.closest('[data-vp-delbm]');
    if (delBm) { viaBookmarks.splice(+delBm.dataset.vpDelbm, 1); store.set('viaBookmarks', viaBookmarks); renderViaState(); viaOpenPanel('bookmarks'); return; }
    const histBtn = e.target.closest('[data-vp-hist]');
    if (histBtn) { viaNavigate(histBtn.dataset.vpHist); viaClosePanel(); return; }
    const delHist = e.target.closest('[data-vp-delhist]');
    if (delHist) { state.history.splice(+delHist.dataset.vpDelhist, 1); store.set('history', state.history); viaOpenPanel('history'); return; }

    const actBtn = e.target.closest('[data-via-act]');
    if (!actBtn) return;
    const act = actBtn.dataset.viaAct;
    const tab = viaActiveTab();
    if (act === 'newtab') { viaClosePanel(); viaNewTab(viaPanelMode === 'incog'); }
    else if (act === 'bookmarks') viaOpenPanel('bookmarks');
    else if (act === 'history') viaOpenPanel('history');
    else if (act === 'incognitab') { viaClosePanel(); viaNewTab(true); toast('已开启无痕标签页'); }
    else if (act === 'desktop') { via.desktop = !via.desktop; saveVia(); renderViaState(); viaOpenPanel('menu'); toast(via.desktop ? '电脑模式已开（内嵌页面 UA 不可更改，仅记录偏好）' : '电脑模式已关闭'); }
    else if (act === 'night') { via.night = !via.night; saveVia(); renderViaState(); viaOpenPanel('menu'); }
    else if (act === 'find') { viaClosePanel(); $('#via-findbar').classList.remove('hidden'); $('#via-find-input').focus(); }
    else if (act === 'script') {
      viaClosePanel();
      if (!tab.url || !/doubao\.com/.test(tab.url)) { toast('同步脚本需在 doubao.com 页面运行'); return; }
      try { tab.frame.contentWindow.eval(SYNC_SNIPPET); toast('同步脚本已注入'); }
      catch { toast('内嵌页面跨域无法执行脚本：请在系统浏览器打开 doubao.com 运行，或使用扫码登录'); }
    }
    else if (act === 'share') { if (tab.url) { copyText(tab.url); toast('链接已复制'); } else toast('当前没有页面可分享'); }
    else if (act === 'ext') { viaClosePanel(); openExternal(); }
    else if (act === 'reload') { viaClosePanel(); viaReload(); }
    else if (act === 'clearhist') { state.history = []; store.set('history', []); viaOpenPanel('history'); toast('历史已清空'); }
    else if (act === 'close') { viaClosePanel(); switchView(viaReturnView === 'via' ? 'settings' : viaReturnView); }
  });

  document.addEventListener('keydown', e => {
    if (state.view !== 'via') return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); $('#via-findbar').classList.remove('hidden'); $('#via-find-input').focus(); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 't') { e.preventDefault(); viaNewTab(false); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'w') { e.preventDefault(); viaCloseTab(viaActiveTab()); }
  });
  renderViaState();
}

/* ---------------- 设置（手机单栏推页，顺序对齐原版录屏） ---------------- */
let setStack = [];
const FALSE_SW = ['clipRead', 'minorMode', 'compliance', 'personalRec'];
const effSw = k => { const v = state.settings.sw[k]; return v !== undefined ? !!v : !FALSE_SW.includes(k); };
const swOn = effSw;
function setSw(k, v) { state.settings.sw[k] = v; saveSettings(); }

function ri(icon, cls) { return `<span class="ri ${cls || 'ri-b1'}"><svg><use href="#i-${icon}"/></svg></span>`; }
function sRow(o) {
  const val = typeof o.val === 'function' ? o.val() : o.val;
  let right;
  if (o.sw) right = `<button class="switch ${effSw(o.sw) ? 'on' : ''}" data-sw="${o.sw}" aria-label="${escHtml(o.label)}"></button>`;
  else {
    right = `${val != null && val !== '' ? `<span class="s-val">${escHtml(String(val))}${o.dot ? ' <span class="dot"></span>' : ''}</span>` : ''}${o.noChev ? '' : '<svg class="ico16 chev"><use href="#i-chev-r"/></svg>'}`;
  }
  return `<div class="s-row ${o.plain ? 'plain' : ''} ${o.danger ? 'danger' : ''}" role="button" ${o.nav ? `data-nav="${o.nav}"` : ''} ${o.act ? `data-act="${o.act}"` : ''}>${o.icon || ''}<span class="s-label">${escHtml(o.label)}${o.sub ? `<small>${escHtml(o.sub)}</small>` : ''}</span>${right}</div>`;
}
const card = inner => `<div class="set-card">${inner}</div>`;
function setHead(title, right, backHome) {
  return `<div class="set-head"><button class="icon-btn" ${backHome ? 'data-act="sethome"' : 'data-setback'}><svg class="ico20"><use href="#i-chev-l"/></svg></button><h2>${escHtml(title)}</h2><div class="head-r">${right || ''}</div></div>`;
}
function applyFontScale() {
  const z = [0.92, 1, 1.08][state.settings.fontScale] || 1;
  ['#view-home', '#view-chat'].forEach(sel => { const el = $(sel); if (el) el.style.zoom = z; });
}

/* 选择模型弹层（对话页点头像标题 / AI 创作菜单） */
function renderModelRows() {
  const names = ['自动', '快速', '专家', '豆包 2.1 Pro', '豆包 2.2 Turbo', '豆包 2.1 Lite', 'DeepSeek V4.1 Flash', 'Kimi K3.2 Flash', 'Kimi K3.1 Pro 高速', 'Kimi K3.1 Pro', 'Qwen 4 Max', 'GLM 5.4', 'DeepSeek V4 Pro', 'Kimi K3', 'GLM 5.3', 'GLM 5.3 Flash', 'Qwen 3.8 Max', 'Qwen 3.8 Flash', 'MiniMax M4', 'MiniMax M4 高速', 'MiMo V2.6 Pro', 'MiMo V2.6 Flash', 'Step 5'];
  const cur = state.settings.defModelWork || '';
  $('#model-rows').innerHTML = names.map(n => `<button class="s-row plain" data-model-pick="${escHtml(n)}">${ri('chip', 'ri-pu')}<span class="s-label">${escHtml(n)}</span>${n === cur ? '<svg class="ico18" style="color:var(--blue)"><use href="#i-check"/></svg>' : ''}</button>`).join('');
  $$('#model-rows [data-model-pick]').forEach(b => b.onclick = () => pickModel(b.dataset.modelPick));
}
function pickModel(name) {
  state.settings.defModelWork = name;
  if (name === '快速') state.settings.inputMode = 'fast';
  else if (name === '专家') state.settings.inputMode = 'expert';
  else if (name === '自动') state.settings.inputMode = '';
  saveSettings(); syncModeChip();
  renderModelRows();
  toast('已切换为「' + name + '」，下一条消息生效');
}
function openModelSheet() { renderModelRows(); $('#ov-model').classList.remove('hidden'); }
function closeModelSheet() { $('#ov-model').classList.add('hidden'); }

/* 确认框 */
let cfCallback = null;
function showConfirm(title, desc, okText, danger, cb) {
  $('#cf-title').textContent = title;
  $('#cf-desc').textContent = desc || '';
  const ok = $('#cf-ok');
  ok.textContent = okText || '确定';
  ok.className = danger ? 'danger' : 'primary';
  cfCallback = cb || null;
  $('#ov-confirm').classList.remove('hidden');
}
function hideConfirm() { $('#ov-confirm').classList.add('hidden'); cfCallback = null; }
function bindConfirm() {
  $('#cf-cancel').onclick = hideConfirm;
  $('#cf-scrim').onclick = hideConfirm;
  $('#cf-ok').onclick = () => { const cb = cfCallback; hideConfirm(); cb && cb(); };
}

function doLogout() {
  state.profile = null;
  store.set('profile', null);
  renderAccount();
  closeAccountSheet();
  toast('已退出登录');
  renderSetPage();
}

/* 账号管理底部弹层 */
function openAccountSheet() {
  const p = curProfile();
  const svcVal = hasDirectCookie() ? '已登录' : '未登录';
  const devCount = 1 + ((p.devices && p.devices.length) ? p.devices.length : 0);
  const permN = window.__nativePermStatus ? ['camera', 'mic', 'photos'].filter(k => window.__nativePermStatus[k]).length : null;
  $('#acct-rows').innerHTML = `
    <div class="s-row plain" data-acct-act="current">
      <span class="avatar" style="width:44px;height:44px">${avatarInner(p)}</span>
      <span class="s-label">${escHtml(p.name)}<small>${escHtml(p.plan || '免费版')} · ${escHtml(p.phone || '未绑定手机号')}</small></span>
      <span class="ri ri-b1" style="border-radius:50%"><svg class="ico16"><use href="#i-check"/></svg></span>
    </div>
    ${sRow({ icon: ri('plus', 'ri-b1'), label: '添加账号', act: 'acct-add', plain: true })}
    <div style="height:10px"></div>
    ${sRow({ icon: ri('user', 'ri-pu'), label: '个人资料', act: 'acct-profile', plain: true })}
    ${sRow({ icon: ri('phone', 'ri-gn'), label: '手机号', val: p.phone || '未同步', act: 'acct-profile' })}
    ${sRow({ icon: ri('music', 'ri-gy'), label: '抖音', val: '去绑定', act: 'acct-bind' })}
    ${sRow({ icon: ri('devices', 'ri-gn'), label: '登录设备管理', val: String(devCount), act: 'acct-logindev' })}
    ${sRow({ icon: ri('shield', 'ri-b1'), label: '授权管理', val: permN == null ? '查看' : permN + ' 项已授权', act: 'acct-privacy' })}
    ${sRow({ icon: ri('desktop', 'ri-cy'), label: '浏览器登录（直连同步）', val: svcVal, act: 'acct-sync' })}
    <div style="height:10px"></div>
    ${sRow({ icon: ri('exit', 'ri-rd'), label: '注销豆包账号', act: 'acct-cancel', danger: true, plain: true })}
    ${sRow({ icon: ri('exit', 'ri-rd'), label: '退出登录', act: 'acct-logout', danger: true })}`;
  $('#ov-account').classList.remove('hidden');
}
function closeAccountSheet() { $('#ov-account').classList.add('hidden'); }
function bindAccountSheet() {
  $('#acct-close').onclick = closeAccountSheet;
  $('#acct-scrim').onclick = closeAccountSheet;
  $('#acct-manage').onclick = () => { closeAccountSheet(); switchView('settings'); openSetPage('profile', true); };
  $('#model-close').onclick = closeModelSheet;
  $('#model-scrim').onclick = closeModelSheet;
  $('#acct-rows').addEventListener('click', e => {
    const row = e.target.closest('[data-acct-act]');
    const actEl = e.target.closest('[data-act]');
    const act = (row && row.dataset.acctAct) || (actEl && actEl.dataset.act) || '';
    if (!act || act === 'current') { if (act === 'current') closeAccountSheet(); return; }
    if (act === 'acct-add' || act === 'acct-sync') { closeAccountSheet(); openSync(); }
    else if (act === 'acct-profile') { closeAccountSheet(); switchView('settings'); openSetPage('profile', true); }
    else if (act === 'acct-logindev') { closeAccountSheet(); switchView('settings'); openSetPage('loginDevices', true); }
    else if (act === 'acct-privacy') { closeAccountSheet(); switchView('settings'); openSetPage('privacy', true); }
    else if (act === 'acct-bind') { closeAccountSheet(); openVia('https://www.doubao.com/chat/'); }
    else if (act === 'acct-cancel') showConfirm('注销豆包账号', '注销后账号数据将被清除，15 天内可登录恢复。确定要注销吗？', '确认注销', true, () => { doLogout(); toast('本机登录态已清除；账号注销请在官网账户设置完成'); });
    else if (act === 'acct-logout') showConfirm('退出登录', '退出后可随时重新登录。', '退出登录', true, doLogout);
  });
}

const SUB_TABS = {
  free: { points: '0', cta: '继续使用免费版', grey: true, perks: ['不限次数基础模型对话和智能搜索', '不限次 AI 写作问答', '通用 Token 调用次数', 'AI PPT、AI 绘图、AI 翻译', '语音与视频通话'] },
  standard: { points: '9,000', cta: '立即升级', plans: [['标准套餐', '68', '/月'], ['豪华套餐', '688', '/年']], perks: ['当前档位优先使用权', '可指定更多对话任务', '更快的生成速度', '套餐内可使用 Seedance 2.0 系列模型，单次最长支持 10s'] },
  advanced: { points: '60,000', cta: '立即升级', plans: [['高级套餐', '500', '/月'], ['豪华套餐', '5098', '/年']], perks: ['当前档位优先使用权', '可指定更多对话任务', '更快的生成速度', '套餐内可使用 Seedance 2.0 系列模型，单次最长支持 10s', '专属客服与优先工单'] },
  premium: { points: '120,000', cta: '立即升级', plans: [['豪华套餐', '5098', '/年'], ['尊享套餐', '9999', '/年']], perks: ['当前档位优先使用权', '可指定更多对话任务', '更快的生成速度', '套餐内可使用 Seedance 2.0 系列模型，单次最长支持 15s', '一对一客户经理'] },
};
const VOICE_DATA = {
  '我的': ['温柔妹子（升级版）', '磁性俊才（升级版）', '阳光姐姐（升级版）', '温柔妹子（经典版）'],
  '推荐': ['温柔妹子（升级版）', '磁性俊才（升级版）', '阳光姐姐（升级版）', '温柔妹子（经典版）', '知性小雅', '邻家女孩', '魅力苏菲'],
  '女声': ['温柔妹子（升级版）', '阳光姐姐（升级版）', '温柔妹子（经典版）', '知性小雅', '邻家女孩', '魅力苏菲'],
  '男声': ['磁性俊才（升级版）', '沉稳大叔', '阳光少年', '播音腔男声'],
  '方言': ['四川话妹子', '粤语阿姐', '东北大哥'],
  '英语': ['Lauren', 'Harmony', 'Skye', 'Daniel', 'Emily', 'Charlie', 'Snow Queen', 'Magic Stella'],
  '角色': ['机器人小智', '古风侠客', '儿童讲故事'],
};
let voiceTab = '推荐';
const VOICE_GRADS = ['linear-gradient(140deg,#f65e7a,#ff9a5a)', 'linear-gradient(140deg,#4facfe,#00f2fe)', 'linear-gradient(140deg,#a18cd1,#fbc2eb)', 'linear-gradient(140deg,#43e97b,#38f9d7)', 'linear-gradient(140deg,#f6d365,#fda085)', 'linear-gradient(140deg,#30cfd0,#330867)'];

function h5Page(title, paras) {
  return `${setHead(title)}<div class="h5-page" style="margin:0 -16px -40px"><div class="h5-body"><h1>${escHtml(title)}</h1>${paras.map(x => `<p>${x}</p>`).join('')}</div></div>`;
}
const AVATAR_FEMALE = 'data:image/jpeg;base64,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';
const AVATAR_MALE = 'data:image/jpeg;base64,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';
function botAvatar() { return state.settings.avatarPick === 'male' ? AVATAR_MALE : AVATAR_FEMALE; }
function refreshBotFaces() {
  const src = botAvatar();
  document.querySelectorAll('[data-face]').forEach(el => { el.innerHTML = '<img src="' + src + '" alt="">'; });
  const mf = document.querySelector('.main-face'); if (mf) mf.src = src;
  if (state.view === 'chat') renderMsgs();
}
document.querySelectorAll('[data-face]').forEach(el => { el.innerHTML = '<img src="' + botAvatar() + '" alt="">'; });
function radioRow(group, val, label, sub, tag) {
  let cur = '';
  if (group === 'defchat') cur = state.settings.defModelChat;
  else if (group === 'defwork') cur = state.settings.defModelWork;
  else if (group === 'msgbeh') cur = state.settings.msgBehavior;
  else if (group === 'enterbeh') cur = state.settings.sw.enterSend !== false ? '发送' : '换行';
  const on = cur === val;
  return `<button class="radio-row" data-radio-group="${group}" data-radio-val="${escHtml(val)}"><span>${escHtml(label)}${sub ? `<small>${escHtml(sub)}</small>` : ''}</span>${tag ? `<span class="tag-free">${escHtml(tag)}</span>` : ''}<span class="radio-dot ${on ? 'on' : ''}"></span></button>`;
}

const SET_PAGES = {
  home() {
    const p = curProfile();
    return `<div class="set-col">
      ${setHead('设置', `<button class="icon-btn" data-act="set-more"><svg class="ico20"><use href="#i-dots"/></svg></button>`, true)}
      <button class="set-card user-card" data-act="acct-sheet">
        <span class="u-av">${avatarInner(p)}</span>
        <span class="u-meta">${escHtml(p.name)}<small>${p.demo ? '演示账户 · 登录后自动同步' : '已同步登录账户'}</small></span>
        <span class="s-val">管理</span><svg class="ico16 chev"><use href="#i-chev-r"/></svg>
      </button>
      ${card(
        sRow({ icon: ri('sparkle', 'ri-or'), label: '订阅豆包', val: '享更多额度', nav: 'sub', plain: true }) +
        sRow({ icon: ri('recycle', 'ri-b1'), label: '订阅与额度管理', nav: 'submanage' })
      )}
      ${card(
        sRow({ icon: '<span class="ri" style="background:transparent;padding:0;border-radius:50%;overflow:hidden"><img src="' + botAvatar() + '" alt=""></span>', label: '豆包形象', nav: 'avatar', plain: true }) +
        sRow({ icon: ri('speaker', 'ri-pu'), label: '声音', nav: 'voice' }) +
        sRow({ icon: ri('moon', 'ri-pu'), label: '外观主题', val: themeModeLabel(), nav: 'fontbg' }) +
        sRow({ icon: ri('aa', 'ri-pu'), label: '字号与背景', nav: 'fontbg' }) +
        sRow({ icon: ri('brain', 'ri-b1'), label: '记忆', val: () => effSw('memory') ? '已开启' : '未开启', nav: 'memory' }) +
        sRow({ icon: ri('bell', 'ri-pu'), label: '通知设置', nav: 'notify' })
      )}
      ${card(
        sRow({ icon: ri('chatplus', 'ri-b1'), label: '开启新话题', nav: 'newtopic', plain: true }) +
        sRow({ icon: ri('search', 'ri-b1'), label: '查找聊天内容', nav: 'findchat' })
      )}
      ${card(
        sRow({ icon: ri('launch', 'ri-b1'), label: '启动豆包时打开新对话', sw: 'startup', plain: true }) +
        sRow({ icon: ri('sliders', 'ri-b1'), label: '默认开启模式', val: () => state.settings.defaultMode || '对话', act: 'default-mode' }) +
        sRow({ icon: ri('chip', 'ri-pu'), label: '新对话默认模型', nav: 'defaultmodel' }) +
        sRow({ icon: ri('briefcase', 'ri-b1'), label: '工作模式设置', nav: 'workmode' }) +
        sRow({ icon: ri('msglines', 'ri-gn'), label: '多条消息连续行为', val: () => state.settings.msgBehavior || '引导', nav: 'msgbehavior' }) +
        sRow({ icon: ri('kbd', 'ri-gn'), label: '键盘回车键行为', val: () => state.settings.sw.enterSend !== false ? '发送' : '换行', nav: 'enterbehavior' }) +
        sRow({ icon: ri('docplus', 'ri-b1'), label: '内容生成与产物设置', nav: 'contentgen' })
      )}
      ${card(
        sRow({ icon: ri('shieldcheck', 'ri-gn'), label: '未成年人模式', nav: 'minor', plain: true }) +
        sRow({ icon: ri('remind', 'ri-b1'), label: '回复展示相关视频', sw: 'remind' }) +
        sRow({ icon: ri('folder', 'ri-b1'), label: '资料库存储', val: () => fmtMB(storageSizeMB()), nav: 'storage' }) +
        sRow({ icon: ri('wallet', 'ri-b1'), label: '钱包', nav: 'wallet' }) +
        sRow({ icon: ri('cart', 'ri-b1'), label: '我的订单', nav: 'orders' })
      )}
      ${card(sRow({ icon: ri('archive', 'ri-gn'), label: '已归档内容', nav: 'archived', plain: true }))}
      ${card(
        sRow({ icon: ri('broom', 'ri-gn'), label: '清理缓存', val: () => fmtMB(storageSizeMB()), nav: 'storage', plain: true }) +
        sRow({ icon: ri('lock', 'ri-b1'), label: '隐私与权限', nav: 'privacy', dot: true }) +
        sRow({ icon: ri('devices', 'ri-cy'), label: '豆包可用设备', nav: 'devices' }) +
        sRow({ icon: ri('flag', 'ri-pu'), label: '帮助与反馈', nav: 'help' }) +
        sRow({ icon: ri('globe', 'ri-pu'), label: '豆包官网', act: 'official' }) +
        sRow({ icon: ri('info', 'ri-b1'), label: '关于豆包', nav: 'about' }) +
        sRow({ icon: ri('headset', 'ri-gn'), label: '我的智能设备', nav: 'smartdev' })
      )}
      ${card(
        sRow({ icon: ri('switchacct', 'ri-b1'), label: '切换账号', act: 'switch-acct', plain: true }) +
        sRow({ icon: ri('exit', 'ri-rd'), label: '退出登录', act: 'logout', danger: true })
      )}
      <div class="set-foot">Version: 17.0.0<br><span class="bl">由豆包大模型提供支持</span></div>
    </div>`;
  },

  sub() {
    const t = SUB_TABS[state.settings.subTab] || SUB_TABS.standard;
    const tabs = [['free', '免费'], ['standard', '标准'], ['advanced', '高级'], ['premium', '豪华']];
    return `<div class="set-col">
      ${setHead('豆包订阅', `<button class="icon-btn" data-act="sub-menu"><svg class="ico20"><use href="#i-dots"/></svg></button>`)}
      <div style="position:relative">
        <div class="sub-tabs">${tabs.map(([k, l]) => `<button class="${state.settings.subTab === k ? 'on' : ''}" data-sub-tab="${k}">${l}</button>`).join('')}</div>
        <div class="set-pop hidden" id="sub-pop">
          <button data-nav="subrecords">订阅记录</button>
          <button data-nav="giftcard">购买豆包礼品卡</button>
          <button data-nav="giftcard">兑换礼品卡</button>
          <button data-act="sub-about">关于豆包订阅</button>
        </div>
      </div>
      ${t.plans ? `<div class="plan-pair">${t.plans.map((pl, i) => `
        <button class="plan-card ${state.settings.subPlan === i ? 'on' : ''}" data-plan-pick="${i}">
          <span class="p-radio"></span><div class="p-name">${escHtml(pl[0])}</div>
          <div class="p-price">¥ ${pl[1]}<small> ${pl[2]}</small></div>
        </button>`).join('')}</div>`
        : `<div class="plan-pair" style="grid-template-columns:1fr"><div class="plan-card on"><div class="p-name">免费版</div><div class="p-price">¥ 0</div></div></div>`}
      <div class="plan-note">套餐变更后所享权益以此为准</div>
      <div class="plan-points">${t.points} <small>积分</small></div>
      <ul class="check-list">${t.perks.map(x => `<li><svg><use href="#i-check"/></svg><span>${x}</span></li>`).join('')}</ul>
      <button class="${t.grey ? 'grey-cta' : 'blue-cta'}" data-act="sub-buy">${t.cta}</button>
      <p class="fine-print">开通即代表同意《豆包订阅服务协议》及自动续费相关规则；如需关闭自动续费，可在订阅管理中操作。<br>当前为演示版本，暂不支持真实支付。</p>
    </div>`;
  },

  submanage() {
    return `<div class="set-col">
      ${setHead('订阅与额度管理')}
      <p class="page-title-note" style="font-family:var(--serif);font-size:16px;color:var(--tx)">豆包订阅</p>
      ${card(
        sRow({ icon: ri('sparkle', 'ri-or'), label: '订阅豆包', val: '享更多特权', nav: 'sub', plain: true }) +
        sRow({ icon: ri('wallet', 'ri-b1'), label: '购买豆包礼品卡', nav: 'giftcard' }) +
        sRow({ icon: ri('recycle', 'ri-b1'), label: '额度消耗明细', nav: 'quotaDetail' }) +
        sRow({ icon: ri('sparkle', 'ri-pu'), label: '业务权益', nav: 'benefits' }) +
        sRow({ icon: ri('doc', 'ri-gr'), label: '订阅记录', nav: 'subrecords' })
      )}
    </div>`;
  },

  giftcard() {
    return `<div class="set-col">
      ${setHead('豆包礼品卡')}
      <p class="page-title-note">购买或兑换豆包礼品卡，积分自动充值到当前账号。</p>
      ${card(
        sRow({ icon: ri('wallet', 'ri-pk'), label: '¥ 50 礼品卡', val: '购买', act: 'gift-buy', plain: true }) +
        sRow({ icon: ri('wallet', 'ri-pu'), label: '¥ 100 礼品卡', val: '购买', act: 'gift-buy' }) +
        sRow({ icon: ri('wallet', 'ri-or'), label: '¥ 500 礼品卡', val: '购买', act: 'gift-buy' })
      )}
      <div class="set-sec-label">兑换礼品卡</div>
      <div class="set-card" style="padding:14px 16px">
        <input id="gift-code" placeholder="请输入礼品卡兑换码" autocomplete="off" style="width:100%;background:var(--card2);border:none;outline:none;border-radius:10px;padding:12px 14px;font-size:15px;color:var(--tx)">
        <button class="blue-cta" style="margin:14px 0 0;width:100%" data-act="gift-redeem">立即兑换</button>
      </div>
    </div>`;
  },

  quotaDetail() {
    const pools = (state.quota && state.quota.pools) || [];
    return `<div class="set-col">
      ${setHead('额度消耗明细')}
      ${pools.length ? card(pools.map(pl => `
        <div class="spec-row"><span class="k">${escHtml(pl.name)}<small style="display:block;color:var(--tx-3);font-size:12px">${pl.endTime ? new Date(pl.endTime * 1000).toLocaleDateString('zh-CN') + ' 重置' : '网页版额度池'}</small></span><span class="v">已用 ${escHtml(pl.usedPercent)}%</span></div>`).join(''))
        : '<div class="empty-state" style="padding-top:22vh"><p>近 30 天暂无消耗记录</p></div>'}
    </div>`;
  },

  benefits() {
    const li = arr => arr.map(x => `<li><svg><use href="#i-check"/></svg><span>${x}</span></li>`).join('');
    return `<div class="set-col">
      ${setHead('业务权益')}
      <div class="plan-note" style="margin-top:14px">免费版权益</div>
      <ul class="check-list">${li(SUB_TABS.free.perks)}</ul>
      <div class="plan-note" style="margin-top:22px">订阅版权益</div>
      <ul class="check-list">${li(SUB_TABS.standard.perks)}</ul>
      <button class="blue-cta" data-nav="sub">去订阅</button>
    </div>`;
  },

  subrecords() {
    return `<div class="set-col">
      ${setHead('订阅记录')}
      <div class="empty-state" style="padding-top:22vh"><p>暂无订阅记录</p></div>
    </div>`;
  },

  avatar() {
    const pick = (g, img, alt) => `<button class="ap-pick ${state.settings.avatarPick === g ? 'on' : ''}" data-avatar-pick="${g}"><img src="${img}" alt="${alt}"></button>`;
    return `<div class="set-col">
      ${setHead('设置形象')}
      <div class="avatar-pick">${pick('female', AVATAR_FEMALE, '温柔妹子（升级版）')}${pick('male', AVATAR_MALE, '阳光少年（升级版）')}</div>
      ${card(sRow({ icon: ri('speaker', 'ri-pu'), label: state.settings.avatarPick === 'female' ? '温柔妹子（升级版）' : '阳光少年（升级版）', val: '更改', act: 'avatar-change', plain: true }))}
      <button class="blue-cta" data-act="avatar-save">确定</button>
    </div>`;
  },

  voice() {
    const tabs = ['我的', '推荐', '女声', '男声', '方言', '英语', '角色'];
    const voices = VOICE_DATA[voiceTab] || VOICE_DATA['推荐'];
    const row = (name, i) => {
      const on = state.settings.voiceName === name;
      return `<button class="voice-row" data-voice-pick="${escHtml(name)}">
        <span class="v-av" style="background:${VOICE_GRADS[i % VOICE_GRADS.length]}">${escHtml(name[0])}</span>
        <span class="v-meta">${escHtml(name)}${/升级版/.test(name) ? '<small>升级版音色</small>' : ''}</span>
        ${on ? '<svg class="ico20 v-check"><use href="#i-check"/></svg>' : '<span class="v-add"><svg class="ico14"><use href="#i-plus"/></svg></span>'}
      </button>`;
    };
    return `<div class="set-col">
      ${setHead('声音', `<button class="head-txt-btn" data-act="voice-use">使用</button>`)}
      <div class="set-sec-label">通话时</div>
      ${card(sRow({ icon: ri('speaker', 'ri-pu'), label: '后台声音播报', sw: 'voiceBg', plain: true }))}
      ${card(`
        <div class="slider-row"><span class="sl-name">音高</span><input type="range" min="50" max="150" value="${state.settings.voicePitch}" data-range="voicePitch"><span class="sl-val">默认 ${state.settings.voicePitch}</span></div>
        <div class="slider-row"><span class="sl-name">语速</span><input type="range" min="50" max="200" value="${state.settings.voiceSpeed}" data-range="voiceSpeed"><span class="sl-val">默认 ${state.settings.voiceSpeed}</span></div>`)}
      <div class="voice-tabs">${tabs.map(t => `<button class="voice-tab ${t === voiceTab ? 'on' : ''}" data-voice-tab="${t}">${t}</button>`).join('')}</div>
      ${card(voices.map(row).join(''))}
      <div style="height:14px"></div>
      <button class="clone-btn" data-act="voice-clone"><svg class="ico18"><use href="#i-mic"/></svg>克隆我的声音</button>
    </div>`;
  },

  fontbg() {
    const choice = (v, ic, l) => `<button class="bg-choice ${state.settings.theme === v ? 'on' : ''}" data-theme-choice="${v}"><svg class="ico24"><use href="#i-${ic}"/></svg>${l}</button>`;
    return `<div class="set-col">
      ${setHead('字号与背景', `<button class="head-txt-btn" data-act="font-preview">预览字大小</button>`)}
      <div class="set-sec-label">字号调整</div>
      ${card(`<p class="page-title-note">你可以通过拖动滑杆调整对话界面的字体大小。</p>
        <div class="font-slider-row"><span class="fs-end">小</span><input type="range" min="0" max="2" step="1" value="${state.settings.fontScale}" data-range="fontScale"><span class="fs-end">大</span></div>`)}
      <div class="set-sec-label">背景设置</div>
      ${card(`<div class="bg-choice-row">${choice('auto', 'mode', '跟随系统')}${choice('light', 'sun', '浅色模式')}${choice('dark', 'moon', '深色模式')}</div>`)}
    </div>`;
  },

  memory() {
    return `<div class="set-col">
      ${setHead('记忆')}
      <p class="page-title-note">开启后，豆包会记住你在对话中提到的偏好与重要信息，在后续对话中自动应用。</p>
      ${card(
        sRow({ icon: ri('brain', 'ri-b1'), label: '记忆功能', sw: 'memory', plain: true }) +
        sRow({ icon: ri('doc', 'ri-gr'), label: '记忆内容管理', val: '管理', act: 'memory-manage' }) +
        sRow({ icon: ri('trash', 'ri-rd'), label: '清除全部记忆', act: 'memory-clear', danger: true })
      )}
    </div>`;
  },

  memorylist() {
    const items = [];
    (state.chats || []).forEach(c => (c.msgs || []).forEach(m => {
      if (m.role === 'me' && m.text && /(记住|记一下|我叫|我是|我喜欢|我爱|我住|我家|职业|生日)/.test(m.text)) items.push(m.text.trim());
    }));
    const uniq = [...new Set(items)].slice(-20).reverse();
    return `<div class="set-col">
      ${setHead('记忆内容管理')}
      <p class="page-title-note">以下来自你对话中主动提到的偏好与个人信息，由本机从对话记录中提取，不上传。</p>
      ${uniq.length ? card(uniq.map(t => `<div class="s-row plain" style="cursor:default"><span class="s-label">${escHtml(t)}</span></div>`).join('')) : card('<div class="s-row plain" style="cursor:default"><span class="s-label">暂无记录，去对话里告诉豆包「记住：……」试试</span></div>')}
      ${card(sRow({ icon: ri('trash', 'ri-rd'), label: '清除全部记忆', act: 'memory-clear', danger: true, plain: true }))}
    </div>`;
  },

  notify() {
    return `<div class="set-col">
      ${setHead('通知设置')}
      <div class="set-sec-label">豆包未打开时</div>
      ${card(sRow({ icon: ri('bell', 'ri-rd'), label: '系统推送通知', val: '去开启', act: 'notify-sys', plain: true }))}
      <div class="set-sec-label">豆包打开时</div>
      ${card(
        sRow({ icon: ri('screen', 'ri-b1'), label: 'App 内横幅通知', sw: 'nBanner', plain: true }) +
        sRow({ icon: ri('msglines', 'ri-b1'), label: '显示内容预览', sw: 'nPreview' })
      )}
      <div class="set-sec-label">通知类型</div>
      ${card(
        sRow({ icon: ri('chat', 'ri-b1'), label: '豆包对话消息', sw: 'nChat', plain: true }) +
        sRow({ icon: ri('clock', 'ri-or'), label: '定时任务', sw: 'nTask' }) +
        sRow({ icon: ri('sparkle', 'ri-pu'), label: '主动消息通知', sw: 'nActive' })
      )}
    </div>`;
  },

  newtopic() {
    return `<div class="set-col">
      ${setHead('开启新话题')}
      <p class="page-title-note">新话题将开启一段全新的对话，不会携带当前对话的上下文。</p>
      ${card(sRow({ icon: ri('chatplus', 'ri-b1'), label: '开启新话题', act: 'newtopic-go', plain: true }))}
    </div>`;
  },

  findchat() {
    return `<div class="set-col">
      ${setHead('查找聊天内容')}
      <div style="margin-top:10px"><div class="via-addr" style="margin:0"><svg class="ico16"><use href="#i-search"/></svg><input id="find-input" placeholder="搜索聊天记录" autocomplete="off"></div></div>
      <div id="find-results"><div class="empty-state" style="padding-top:16vh"><p>输入关键词查找对话</p></div></div>
    </div>`;
  },

  defaultmodel() {
    const R = (name, tag) => radioRow('defwork', name, name, null, tag);
    return `<div class="set-col">
      ${setHead('新对话默认模型')}
      ${card(
        R('记忆上次', null) +
        R('自动', '小额免费') +
        R('豆包 2.2 Turbo', '限时优惠 0.05x') +
        R('DeepSeek V4.1 Flash', '1214 更新 0.01x') +
        R('豆包 2.1 Lite', '限时优惠 0.01x') +
        R('豆包 2.1 Pro', '即将下线 0.65x') +
        R('Kimi K3.2 Flash', '新上线 0.08x') +
        R('Kimi K3.1 Pro 高速', '1.44x') +
        R('Kimi K3.1 Pro', '0.95x') +
        R('Qwen 4 Max', '0.47x') +
        R('GLM 5.4', '0.80x') +
        R('DeepSeek V4 Pro', '0.46x') +
        R('Kimi K3', '即将下线 1.48x') +
        R('GLM 5.3', '0.80x') +
        R('GLM 5.3 Flash', '0.08x') +
        R('Qwen 3.8 Max', '0.74x') +
        R('Qwen 3.8 Flash', '0.05x') +
        R('MiniMax M4', '0.38x') +
        R('MiniMax M4 高速', '0.76x') +
        R('MiMo V2.6 Pro', '0.07x') +
        R('MiMo V2.6 Flash', '0.03x') +
        R('Step 5', '0.38x')
      )}
    </div>`;
  },

  workmode() {
    return `<div class="set-col">
      ${setHead('工作模式设置')}
      ${card(
        sRow({ icon: ri('edit', 'ri-pu'), label: '自定义指令', val: '编辑', nav: 'custominstr', plain: true }) +
        sRow({ icon: ri('brain', 'ri-or'), label: '工作记忆', nav: 'workmemory' })
      )}
    </div>`;
  },

  custominstr() {
    return `<div class="set-col">
      ${setHead('自定义指令')}
      <p class="page-title-note">在工作模式下，指令将自动附加到每次对话中。</p>
      <div class="set-card" style="padding:14px 16px">
        <textarea id="custom-instr" rows="5" placeholder="输入自定义指令，例如：回答时优先使用表格整理要点" style="width:100%;background:var(--card2);border:none;outline:none;border-radius:10px;padding:12px 14px;font-size:15px;color:var(--tx);resize:vertical">${escHtml(state.settings.customInstr || '')}</textarea>
      </div>
      <button class="blue-cta" data-act="instr-save">保存</button>
    </div>`;
  },

  workmemory() {
    return `<div class="set-col">
      ${setHead('工作记忆')}
      <p class="page-title-note">工作记忆会记录你在工作模式中的项目背景与偏好，供后续任务自动引用。</p>
      ${card(sRow({ icon: ri('brain', 'ri-or'), label: '工作记忆', sw: 'workMemory', plain: true }))}
    </div>`;
  },

  msgbehavior() {
    return `<div class="set-col">
      ${setHead('多条消息连续行为')}
      ${card(
        radioRow('msgbeh', '引导', '引导', '连续发送多条消息时给出操作引导') +
        radioRow('msgbeh', '连续发送', '连续发送', '按顺序逐条发送') +
        radioRow('msgbeh', '发送前确认', '发送前确认', '合并前再次确认')
      )}
    </div>`;
  },

  enterbehavior() {
    return `<div class="set-col">
      ${setHead('键盘回车键行为')}
      ${card(
        radioRow('enterbeh', '发送', '发送', '回车直接发送消息') +
        radioRow('enterbeh', '换行', '换行', '回车换行，Ctrl+回车发送')
      )}
    </div>`;
  },

  contentgen() {
    return `<div class="set-col">
      ${setHead('内容生成与产物设置')}
      ${card(
        sRow({ icon: ri('shieldcheck', 'ri-gn'), label: '素材合规承诺', val: state.settings.sw.compliance === true ? '已确认' : '未确认', nav: 'compliance', plain: true }) +
        sRow({ icon: ri('doc', 'ri-b1'), label: 'AI 生成水印管理', nav: 'watermark' })
      )}
    </div>`;
  },

  compliance() {
    return `<div class="set-col">
      ${setHead('素材合规承诺')}
      <div class="big-check">
        <div class="bc-ic"><svg class="ico24"><use href="#i-check"/></svg></div>
        <h3>素材合规承诺</h3>
        <p>你承诺在使用 AI 生成图片、视频、文档等素材时，不上传、不生成违反法律法规、侵犯他人知识产权或肖像权的内容；生成内容的使用风险由你自行承担。</p>
        <p>如发现违规内容，平台有权停止生成服务并保留相关记录。</p>
      </div>
      ${card(sRow({ icon: ri('shieldcheck', 'ri-gn'), label: '我已知晓并同意遵守', sw: 'compliance', plain: true }))}
    </div>`;
  },

  watermark() {
    return `<div class="set-col">
      ${setHead('AI 生成水印管理')}
      <p class="page-title-note">为符合 AI 生成内容管理要求，生成产物将按如下设置添加水印（可调整范围以正式规则为准）。</p>
      ${card(
        sRow({ icon: ri('doc', 'ri-b1'), label: '生成的文档、表格、PPT', val: () => state.settings.wmDoc, act: 'wm-doc', plain: true }) +
        sRow({ icon: ri('image', 'ri-pk'), label: '生成的图片、视频', val: () => state.settings.wmImg, act: 'wm-img' })
      )}
    </div>`;
  },

  minor() {
    return `<div class="set-col">
      ${setHead('未成年人模式')}
      <div class="cloud-hero">
        <div class="c-ic" style="background:#12b76a"><svg class="ico24"><use href="#i-shieldcheck"/></svg></div>
        <h3>未成年人模式</h3>
        <p>为未成年人提供更安全的使用环境，限制部分功能与内容的使用。</p>
      </div>
      ${card(
        sRow({ icon: ri('shieldcheck', 'ri-gn'), label: '未成年人模式', sw: 'minorMode', plain: true }) +
        sRow({ icon: ri('remind', 'ri-b1'), label: '回复展示相关提醒', sw: 'minorRemind' }) +
        sRow({ icon: ri('globe', 'ri-or'), label: '浏览第三方网页', sw: 'minorWeb' }) +
        sRow({ icon: ri('sparkle', 'ri-pu'), label: 'AI 创作', sw: 'minorAi' }) +
        sRow({ icon: ri('user', 'ri-rd'), label: '紧急联系人', val: '未添加', act: 'minor-contact' })
      )}
    </div>`;
  },

  storage() {
    requestNativeStorage();
    const n = state.chats.filter(c => c.id !== 'main').length;
    const st = nativeStorage;
    const bRow = (label, v, icon) => sRow({ icon: icon || ri('folder', 'ri-b1'), label, val: v == null ? '—' : fmtBytes(v), noChev: true, plain: true });
    return `<div class="set-col">
      ${setHead('存储管理')}
      ${card(
        sRow({ icon: ri('folder', 'ri-b1'), label: '资料库占用', val: () => fmtMB(storageSizeMB()), noChev: true, plain: true }) +
        sRow({ icon: ri('chat', 'ri-b1'), label: '已保存对话', val: String(n), noChev: true }) +
        sRow({ icon: ri('history', 'ri-gr'), label: '浏览器历史', val: state.history.length + ' 条', noChev: true })
      )}
      ${nativeBridge() ? card(
        bRow('临时文件', st && st.temp, ri('doc', 'ri-gn')) +
        bRow('网页缓存', st && st.web, ri('globe', 'ri-or')) +
        bRow('其他缓存', st && st.other, ri('folder', 'ri-gr')) +
        sRow({ icon: ri('broom', 'ri-gn'), label: '原生占用合计', val: st ? fmtBytes(st.total) : '—', noChev: true })
      ) : ''}
      <button class="blue-cta" data-act="clean">清理资料库缓存</button>
      ${nativeBridge() ? `<button class="grey-cta" data-act="clean-temp" style="margin-top:10px">清理临时文件</button>
      <button class="grey-cta" data-act="clean-web" style="margin-top:10px">清理网页缓存</button>` : ''}
      <p class="fine-print">本地数据（对话 / 设置 / 同步账户）保存在本机存储中，不上传到服务器。临时文件在投递后自动删除，网页缓存过大时会自动清理。</p>
    </div>`;
  },

  wallet() {
    return `<div class="set-col">
      ${setHead('钱包')}
      <div class="set-card" style="text-align:center;padding:26px 16px">
        <div style="color:var(--tx-3);font-size:13px">总余额（元）</div>
        <div style="font-family:var(--serif);font-size:36px;font-weight:700;margin-top:6px">0.00</div>
      </div>
      ${card(
        sRow({ icon: ri('plus', 'ri-gn'), label: '充值', nav: 'giftcard', plain: true }) +
        sRow({ icon: ri('doc', 'ri-b1'), label: '账单明细', act: 'wallet-bill' }) +
        sRow({ icon: ri('lock', 'ri-pu'), label: '支付设置', act: 'wallet-pay' })
      )}
    </div>`;
  },

  orders() {
    return `<div class="set-col">
      ${setHead('我的订单')}
      <div class="empty-state" style="padding-top:22vh"><p>暂无订单</p></div>
    </div>`;
  },

  archived() {
    const list = (state.chats || []).filter(c => c.archived);
    const rows = list.map(c => `<button class="s-row plain" data-open-chat="${escHtml(c.id)}"><span class="s-label">${escHtml(c.title || '对话')}<small>${(c.msgs || []).length} 条消息</small></span><span class="s-val">查看</span></button>`).join('');
    return `<div class="set-col">
      ${setHead('已归档内容')}
      ${list.length ? `<div class="set-card">${rows}</div>` : '<div class="empty-state" style="padding-top:22vh"><p>暂无归档内容<br>在最近对话中归档的对话会显示在这里</p></div>'}
    </div>`;
  },

  privacy() {
    const st = window.__nativePermStatus || {};
    const pv = v => v === undefined ? '去设置' : (v ? '已授予' : '去设置');
    const allOk = !!(st.camera && st.mic && st.photos);
    if (!window.__nativePermStatus && nativeBridge()) {
      try { window.MiniBridge.postMessage(JSON.stringify({ action: 'permStatus' })); } catch {}
    }
    return `<div class="set-col">
      ${setHead('隐私与权限')}
      <div class="set-sec-label">个性化</div>
      ${card(
        sRow({ icon: ri('chat', 'ri-b1'), label: '已分享的对话', nav: 'sharedlist', plain: true }) +
        sRow({ icon: ri('sparkle', 'ri-pu'), label: '帮助模型改进效果', sw: 'helpImprove' }) +
        sRow({ icon: ri('doc', 'ri-or'), label: '个性化内容推荐', sw: 'personalRec' }) +
        sRow({ icon: ri('globe', 'ri-gn'), label: '远程网页界面的 Cookie', sw: 'cookieRemote' })
      )}
      <div class="set-sec-label" style="margin-top:22px">系统权限</div>
      ${card(
        sRow({ icon: ri('shield', 'ri-or'), label: allOk ? '关键权限已授予' : '未授予权限', val: '去设置', act: 'perm', plain: true }) +
        sRow({ icon: ri('camera', 'ri-b1'), label: '相机权限', val: pv(st.camera), act: 'perm' }) +
        sRow({ icon: ri('image', 'ri-gn'), label: '存储权限', val: pv(st.photos), act: 'perm' }) +
        sRow({ icon: ri('mic', 'ri-pu'), label: '麦克风权限', val: pv(st.mic), act: 'perm' }) +
        sRow({ icon: ri('globe', 'ri-b1'), label: '位置权限', val: '去设置', act: 'perm' }) +
        sRow({ icon: ri('bell', 'ri-rd'), label: '推送通知', val: '去设置', act: 'perm' }) +
        sRow({ icon: ri('dots', 'ri-gr'), label: '更多权限', val: '去设置', act: 'perm' })
      )}
      ${card(sRow({ icon: ri('copy', 'ri-b1'), label: '自动读取剪贴板', sw: 'clipRead', plain: true }))}
    </div>`;
  },

  sharedlist() {
    const list = (state.syncedChats || []).filter(c => c && c.id);
    const rows = list.map(c => `<div class="s-row" role="button" data-act="share-copy" data-sid="${escHtml(String(c.id))}"><span class="s-label">${escHtml(c.title || '对话')}</span><span class="s-val">复制链接</span></div>`).join('');
    return `<div class="set-col">
      ${setHead('已分享的对话')}
      <div class="set-sec-label">同步到本机的对话</div>
      ${card(rows || '<div class="empty-state" style="padding:28px 16px"><p>暂无同步的对话<br>登录网页版后，对话会自动同步到这里</p></div>')}
    </div>`;
  },

  devices() {
    return `<div class="set-col">
      ${setHead('设备')}
      <p class="page-title-note">此页可以管理以下设备</p>
      ${card(sRow({ icon: ri('cloud', 'ri-b1'), label: '云电脑', sub: '云端电脑，退出后会自动关机；', nav: 'cloudpc', plain: true }))}
      ${card(
        sRow({ icon: ri('desktop', 'ri-gr'), label: '电脑', val: '连接', act: 'device-connect', plain: true }) +
        sRow({ icon: ri('cloud', 'ri-cy'), label: '专属云电脑', val: '即将推出', act: 'device-soon' })
      )}
    </div>`;
  },

  cloudpc() {
    return `<div class="set-col">
      ${setHead('云电脑')}
      <div class="cloud-hero">
        <div class="c-ic"><svg class="ico24"><use href="#i-cloud"/></svg></div>
        <h3>云电脑</h3>
        <p>云电脑是运行在云端的远程电脑，你可以在对话中直接让豆包操作它，处理文档、表格与文件等任务。</p>
      </div>
      ${card(`
        <div class="spec-row"><span class="k">系统</span><span class="v">Linux</span></div>
        <div class="spec-row"><span class="k">处理器</span><span class="v">2 vCPU</span></div>
        <div class="spec-row"><span class="k">内存</span><span class="v">4 GB</span></div>
        <div class="spec-row"><span class="k">存储</span><span class="v">1024 GB</span></div>`)}
      <button class="prompt-card" data-act="cloud-prompt" data-prompt="点击一个快捷左右的弹窗，帮我找几款做个表格对比">点击一个快捷左右的弹窗，帮我找几款做个表格对比 ›</button>
      <button class="prompt-card" data-act="cloud-prompt" data-prompt="帮我找找黄金实时金价这一年的走势，整理成文档">帮我找找黄金实时金价这一年的走势，整理成文档 ›</button>
      <button class="blue-cta" data-act="cloud-use">在对话中使用</button>
    </div>`;
  },

  loginDevices() {
    const p = curProfile();
    const thisDevice = /Windows/i.test(navigator.userAgent) ? '本机 · Windows' : /Macintosh|Mac OS/i.test(navigator.userAgent) ? '本机 · Mac' : /Android/i.test(navigator.userAgent) ? '本机 · Android' : '本机 · 当前设备';
    const extras = (p.devices && p.devices.length) ? p.devices : [];
    return `<div class="set-col">
      ${setHead('登录设备管理')}
      <p class="page-title-note">当前登录 ${1 + extras.length} 台设备${extras.length ? '' : '（网页版登录后可同步更多设备）'}</p>
      ${card(
        `<div class="s-row plain"><span class="s-label">${escHtml(thisDevice)}<small>刚刚活跃 · 当前设备</small></span><span class="s-val" style="color:var(--green)">当前设备</span></div>` +
        extras.map(dv => `<div class="s-row"><span class="s-label">${escHtml(dv.name)}<small>${escHtml(dv.time || dv.lastActive || '已登录')}</small></span><button class="s-val" data-act="device-kick" data-dname="${escHtml(dv.name)}" style="background:none;border:none;font-size:14px">退出</button></div>`).join('')
      )}
    </div>`;
  },

  help() {
    return `<div class="set-col">
      ${setHead('帮助与反馈')}
      ${card(
        sRow({ icon: ri('chat', 'ri-pu'), label: '在线客服', val: '7×24 小时', act: 'help-service', plain: true }) +
        sRow({ icon: ri('edit', 'ri-gn'), label: '意见反馈', nav: 'feedback' }) +
        sRow({ icon: ri('info', 'ri-b1'), label: '版本信息', val: '17.0.0', act: 'update' })
      )}
    </div>`;
  },

  feedback() {
    return `<div class="set-col">
      ${setHead('意见反馈')}
      <div class="set-card" style="padding:14px 16px">
        <textarea id="feedback-text" rows="6" placeholder="请描述你遇到的问题或建议…" style="width:100%;background:var(--card2);border:none;outline:none;border-radius:10px;padding:12px 14px;font-size:15px;color:var(--tx);resize:vertical"></textarea>
      </div>
      <button class="blue-cta" data-act="feedback-send">提交反馈</button>
    </div>`;
  },

  about() {
    const row = (label, nav, act) => `<div class="s-row plain" role="button" ${nav ? `data-nav="${nav}"` : ''} ${act ? `data-act="${act}"` : ''}><span class="s-label">${escHtml(label)}</span><svg class="ico16 chev"><use href="#i-chev-r"/></svg></div>`;
    return `<div class="set-col" style="display:flex;flex-direction:column;min-height:100%">
      ${setHead('关于豆包')}
      ${card(
        row('用户协议', 'h5-terms') +
        `<div class="s-row" role="button" data-nav="h5-privacylite"><span class="s-label">隐私政策简明版</span><svg class="ico16 chev"><use href="#i-chev-r"/></svg></div>` +
        row('隐私政策', 'h5-privacy') +
        row('应用权限', 'h5-perm') +
        row('使用规范', 'h5-use') +
        row('侵权投诉指引', 'h5-complaint') +
        row('营业执照', 'h5-license') +
        row('ICP备案', 'h5-icp') +
        row('关于豆包大模型', 'h5-model') +
        row('京网文〔2024〕4578-215号', 'h5-wen') +
        row('京B2-20241987', 'h5-b2') +
        row('检查更新', null, 'update')
      )}
      <div class="set-foot">豆包 17.0.0<br>客服热线：957126</div>
    </div>`;
  },

  smartdev() {
    const devCard = (title, desc, grad) => `
      <div class="set-card" style="padding:0;overflow:hidden">
        <div style="height:150px;background:${grad};display:flex;align-items:center;justify-content:center;color:rgba(255,255,255,.92)"><svg style="width:92px;height:92px"><use href="#i-headset"/></svg></div>
        <div style="padding:16px 18px"><div style="font-size:17px;font-weight:600">${escHtml(title)}</div>
        <div style="color:var(--tx-3);font-size:13px;line-height:1.7;margin-top:6px">${escHtml(desc)}</div></div>
      </div>`;
    return `<div class="set-col">
      ${setHead('我的智能设备')}
      ${devCard('Ola Friend', '智能耳机，连接后可通过豆包进行语音对话与实时翻译。', 'linear-gradient(140deg,#3a3f4a,#14161c)')}
      ${devCard('其他智能硬件', '使用豆包大模型的其他硬件，如 HUAWEI FreeBuds 系列等。', 'linear-gradient(140deg,#5b8cff,#2e4be0)')}
    </div>`;
  },

  profile() {
    const p = curProfile();
    return `<div class="set-col">
      ${setHead('个人资料')}
      ${card(`<div style="text-align:center;padding:26px 16px 20px">
        <span class="avatar" style="width:74px;height:74px;font-size:26px;margin:0 auto">${avatarInner(p)}</span>
        <div style="font-size:19px;font-weight:600;margin-top:12px">${escHtml(p.name)}</div>
        <div style="color:var(--tx-3);font-size:13px;margin-top:5px">豆包号：${escHtml(p.doubaoId || '未同步')} · ${escHtml(p.plan || '')}${p.demo ? '（演示）' : ''}</div>
      </div>`)}
      ${card(
        sRow({ label: '昵称', val: escHtml(p.name), noChev: true, plain: true }) +
        sRow({ label: '头像', val: validAvatarUrl(p.avatarUrl) ? '已同步网页版头像' : '未同步', noChev: true }) +
        sRow({ label: '手机号', val: escHtml(p.phone || '未同步'), noChev: true }) +
        sRow({ label: '简介', val: escHtml(p.bio || '未填写'), noChev: true }) +
        sRow({ label: '登录状态', sub: p.demo ? '尚未同步网页版登录账户' : ('来源：' + escHtml(p.source || '同步脚本')), val: p.demo ? '未同步' : '已同步', noChev: true })
      )}
      <button class="blue-cta" data-act="sync-open">${p.demo ? '同步登录账户' : '重新同步'}</button>
    </div>`;
  },

  'h5-terms': () => h5Page('用户协议', [
    '本协议由豆包服务提供方北京春田知韵科技有限公司及/或其关联方制定，适用于豆包网页、应用程序、浏览器插件、小程序、SDK、API 等产品形态。',
    '更新日期：2026 年 9 月 10 日；生效日期：2026 年 9 月 17 日。官方全文：www.doubao.com/legal/terms',
    '主要内容包括服务范围、账号使用、用户行为规范、知识产权、免责声明与未成年人使用等条款。',
    '你在使用本软件时，应当遵守《中华人民共和国网络安全法》等相关法律法规，不得利用本软件从事违法违规活动。',
    '本地存储的对话、设置与同步数据仅保存在你本机设备中；卸载应用将清除全部本地数据。',
  ]),
  'h5-privacylite': () => h5Page('隐私政策简明版', [
    '《豆包隐私政策》简明版，官方页面更新时间：2024 年 11 月 28 日（版本早于当前完整版，适合快速了解要点，不替代完整政策）。',
    '涵盖内容包括注册/登录、模型训练与优化授权、相机/相册/麦克风/定位权限、设备与日志信息、用户输入和操作信息、个性化推荐及广告推广等。',
    '本机说明：对话记录、偏好设置与同步账户信息仅保存在本机；浏览器登录后，Cookie 仅保存在本机应用数据中。',
    '完整规则请查阅《隐私政策》。',
  ]),
  'h5-privacy': () => h5Page('隐私政策', [
    '我们非常重视你的个人信息保护。本政策页面当前显示：更新日期 2026 年 12 月 21 日，生效日期 2026 年 12 月 28 日。官方全文：www.doubao.com/legal/privacy-policy',
    '政策目录：收集和使用个人信息、Cookie 等技术、合作方/转移/公开、信息的存储、保护措施、个人信息权利、未成年人条款、修订通知、联系方式。',
    '个人信息权利入口：可在 App「我的—设置—隐私与权限—系统权限」管理授权；隐私相关联系邮箱：Dataprivacy@bytedance.com；官方联系电话 957126。',
    '本机说明：对话、语音、图片等内容仅保存在本机浏览器存储中；登录后请求由本机直接发往 doubao.com。我们不会出售你的个人信息。',
  ]),
  'h5-perm': () => h5Page('应用权限申请与使用情况说明', [
    '为保障豆包产品功能实现与安全稳定运行至目的，我们可能会申请或使用操作系统的相关权限；',
    '为保障你的知情权，我们通过下列列表将产品可能申请、使用的相关操作系统权限进行展示，你可以根据实际需要对相关权限进行管理；',
    '根据产品的升级，申请、使用权限的类型与目的可能会有变动，我们将及时根据这些变动对列表进行调整，以确保您及时获悉权限的申请与使用情况；',
    '请您知悉，我们为业务与产品的功能与安全需要，我们可能会使用第三方及关联方 SDK，这些第三方也可能会申请或使用相关操作系统的权限；',
    'Android 清单示例：录音、摄像头、读写存储、图片/视频读取、蓝牙连接与扫描、位置、通知、日历、应用列表查询、生物识别、附近 Wi-Fi 设备、媒体位置信息等。',
    '官方说明：清单用于告知产品可能申请、使用的权限，具体申请取决于产品功能、使用场景、设备系统与用户授权，不意味着每次启动都会申请全部权限。官方清单：www.doubao.com/legal/permissions',
  ]),
  'h5-use': () => h5Page('使用规范', [
    '更新日期：2025 年 7 月 10 日；生效日期：2025 年 7 月 17 日。官方页面：www.doubao.com/legal/community_guidelines',
    '倡导文明互动、保护隐私、审慎核验 AI 输出；禁止违法内容、侵害他人权益、侵害未成年人权益、滥用平台服务及其他违反公序良俗的行为。',
    '普通问题反馈：feedback@mail.doubao.com；也可在 App「我的—设置—帮助与反馈」提交。',
    '违反上述规范的，平台有权限制相关功能的使用。',
  ]) + '<div class="game-lib-entry" data-games></div>',
  'h5-complaint': () => h5Page('侵权投诉指引', [
    '如认为存在侵犯你合法权益的内容，可先在 App 相应页面举报，再根据系统通知向侵权投诉邮箱 jubao@mail.doubao.com 补充材料；AI 云盘内容及其他侵权情形可按指引直接向该邮箱发送投诉材料。官方指引：www.doubao.com/legal/ip_protection_guideline',
    '常见材料：权利人真实身份和联系方式、权属或侵权初步证据、涉嫌侵权内容链接/截图/定位信息、侵权事实和具体诉求。仅提供内容截图通常不足以证明权属和侵权成立。',
    '注意区分：feedback@mail.doubao.com 用于一般产品反馈，侵权投诉请勿误投到普通反馈邮箱。',
  ]),
  'h5-license': () => h5Page('营业执照', [
    '企业名称：北京春田知韵科技有限公司',
    '统一社会信用代码：91110102MACQD9K640',
    '住所：北京市西城区阜成门外大街31号4层408D',
    '营业执照请通过国家企业信用信息公示系统（www.gsxt.gov.cn）按企业名称或统一社会信用代码核验。',
  ]),
  'h5-icp': () => h5Page('ICP备案信息', [
    'ICP 备案号：<span class="h5-link">京ICP备2023020373号-1</span>',
    '主办单位：北京春田知韵科技有限公司；网站域名：doubao.com。',
    '核验入口：工信部 ICP/IP 地址/域名信息备案管理系统（beian.miit.gov.cn）。ICP 网站备案号不等同于增值电信业务经营许可证。',
  ]),
  'h5-model': () => h5Page('关于豆包大模型', [
    '豆包大模型由北京春田知韵科技有限公司开发，提供文生文、搜索等能力。官方公示页面：www.doubao.com/legal/instructions',
    '算法备案：网信算备110108823483901230031号（豆包大模型算法，应用场景包括今日头条、抖音、剪映、番茄小说、西瓜视频、飞书、豆包等）。',
    '模型备案：Beijing-YunQue-20230821（豆包大模型）。其他模型：Beijing-FuLuGua-20231205（豆包文生图）、Beijing-DouBaoShiPinShengCheng-202503180061（视频生成）、Beijing-DouBaoYinYue-202503180063（音乐）。',
  ]) + '<div class="about-blank-zone" data-about-blank title=""></div>',
  'h5-wen': () => h5Page('京网文〔2024〕4578-215号', [
    '网络文化经营许可证',
    '证号：京网文〔2024〕4578-215号',
    '单位名称：北京春田知韵科技有限公司；住所：北京市西城区阜成门外大街31号4层408D。',
    '首次发证日期：2024 年 11 月 9 日；有效期至 2027 年 11 月 8 日；网站域名：doubao.com；经营范围：利用信息网络经营音乐娱乐产品。',
    '原始公示文件：北京市文化和旅游局（banshi.whlyj.beijing.gov.cn/publish/7241520755970901.pdf）',
  ]),
  'h5-b2': () => h5Page('京B2-20241987', [
    '增值电信业务经营许可证',
    '证号：京B2-20241987（官网页脚写法，「2024」与「1987」之间无第二个连字符）',
    '业务类型：信息服务业务（仅限互联网信息服务）。',
    '核验入口：工信部电信业务市场综合管理信息系统（tsm.miit.gov.cn），可按许可证号或企业名称查询当前状态与电子证照。',
  ]),
};

function showPopMenu(anchor, items) {
  document.querySelector('.pop-menu')?.remove();
  const m = document.createElement('div');
  m.className = 'pop-menu';
  m.innerHTML = items.map((it, i) => `<button class="pop-item${it.danger ? ' danger' : ''}" data-pop="${i}"><svg class="ico18"><use href="#${it.icon}"/></svg><span>${escHtml(it.label)}</span></button>`).join('');
  document.body.appendChild(m);
  const r = anchor.getBoundingClientRect();
  m.style.top = (r.bottom + 6) + 'px';
  m.style.left = Math.max(8, r.right - m.offsetWidth) + 'px';
  m.querySelectorAll('[data-pop]').forEach(b => b.onclick = () => { m.remove(); const it = items[+b.dataset.pop]; it && it.fn && it.fn(); });
  const close = e => { if (!e.target.closest('.pop-menu')) { m.remove(); document.removeEventListener('pointerdown', close); } };
  setTimeout(() => document.addEventListener('pointerdown', close), 0);
}

function toggleDrawer() {
  const appEl = $('#app');
  if (window.innerWidth < 980) {
    appEl.classList.toggle('sb-open');
    $('#dr-scrim').classList.toggle('hidden', !appEl.classList.contains('sb-open'));
  } else {
    appEl.classList.toggle('sb-off');
  }
}

function renderSetPage(dir) {
  const host = $('#set-pages');
  if (!host) return;
  if (!setStack.length) setStack = ['home'];
  const id = setStack[setStack.length - 1] || 'home';
  host.innerHTML = SET_PAGES[id] ? SET_PAGES[id]() : SET_PAGES.home();
  host.scrollTop = 0;
  applyFontScale();
  host.classList.remove('anim-push', 'anim-pop', 'anim-fade');
  if (dir) { void host.offsetWidth; host.classList.add('anim-' + dir); }
}
function openSetPage(id, reset) {
  if (!setStack.length || setStack[0] !== 'home') setStack = ['home'];
  if (reset || id === 'home') setStack = id === 'home' ? ['home'] : ['home', id];
  else if (setStack[setStack.length - 1] !== id) setStack.push(id);
  renderSetPage(reset ? '' : 'push');
}
function setBack() {
  if (setStack.length > 1) setStack.pop();
  renderSetPage('pop');
}
function exitSettings() {
  setStack = ['home'];
  switchView(navPrevView && navPrevView !== 'settings' ? navPrevView : 'home');
}

/* 安卓实体返回键（Flutter WebView 壳调用）：处理一层逻辑返回，返回 true 表示已消费 */
window.__miniBack = () => {
  const vis = s => { const el = $(s); return el && !el.classList.contains('hidden'); };
  if (vis('#ov-callend')) { $('#ov-callend').classList.add('hidden'); return true; }
  if (vis('#ov-confirm')) { $('#ov-confirm').classList.add('hidden'); return true; }
  if (vis('#ov-call')) { closeCall(); return true; }
  if (vis('#ov-sync')) { closeSync(); return true; }
  if (vis('#ov-camera')) { closeCamera(); return true; }
  if (vis('#ov-crop')) { closeCrop(); return true; }
  if (vis('#ov-games')) { closeGames(); return true; }
  if (vis('#ov-picker')) { closePicker(); return true; }
  if (vis('#ov-account')) { closeAccountSheet(); return true; }
  if (vis('#ov-model')) { closeModelSheet(); return true; }
  const sbEl = $('#sidebar');
  if (sbEl && sbEl.classList.contains('dr-searching')) {
    const inp = $('#sb-search-input'); if (inp) inp.value = '';
    sbEl.classList.remove('dr-searching');
    $('#dr-searchrow')?.classList.add('hidden');
    renderChatList('');
    return true;
  }
  if (window.innerWidth < 980 && $('#app')?.classList.contains('sb-open')) {
    $('#app').classList.remove('sb-open');
    $('#dr-scrim')?.classList.add('hidden');
    return true;
  }
  if (state.view === 'settings') {
    if (setStack.length > 1) setBack(); else exitSettings();
    return true;
  }
  if (state.view && state.view !== 'home') { switchView(backTarget()); return true; }
  return false;
};
function renderFindResults(q) {
  const box = $('#find-results');
  if (!box) return;
  const kw = (q || '').trim();
  if (!kw) { box.innerHTML = '<div class="empty-state" style="padding-top:16vh"><p>输入关键词查找对话</p></div>'; return; }
  const rows = [];
  state.chats.filter(c => c.id !== 'main').forEach(c => { const hit = (c.msgs || []).find(m => (m.text || '').includes(kw)); if (!c.title.includes(kw) && !hit) return; const snip = (!c.title.includes(kw) && hit) ? `<small>${escHtml((hit.text || '').slice(0, 40))}</small>` : ''; rows.push(`<button class="s-row plain" data-open-chat="${escHtml(c.id)}"><span class="dr-conv-ic"><svg class="ico16"><use href="#i-chat"/></svg></span><span class="s-label">${escHtml(c.title)}${snip}</span><span class="s-val">本地</span></button>`); });
  state.syncedChats.filter(c => c.title.includes(kw)).forEach(c => rows.push(`<button class="s-row" data-open-svc="${escHtml(c.id)}"><span class="dr-conv-ic"><svg class="ico16"><use href="#i-chat"/></svg></span><span class="s-label">${escHtml(c.title)}</span><span class="s-val">网页版</span></button>`));
  box.innerHTML = rows.length ? `<div class="set-card">${rows.join('')}</div>` : '<div class="empty-state" style="padding-top:16vh"><p>没有找到相关对话</p></div>';
}
function openSystemSettings() {
  if (nativeBridge()) {
    try { window.MiniBridge.postMessage(JSON.stringify({ action: 'openAppSettings' })); return; } catch {}
  }
  toast('演示环境无法跳转系统设置');
}
async function clipReadOnce() {
  try {
    const t = await navigator.clipboard?.readText?.();
    if (t && t.trim()) {
      const inp = $('#input');
      if (inp) { inp.value = inp.value ? (inp.value + t) : t; autoGrow(); inp.focus(); }
      toast('已读取剪贴板内容并填入输入框');
    } else toast('剪贴板为空或无读取权限');
  } catch { toast('剪贴板读取被系统限制，可长按输入框粘贴'); }
}
function bindSetPageOnce() {
  const host = $('#set-pages');
  if (!host || host._bound) return;
  host._bound = true;
  host.addEventListener('click', e => {
    const swBtn = e.target.closest('[data-sw]');
    if (swBtn) {
      const k = swBtn.dataset.sw;
      setSw(k, !effSw(k));
      swBtn.classList.toggle('on', effSw(k));
      if (k === 'compliance') toast(effSw(k) ? '已确认素材合规承诺' : '已取消确认');
      if (k === 'clipRead' && effSw(k)) clipReadOnce();
      if (k === 'cookieRemote') toast(effSw(k) ? '已开启远程 Cookie 同步' : '已关闭：不再从浏览器导入登录 Cookie');
      if (k === 'helpImprove' || k === 'personalRec') toast(effSw(k) ? '已开启（本机保存）' : '已关闭（本机保存）');
      if (setStack[setStack.length - 1] === 'home') renderSetPage();
      return;
    }
    const back = e.target.closest('[data-setback]');
    if (back) {
      if (setStack.length <= 1) exitSettings();
      else setBack();
      return;
    }
    const radio = e.target.closest('[data-radio-group]');
    if (radio) {
      const g = radio.dataset.radioGroup, v = radio.dataset.radioVal;
      if (g === 'defchat') state.settings.defModelChat = v;
      else if (g === 'defwork') state.settings.defModelWork = v;
      else if (g === 'msgbeh') state.settings.msgBehavior = v;
      else if (g === 'enterbeh') state.settings.sw.enterSend = v === '发送';
      saveSettings();
      toast('已保存：' + v);
      renderSetPage();
      return;
    }
    const vtab = e.target.closest('[data-voice-tab]');
    if (vtab) { voiceTab = vtab.dataset.voiceTab; renderSetPage(); return; }
    const vpick = e.target.closest('[data-voice-pick]');
    if (vpick) { state.settings.voiceName = vpick.dataset.voicePick; state.settings.voice = vpick.dataset.voicePick; saveSettings(); toast('音色已切换：' + vpick.dataset.voicePick); renderSetPage(); return; }
    const apick = e.target.closest('[data-avatar-pick]');
    if (apick) { state.settings.avatarPick = apick.dataset.avatarPick; saveSettings(); refreshBotFaces(); renderSetPage(); return; }
    const stab = e.target.closest('[data-sub-tab]');
    if (stab) { state.settings.subTab = stab.dataset.subTab; state.settings.subPlan = 0; saveSettings(); renderSetPage(); return; }
    const ppick = e.target.closest('[data-plan-pick]');
    if (ppick) { state.settings.subPlan = +ppick.dataset.planPick; saveSettings(); renderSetPage(); return; }
    const themeC = e.target.closest('[data-theme-choice]');
    if (themeC) { state.settings.theme = themeC.dataset.themeChoice; saveSettings(); applyTheme(); renderSetPage(); return; }
    const openChatEl = e.target.closest('[data-open-chat]');
    if (openChatEl) { openChat(openChatEl.dataset.openChat); return; }
    const openSvcEl = e.target.closest('[data-open-svc]');
    if (openSvcEl) { const c = state.syncedChats.find(x => x.id === openSvcEl.dataset.openSvc); if (c) openWebChat(c); return; }
    const blank = e.target.closest('[data-about-blank]');
    if (blank) { openVia('', 'settings'); return; }
    const gamesEl = e.target.closest('[data-games]');
    if (gamesEl) { openGames(); return; }
    const nav = e.target.closest('[data-nav]');
    if (nav) { openSetPage(nav.dataset.nav); return; }
    const actEl = e.target.closest('[data-act]');
    if (!actEl) return;
    const a = actEl.dataset.act;
    if (a === 'sethome') exitSettings();
    else if (a === 'set-more') showPopMenu(actEl, [
      { icon: 'i-trash', label: '删除聊天记录', danger: true, fn: () => showConfirm('删除聊天记录', '确定删除全部聊天记录吗？此操作不可恢复。', '删除', true, () => { state.syncedChats.forEach(c => deletedSyncedIds.add(String(c.id))); persistSyncedMarks(); state.chats = state.chats.filter(c => c.id === 'main'); state.chats.forEach(c => { c.msgs = []; }); state.syncedChats = []; state.activeId = 'main'; saveChats(); renderChatList(''); renderMsgs(); toast('聊天记录已删除'); }) },
      { icon: 'i-warn', label: '举报', fn: () => openSetPage('feedback') },
      { icon: 'i-share', label: '分享', fn: async () => { const link = 'https://www.doubao.com/chat/'; if (navigator.share) { try { await navigator.share({ title: '豆包', text: '来和豆包聊聊', url: link }); return; } catch (e) {} } copyText(link); toast('豆包链接已复制'); } },
    ]);
    else if (a === 'acct-sheet') openAccountSheet();
    else if (a === 'switch-acct') openAccountSheet();
    else if (a === 'logout') showConfirm('退出登录', '退出后可随时重新登录。', '退出登录', true, doLogout);
    else if (a === 'official') openExternal('https://www.doubao.com/chat/');
    else if (a === 'default-mode') { state.settings.defaultMode = state.settings.defaultMode === '工作' ? '对话' : '工作'; saveSettings(); renderSetPage(); }
    else if (a === 'clean') { const freed = cleanCacheData(); toast(freed > 0.005 ? '已清理 ' + fmtMB(freed) + ' 缓存' : '没有可清理的缓存'); renderSetPage(); }
    else if (a === 'clean-temp') clearNativeStorage('temp');
    else if (a === 'clean-web') clearNativeStorage('web');
    else if (a === 'update') toast('已是最新版本 17.0.0');
    else if (a === 'sync-open') { if (window.MiniBridge && window.MiniBridge.postMessage) nativeOpenLogin(); else openSync(); }
    else if (a === 'newtopic-go') newChat();
    else if (a === 'sub-menu') { const m = $('#sub-pop'); if (m) m.classList.toggle('hidden'); }
    else if (a === 'sub-about') { const m = $('#sub-pop'); if (m) m.classList.add('hidden'); openSetPage('h5-model'); }
    else if (a === 'sub-buy') { toast('请在网页版豆包完成订阅开通'); openVia('https://www.doubao.com/chat/'); }
    else if (a === 'gift-buy') { toast('请在网页版豆包购买礼品卡'); openVia('https://www.doubao.com/chat/'); }
    else if (a === 'gift-redeem') { const v = ($('#gift-code')?.value || '').trim(); toast(v ? '兑换码无效，请检查后重试' : '请输入礼品卡兑换码'); }
    else if (a === 'avatar-save') { refreshBotFaces(); toast('形象已保存'); }
    else if (a === 'avatar-change') openSetPage('voice');
    else if (a === 'voice-use') toast('已使用音色：' + state.settings.voiceName);
    else if (a === 'voice-clone') { toast('声音克隆需在网页版录制约 10 秒音频生成'); openVia('https://www.doubao.com/chat/'); }
    else if (a === 'font-preview') { switchView('chat'); toast('当前字号：' + ['小', '标准', '大'][state.settings.fontScale]); }
    else if (a === 'instr-save') { state.settings.customInstr = $('#custom-instr')?.value || ''; saveSettings(); toast('自定义指令已保存'); }
    else if (a === 'memory-manage') openSetPage('memorylist');
    else if (a === 'memory-clear') showConfirm('清除全部记忆', '清除后豆包将不再记住你的偏好。', '清除', true, () => { setSw('memory', false); toast('记忆已清除'); renderSetPage(); });
    else if (a === 'notify-sys') showConfirm('系统推送通知', '去开启后，可在系统设置中允许豆包发送通知。', '去设置', false, () => openSystemSettings());
    else if (a === 'privacy-soon') toast('该功能暂未开放');
    else if (a === 'share-copy') { copyText('https://www.doubao.com/chat/' + (actEl.dataset.sid || '')); toast('对话链接已复制'); }
    else if (a === 'perm') {
      const label = actEl.querySelector('.s-label')?.textContent || '权限';
      const descMap = { '相机权限': '相机权限用于拍摄照片、扫码与视频通话。关闭后，将无法使用相应拍照功能。', '存储权限': '存储权限用于在应用内相册选择器读取照片。', '麦克风权限': '麦克风权限用于语音输入与通话。', '位置权限': '位置权限用于本地化服务推荐。', '推送通知': '推送通知用于接收对话消息与定时任务提醒。' };
      showConfirm('授权权限', descMap[label] || '关闭后，将无法使用相应功能。', '去设置', false, () => openSystemSettings());
    }
    else if (a === 'wm-doc') { state.settings.wmDoc = state.settings.wmDoc === '有水印' ? '无水印（公众账号）' : '有水印'; saveSettings(); renderSetPage(); }
    else if (a === 'wm-img') { state.settings.wmImg = state.settings.wmImg === '有水印' ? '无水印（公众账号）' : '有水印'; saveSettings(); renderSetPage(); }
    else if (a === 'minor-contact') openSetPage('minor');
    else if (a === 'wallet-bill') toast('暂无账单记录');
    else if (a === 'wallet-pay') showConfirm('支付设置', '支付方式与自动续费请在网页版豆包中管理。', '去网页版', false, () => openVia('https://www.doubao.com/chat/'));
    else if (a === 'device-connect') { toast('电脑连接请在网页版豆包操作'); openVia('https://www.doubao.com/chat/'); }
    else if (a === 'device-soon') toast('专属云电脑即将推出');
    else if (a === 'device-kick') showConfirm('退出该设备', '退出后该设备将无法登录当前账号。', '退出', true, () => { const nm = actEl.dataset.dname; const pf = state.profile; if (pf && pf.devices) { pf.devices = pf.devices.filter(d => d.name !== nm); store.set('profile', pf); } toast('已退出该设备'); renderSetPage(); });
    else if (a === 'cloud-use') { newChat(); $('#input').value = '使用云电脑帮我：'; autoGrow(); }
    else if (a === 'cloud-prompt') { newChat(); $('#input').value = actEl.dataset.prompt || ''; autoGrow(); }
    else if (a === 'help-service') openSetPage('feedback');
    else if (a === 'feedback-send') { const v = ($('#feedback-text')?.value || '').trim(); if (!v) { toast('请填写反馈内容'); } else { const fb = store.get('feedbacks', []); fb.unshift({ t: v, ts: Date.now() }); store.set('feedbacks', fb); toast('反馈已提交，感谢反馈'); setBack(); } }
  });
  host.addEventListener('input', e => {
    if (e.target.id === 'find-input') renderFindResults(e.target.value);
    const range = e.target.closest('[data-range]');
    if (range) {
      const k = range.dataset.range, v = +range.value;
      state.settings[k] = v; saveSettings();
      const valEl = range.closest('.slider-row')?.querySelector('.sl-val');
      if (valEl) valEl.textContent = '默认 ' + v;
      if (k === 'fontScale') applyFontScale();
    }
  });
}

function themeModeLabel() {
  const t = (state.settings && state.settings.theme) || 'light';
  return t === 'dark' ? '深色' : t === 'auto' ? '跟随系统' : '浅色';
}
let themeMqBound = false;
function bindThemeSystemListener() {
  if (themeMqBound || !window.matchMedia) return;
  themeMqBound = true;
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  const onCh = () => { if (state.settings && state.settings.theme === 'auto') applyTheme(); };
  if (mq.addEventListener) mq.addEventListener('change', onCh);
  else if (mq.addListener) mq.addListener(onCh);
}
function applyTheme() {
  const t = (state.settings && state.settings.theme) || 'light';
  const dark = t === 'auto' ? !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) : t === 'dark';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  bindThemeSystemListener();
  if (nativeBridge()) {
    try { window.MiniBridge.postMessage(JSON.stringify({ action: 'shellTheme', dark })); } catch {}
  }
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
      var av=pick(jj,['avatar_url','avatarUrl','avatar_image_url','head_url','avatar','head_img','headImg','profile_image_url','portrait_url']);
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
  alert('豆包同步：账户「'+(out.profile.name||'未识别，请确认已登录')+'」，对话 '+out.conversations.length+' 条'+(out.currentConversation?('，当前对话 '+out.currentConversation.messages.length+' 条消息'):'')+'。\\n数据已复制到剪贴板，如未自动回传，请回到豆包粘贴应用。');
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
  return out.slice(0, 200);
}
function setSyncStatus(txt, isErr) {
  const el = $('#sync-status');
  if (!el) return;
  el.textContent = txt || '';
  el.classList.toggle('err', !!isErr);
}
/* ---------------- 应用内直连（原生桥 + 浏览器登录 Cookie） ----------------
   登录在内嵌浏览器完成，Cookie 经原生层导入到 state.settings.cookie；
   接口请求由原生代理携带 Cookie 直发 doubao.com。 */
const DBX_UP = 'https://www.doubao.com';
const DBX_CFG = {
  deviceId: '854749611058841', webId: '7696568307852379690', teaUuid: '',
  pcVersion: '2.32.5', chromiumVersion: '147.0.7727.149', imPcVersion: '3.51.4',
  botId: '7338286299411103781',
};
const DBX_REQUIRED = ['sessionid', 'sessionid_ss', 'sid_tt', 'sid_guard', 'uid_tt', 'uid_tt_ss', 'ttwid', 'passport_csrf_token'];
function dbxUuid() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; const v = c === 'x' ? r : (r & 0x3 | 0x8); return v.toString(16); });
}
const dbxTabId = dbxUuid();
function dbxUA() {
  return 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/' + DBX_CFG.chromiumVersion + ' Safari/537.36 SamanthaDoubao/' + DBX_CFG.pcVersion;
}
function dbxBrowserUA() {
  return 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/' + DBX_CFG.chromiumVersion + ' Safari/537.36';
}
function dbxFp() { return 'verify_' + DBX_CFG.deviceId; }
function dbxParseCookies(raw) {
  const out = {};
  String(raw || '').split(';').forEach(part => {
    const i = part.indexOf('=');
    if (i <= 0) return;
    const k = part.slice(0, i).trim(), v = part.slice(i + 1).trim();
    if (k && v) out[k] = v;
  });
  return out;
}
function hasDirectCookie() {
  const m = dbxParseCookies((state.settings && state.settings.cookie) || '');
  return !!m.sessionid;
}
function dbxMissingCookies() {
  const m = dbxParseCookies((state.settings && state.settings.cookie) || '');
  return DBX_REQUIRED.filter(k => !m[k]);
}
function dbxDesktopQuery() {
  const c = DBX_CFG;
  const pairs = [
    ['aid', '582478'], ['real_aid', '582478'], ['channel', 'win'],
    ['chromium_version', c.chromiumVersion], ['client_platform', 'pc_client'],
    ['device_id', c.deviceId], ['device_platform', 'web'],
    ['doubao_device_platform', 'desktop'], ['doubao_pc_version', c.pcVersion],
    ['fp', dbxFp()], ['language', 'zh'], ['pc_version', c.pcVersion],
    ['pkg_type', 'release_version'], ['region', 'CN'], ['runtime', 'web'],
    ['runtime_version', '3.41.2'], ['samantha_web', '1'], ['sys_region', 'CN'],
    ['tea_uuid', c.teaUuid || c.deviceId], ['tz_name', 'Asia/Shanghai'],
    ['use-olympus-account', '1'], ['version_code', '20800'], ['web_id', c.webId],
    ['web_platform', 'desktop'], ['web_tab_id', dbxTabId],
  ];
  const sp = new URLSearchParams();
  pairs.forEach(([k, v]) => sp.append(k, v));
  return sp.toString();
}
function dbxImQuery() {
  const c = DBX_CFG;
  const sp = new URLSearchParams({
    version_code: '20800', language: 'zh', device_platform: 'web',
    aid: '497858', real_aid: '497858', pkg_type: 'release_version',
    device_id: c.deviceId, pc_version: c.imPcVersion,
    doubao_device_platform: 'web', doubao_pc_version: c.imPcVersion,
    web_id: c.webId, tea_uuid: c.teaUuid || c.deviceId,
    region: 'CN', sys_region: 'CN', samantha_web: '1', web_platform: 'browser',
    'use-olympus-account': '1', web_tab_id: dbxTabId,
  });
  return sp.toString();
}
function dbxImHeaders(extra) {
  return Object.assign({
    'User-Agent': dbxUA(),
    'Accept': 'application/json, text/plain, */*',
    'Content-Type': 'application/json; encoding=utf-8',
    'Origin': DBX_UP,
    'Referer': DBX_UP + '/chat/',
    'agw-js-conv': 'str',
  }, extra || {});
}

/* 原生请求代理：Cookie 由原生层从浏览器 CookieManager 注入 */
let __apiSeq = 0;
const __apiPending = new Map(), __apiStreams = new Map();
window.__apiResult = (id, status, body) => { const p = __apiPending.get(id); if (!p) return; __apiPending.delete(id); p({ status, body }); };
window.__apiChunk = (id, chunk, done, status) => {
  const smp = __apiStreams.get(id); if (!smp) return;
  if (chunk) smp.onChunk(chunk);
  if (done) { __apiStreams.delete(id); smp.onDone(status); }
};
function nativeApi(url, { method = 'GET', headers = {}, body = null, bodyB64 = null, stream = false, onChunk = null, timeoutMs = 45000 } = {}) {
  return new Promise(resolve => {
    if (!(window.MiniBridge && window.MiniBridge.postMessage)) { resolve({ status: 0, body: '' }); return; }
    const id = 'a' + (++__apiSeq) + '_' + Date.now().toString(36);
    if (stream) {
      __apiStreams.set(id, { onChunk: onChunk || (() => {}), onDone: st => resolve({ status: st, body: '' }) });
    } else {
      __apiPending.set(id, resolve);
      setTimeout(() => { if (__apiPending.delete(id)) resolve({ status: 0, body: '' }); }, timeoutMs);
    }
    try { window.MiniBridge.postMessage(JSON.stringify({ action: 'api', id, url, method, headers, body, bodyB64, stream })); }
    catch { resolve({ status: 0, body: '' }); }
  });
}
async function dbxPostIm(pathname, body) {
  if (!hasDirectCookie()) throw new Error('尚未登录，请先在浏览器中登录豆包');
  const url = DBX_UP + pathname + '?' + dbxImQuery();
  const r = await nativeApi(url, { method: 'POST', headers: dbxImHeaders(), body: JSON.stringify(body) });
  if (!r.status) throw new Error('连接豆包接口失败（网络不可达）');
  let payload;
  try { payload = JSON.parse(r.body); } catch { throw new Error(pathname + ' 返回非 JSON'); }
  if (payload.status_code !== undefined && payload.status_code !== 0)
    throw new Error(pathname + ' status_code=' + payload.status_code + ' ' + (payload.status_desc || ''));
  return payload;
}
function dbxParseRecent(payload) {
  const rc = (((payload || {}).downlink_body || {}).pull_recent_conv_chain_downlink_body) || {};
  const out = [], seen = new Set();
  for (const cell of rc.cells || []) {
    const conv = (cell && cell.conversation) || {};
    const id = String(conv.conversation_id || '');
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      title: String(conv.name || '未命名对话'),
      url: DBX_UP + '/chat/' + id,
      updatedAt: Number(conv.update_time || 0) || 0,
      createdAt: Number(conv.create_time || 0) || 0,
      messageCount: Array.isArray(conv.messages) ? conv.messages.length : 0,
      botType: conv.bot_type || 0,
    });
  }
  return out;
}
async function dbxRecentConversations(limit = 120) {
  const want = Math.min(Math.max(limit | 0, 1), 400);
  const merged = [], seen = new Set();
  let cursor = 0;
  for (let page = 0; page < 4; page++) {
    const body = await dbxPostIm('/im/chain/recent_conv', {
      cmd: 3200,
      uplink_body: {
        pull_recent_conv_chain_uplink_body: {
          conv_version: cursor, limit: Math.min(100, want),
          message_count_per_conv: 1, ext: {}, api_version: 1, direction: 3,
          option: { not_need_message: false, need_complete_conversation: true, need_coco_conversation: true, need_coco_bot: true, pc_pin_query_type: 0 },
        },
      },
      sequence_id: dbxUuid(), channel: 2, version: '1',
    });
    const batch = dbxParseRecent(body);
    let added = 0;
    for (const c of batch) if (!seen.has(c.id)) { seen.add(c.id); merged.push(c); added++; }
    if (merged.length >= want || !added) break;
    const rc = (((body || {}).downlink_body || {}).pull_recent_conv_chain_downlink_body) || {};
    const next = rc.next_conv_version != null ? rc.next_conv_version : (rc.next_version != null ? rc.next_version : (rc.next_cursor != null ? rc.next_cursor : rc.cursor));
    if (next == null || String(next) === String(cursor)) break;
    cursor = next;
  }
  return merged.slice(0, want);
}
async function dbxConversationInfo(conversationId) {
  const body = await dbxPostIm('/im/conversation/info', {
    cmd: 1110,
    uplink_body: { get_conv_info_uplink_body: { conversation_id: String(conversationId), ext: { cold_start: 'true' }, bot_id: '', conversation_type: 3, option: { need_bot_info: true } } },
    sequence_id: dbxUuid(), channel: 2, version: '1',
  });
  const ci = (((body || {}).downlink_body || {}).get_conv_info_downlink_body) || {};
  const info = ci.conversation_info || {};
  return {
    id: String(info.conversation_id || conversationId),
    title: String(info.name || ''),
    botType: info.bot_type || 0,
    botInfo: ci.bot_info || null,
  };
}
function dbxParseImMessage(msg) {
  if (!msg || typeof msg !== 'object') return null;
  const contentType = msg.content_type || 0;
  const rawContent = msg.content === undefined ? '' : msg.content;
  const blocks = Array.isArray(msg.content_block) ? msg.content_block : [];
  const result = {
    messageId: String(msg.message_id || ''),
    replyId: String(msg.reply_id || ''),
    role: Number(msg.user_type) === 1 ? 'user' : 'assistant',
    text: '', images: [], ts: Number(msg.create_time || 0) || 0,
  };
  if (contentType === 9999 && blocks.length) {
    const texts = [];
    let thinking = '';
    for (const block of blocks) {
      if (!block || typeof block !== 'object') continue;
      const bc = block.content || {};
      if (block.block_type === 10000) {
        const t = ((bc.text_block || {}).text || '');
        if (t) texts.push(t);
      } else if (block.block_type === 10040) {
        const tb = bc.thinking_block || {};
        if (Number(tb.status) === 2 && tb.thinking_content) thinking = tb.thinking_content;
      } else if (block.block_type === 10052) {
        for (const att of ((bc.attachment_block || {}).attachments || [])) {
          if (att.type === 1) {
            const u = ((((att.image || {}).image_ori || {}).url) || '');
            if (u) result.images.push(u);
          } else if (att.type === 3) {
            const fname = (((att.file || {}).name) || '');
            if (fname) texts.push('📎 附件: ' + fname);
          }
        }
      } else if (block.block_type === 2074) {
        const cb = bc.creation_block || bc;
        for (const creation of (cb.creations || [])) {
          const u = ((((creation.image_raw || {}).url)) || ((((creation.image || {}).image_raw || {}).url)) || '');
          if (u) result.images.push(u);
        }
      }
    }
    result.text = (thinking ? '💭 思考过程:\n' + thinking + '\n\n---\n' : '') + texts.join('\n');
    return (result.text || result.images.length) ? result : null;
  }
  let parsed = null;
  if (typeof rawContent === 'string' && rawContent) {
    try { parsed = JSON.parse(rawContent); } catch { result.text = rawContent; return result.text ? result : null; }
  } else if (rawContent && typeof rawContent === 'object') parsed = rawContent;
  if (!parsed) return null;
  if (contentType === 1 || contentType === 10000 || contentType === 2001) {
    result.text = String(parsed.text || '');
    for (const img of (parsed.images || []))
      if (img && typeof img === 'object') { const u = img.url || ((img.image_ori || {}).url) || ''; if (u) result.images.push(u); }
      else if (typeof img === 'string') result.images.push(img);
  } else {
    result.text = String(parsed.text || parsed.title || '');
    for (const img of (parsed.images || []))
      if (img && typeof img === 'object') { const u = img.url || ((img.image_ori || {}).url) || ''; if (u) result.images.push(u); }
  }
  return (result.text || result.images.length) ? result : null;
}
async function dbxConversationMessages(conversationId, limit = 50) {
  const collected = [];
  const seen = new Set();
  let anchor = 9007199254740991;
  for (let page = 0; page < 3; page++) {
    const body = await dbxPostIm('/im/chain/single', {
      cmd: 3100,
      uplink_body: {
        pull_singe_chain_uplink_body: {
          conversation_id: String(conversationId), anchor_index: anchor,
          conversation_type: 3, direction: 1, limit: Math.min(Math.max(limit | 0, 1), 100),
          ext: {}, filter: { index_list: [] },
          evaluate_ab_params: '', evaluate_common_params: '',
          option: { lazy_load_strategy: 0 },
        },
      },
      sequence_id: dbxUuid(), channel: 2, version: '1',
    });
    const sc = (((body || {}).downlink_body || {}).pull_singe_chain_downlink_body) || {};
    const rawMessages = sc.messages || [];
    if (!rawMessages.length) break;
    const indexes = [];
    let added = 0;
    for (const msg of rawMessages) {
      const mid = String((msg && msg.message_id) || '');
      if (mid && seen.has(mid)) continue;
      if (mid) seen.add(mid);
      const parsed = dbxParseImMessage(msg);
      if (parsed) { collected.push(parsed); added++; }
      const ix = Number(msg && msg.index_in_conv);
      if (Number.isFinite(ix)) indexes.push(ix);
    }
    if (!sc.has_more || !indexes.length || added === 0) break;
    const next = Math.min(...indexes) - 1;
    if (next < 0 || next >= anchor) break;
    anchor = next;
  }
  collected.sort((a, b) => a.ts - b.ts);
  return collected;
}
async function dbxDeleteConversation(conversationId) {
  return dbxPostIm('/im/conversation/batch_del_user_conv', {
    cmd: 4171,
    uplink_body: { batch_delete_user_conversation_uplink_body: { conversation_id: [String(conversationId)], delete_all: false, conversation_type: 3 } },
    sequence_id: dbxUuid(), channel: 2, version: '1',
  });
}
async function dbxCheckSendLimit() {
  try {
    const body = await dbxPostIm('/im/message/send_rate_limit', {
      cmd: 2260,
      uplink_body: { check_message_send_rate_limit_uplink_body: {} },
      sequence_id: dbxUuid(), channel: 2, version: '1',
    });
    const dl = (((body || {}).downlink_body || {}).check_message_send_rate_limit_downlink_body) || {};
    return { isLimit: !!dl.is_limit, limitTime: Number(dl.limit_time) || 0, limitTips: String(dl.limit_tips || '') };
  } catch { return null; }
}
function dbxDeepPick(obj, keys, depth) {
  depth = depth || 0;
  if (!obj || typeof obj !== 'object' || depth > 6) return '';
  if (Array.isArray(obj)) { for (const v of obj) { const r = dbxDeepPick(v, keys, depth + 1); if (r) return r; } return ''; }
  for (const k of keys) { const v = obj[k]; if ((typeof v === 'string' && v) || (typeof v === 'number' && v)) return String(v); }
  for (const v of Object.values(obj)) { const r = dbxDeepPick(v, keys, depth + 1); if (r) return r; }
  return '';
}
function dbxAvatarUrl(j) {
  const okUrl = u => typeof u === 'string' && (/^https?:\/\//.test(u) || /^data:image\//.test(u));
  const keys = ['avatar_url', 'avatarUrl', 'origin_url', 'avatar_image_url', 'avatar_thumb_url', 'avatar_thumb', 'head_url', 'head_img', 'headImg', 'profile_image_url', 'profile_photo_url', 'portrait_url', 'icon_url', 'user_avatar_url', 'mini_avatar_url', 'avatar'];
  const direct = dbxDeepPick(j, keys);
  if (okUrl(direct)) return direct;
  const find = (o, d) => {
    if (!o || typeof o !== 'object' || d > 6) return '';
    if (Array.isArray(o)) { for (const v of o) { const r = find(v, d + 1); if (r) return r; } return ''; }
    // 网页版 profile_brief 头像在 image.origin_url（CI 探针确证）
    for (const k of ['image', 'avatar', 'head_img', 'avatar_info', 'user_avatar']) {
      const v = o[k];
      if (v && typeof v === 'object') {
        const u = dbxDeepPick(v, ['origin_url', 'url', 'src', 'uri', 'https_url', 'image_url']);
        if (okUrl(u)) return u;
      }
    }
    for (const v of Object.values(o)) { const r = find(v, d + 1); if (r) return r; }
    return '';
  };
  return find(j, 0);
}
function dbxExtractProfile(j) {
  const name = dbxDeepPick(j, ['nickname', 'nick_name', 'nickName', 'nick', 'user_nickname', 'screen_name', 'show_name', 'user_name', 'userName', 'display_name', 'displayName', 'user_display_name', 'name']);
  const avatarUrl = dbxAvatarUrl(j);
  const phone = dbxDeepPick(j, ['phone', 'mobile', 'phone_number', 'mobile_phone']);
  const userId = dbxDeepPick(j, ['user_id', 'user_id_str', 'uid', 'sec_uid', 'doubao_id', 'doubaoId']);
  const bio = dbxDeepPick(j, ['bio', 'description', 'signature', 'intro']);
  let plan = dbxDeepPick(j, ['plan_name', 'plan', 'subscription_type', 'sub_name', 'vip_type', 'member_type']);
  if (!plan) { const blob = JSON.stringify(j).slice(0, 8000); if (/专业版|pro版/i.test(blob)) plan = '专业版'; else if (/免费版/.test(blob)) plan = '免费版'; }
  if (/专业|pro/i.test(plan) && !/免费/.test(plan)) plan = '专业版'; else if (/免费/.test(plan)) plan = '免费版';
  const out = {};
  if (name) out.name = name;
  if (/^https?:\/\//.test(avatarUrl || '') || /^data:image\//.test(avatarUrl || '')) out.avatarUrl = avatarUrl;
  if (phone) out.phone = phone;
  if (userId) out.doubaoId = String(userId);
  if (bio) out.bio = bio;
  if (plan) out.plan = plan;
  return (out.name || out.avatarUrl || out.phone || out.doubaoId) ? out : null;
}
async function dbxAlicePost(path, body) {
  const r = await nativeApi(DBX_UP + path, { method: 'POST', headers: dbxImHeaders(), body: JSON.stringify(body || {}) });
  if (!r || r.status < 200 || r.status >= 300) throw new Error(path + ' HTTP ' + (r && r.status));
  return JSON.parse(r.body);
}
async function dbxGetProfile() {
  // 官方网页版资料接口（chat bundle ProfileApiService 确证）：
  // POST /alice/profile/self_brief {avatar_format} 与 /alice/profile/self {visit_id, avatar_format}
  // 响应 data.profile_brief 为资料主体；另有 /alice/user/get_account_info。
  let merged = null;
  const tries = [
    ['/alice/profile/self_brief', { avatar_format: 'png' }],
    ['/alice/profile/self', { visit_id: '', avatar_format: 'png' }],
    ['/alice/user/get_account_info', {}],
  ];
  for (const [path, body] of tries) {
    try {
      const j = await dbxAlicePost(path, body);
      const p = j && dbxExtractProfile(j);
      if (p) {
        merged = merged ? Object.assign(merged, p) : p;
        if (merged.name && merged.avatarUrl && merged.phone) break;
      }
    } catch {}
  }
  if (merged && (merged.name || merged.avatarUrl || merged.phone)) return merged;
  try {
    const pref = await dbxPostIm('/samantha/user/preference/get', {});
    const p1 = dbxExtractProfile(pref);
    if (p1) return p1;
  } catch {}
  const candidates = [
    DBX_UP + '/api/user/info?aid=497858',
    DBX_UP + '/samantha/user/info?aid=497858',
    DBX_UP + '/api/user/profile?aid=497858',
  ];
  for (const url of candidates) {
    try {
      const r = await nativeApi(url, { method: 'GET', headers: dbxImHeaders() });
      if (r.status < 200 || r.status >= 300) continue;
      const j = JSON.parse(r.body);
      const p = j && dbxExtractProfile(j);
      if (p) return p;
    } catch {}
  }
  return null;
}
function dbxCollectPools(node, pools, seen, depth) {
  depth = depth || 0;
  if (!node || typeof node !== 'object' || depth > 8) return;
  if (Array.isArray(node)) { node.forEach(n => dbxCollectPools(n, pools, seen, depth + 1)); return; }
  if (node.used_percent !== undefined && node.used_percent !== null) {
    const name = String(node.name || node.title || node.pool_name || node.quota_name || node.package_name || '额度池');
    const key = name + '|' + node.used_percent + '|' + (node.end_time || '');
    if (!seen.has(key)) {
      seen.add(key);
      pools.push({ name, usedPercent: Number(node.used_percent) || 0, endTime: node.end_time ? Number(node.end_time) : 0 });
    }
  }
  Object.values(node).forEach(v => dbxCollectPools(v, pools, seen, depth + 1));
}
function dbxParseQuota(payload) {
  const pools = [];
  dbxCollectPools(payload, pools, new Set());
  return pools.slice(0, 20);
}
async function dbxGetQuota() {
  const headers = dbxImHeaders();
  const m = dbxParseCookies((state.settings && state.settings.cookie) || '');
  const csrf = m.passport_csrf_token || m.passport_csrf_token_default;
  if (csrf) headers['x-tt-passport-csrf-token'] = csrf;
  const out = { pools: [], summary: null, overview: null };
  for (const pth of ['/alice/commerce/sale/subscription/quota/summary/', '/alice/commerce/sale/subscription/overview/']) {
    try {
      const r = await nativeApi(DBX_UP + pth + '?' + dbxImQuery(), { method: 'POST', headers, body: '{}' });
      if (r.status < 200 || r.status >= 300) continue;
      const j = JSON.parse(r.body);
      if (pth.includes('summary')) out.summary = j; else out.overview = j;
      for (const pl of dbxParseQuota(j))
        if (!out.pools.some(x => x.name === pl.name && x.usedPercent === pl.usedPercent)) out.pools.push(pl);
    } catch {}
  }
  if (!out.summary && !out.overview && !out.pools.length) return null;
  return out;
}
const DBX_MODES = {
  'doubao-fast': { modelItemKey: '0', modeId: '1', conversationMode: 1, agentMode: 2, reasoningEffort: 3 },
  'doubao-expert': { modelItemKey: '3', modeId: '1', conversationMode: 1, agentMode: 2, reasoningEffort: 3 },
  'doubao-auto': { modelItemKey: '9', modeId: '3', conversationMode: 3, agentMode: 2, reasoningEffort: 3 },
};
function dbxResolveMode(name) {
  const key = String(name || 'doubao-fast').toLowerCase().trim();
  if (DBX_MODES[key]) return { name: key, ...DBX_MODES[key] };
  const byKey = Object.entries(DBX_MODES).find(([, m]) => m.modelItemKey === key);
  if (byKey) return { name: byKey[0], ...byKey[1] };
  return { name: 'doubao-fast', ...DBX_MODES['doubao-fast'] };
}
function dbxModelByName(name) {
  const n = String(name || '').trim();
  if (n === '自动') return dbxResolveMode('doubao-auto');
  if (n === '快速') return dbxResolveMode('doubao-fast');
  if (n === '专家') return dbxResolveMode('doubao-expert');
  if (n === '豆包 2.1 Pro') return { name: n, modelItemKey: '5', modeId: '1', conversationMode: 1, agentMode: 2, reasoningEffort: 5 };
  const P = {
    '豆包 2.2 Turbo': 'seed-2-2-preview',
    '豆包 2.1 Lite': 'seed-lite-7b',
    'DeepSeek V4.1 Flash': 'person-deepseek-v4-1-flash-261017',
    'Kimi K3.2 Flash': 'person-kimi-k3-2-flash',
    'Kimi K3.1 Pro 高速': 'person-kimi-k3-1-pro-highspeed-261111',
    'Kimi K3.1 Pro': 'person-kimi-k3-1-pro-261111',
    'Qwen 4 Max': 'person-qwen4-max',
    'GLM 5.4': 'person-glm-5-4',
    'DeepSeek V4 Pro': 'person-deepseek-v4-pro-ga-260813',
    'Kimi K3': 'person-kimi-k3-261111',
    'GLM 5.3': 'person-glm-5-3-261111',
    'GLM 5.3 Flash': 'person-glm-5-3-flash-261111',
    'Qwen 3.8 Max': 'person-qwen3-8-max',
    'Qwen 3.8 Flash': 'person-qwen3-8-flash',
    'MiniMax M4': 'person-minimax-m4',
    'MiniMax M4 高速': 'person-minimax-m4-highspeed',
    'MiMo V2.6 Pro': 'person-mimo-v2-6-pro',
    'MiMo V2.6 Flash': 'person-mimo-v2-6-flash',
    'Step 5': 'person-step-5',
  };
  if (P[n]) return { name: n, modelItemKey: P[n], modeId: '3', conversationMode: 1, agentMode: 2, reasoningEffort: 5 };
  return null;
}
function dbxResolveSendModel() {
  const byName = dbxModelByName(state.settings && state.settings.defModelWork);
  if (byName && !['0', '3', '9'].includes(String(byName.modelItemKey))) return byName;
  const im = state.settings && state.settings.inputMode;
  if (im === 'expert') return dbxResolveMode('doubao-expert');
  if (im === 'worklite') return dbxModelByName('豆包 2.1 Lite');
  if (im === 'fast') return dbxResolveMode('doubao-fast');
  if (byName) return byName;
  return dbxResolveMode(state.mode === 'work' ? 'doubao-auto' : 'doubao-fast');
}
function dbxBuildEnvelope(text, mode, conversationID, attachments) {
  const localConvID = 'local_' + Date.now() * 1000;
  const nowMs = Date.now();
  const mk = mode.modelItemKey;
  const blocks = [];
  if (attachments && attachments.length) blocks.push({
    block_type: 10052,
    content: { attachment_block: { attachments }, pc_event_block: '' },
    block_id: '', parent_id: '', meta_info: [], extra_info: {}, append_fields: [],
  });
  if (text) blocks.push({
    block_type: 10000,
    content: { text_block: { text: String(text || ''), icon_url: '', icon_url_dark: '', summary: '' }, pc_event_block: '' },
    block_id: dbxUuid(), parent_id: '', meta_info: [], extra_info: {}, append_fields: [],
  });
  return {
    client_meta: {
      local_conversation_id: localConvID,
      conversation_id: conversationID || '',
      bot_id: DBX_CFG.botId,
      last_section_id: '', last_message_index: null,
      local_permissions: [
        { permission_name: 'ACCESS_COARSE_LOCATION', status: 1 },
        { permission_name: 'ACCESS_FINE_LOCATION', status: 1 },
        { permission_name: 'ACCESS_BACKGROUND_LOCATION', status: 1 },
      ],
    },
    messages: [{
      local_message_id: dbxUuid(),
      content_block: blocks,
      message_status: 0,
    }],
    option: {
      send_message_scene: '', create_time_ms: nowMs, collect_id: '', is_audio: false,
      answer_with_suggest: false, agent_mode: mode.agentMode, tts_switch: false,
      need_deep_think: 0, click_clear_context: false, from_suggest: false,
      is_regen: false, is_replace: false, is_from_click_option: false, is_from_click_softlink: false,
      disable_sse_cache: false, select_text_action: '', is_select_text: false,
      resend_for_regen: false, scene_type: 0, unique_key: dbxUuid(), start_seq: 0,
      need_create_conversation: !conversationID,
      conversation_init_option: { need_ack_conversation: true },
      conversation_init_ext: { model_item_key: mk, reasoning_effort: String(mode.reasoningEffort), mode_id: mode.modeId },
      regen_query_id: [], edit_query_id: [], regen_instruction: '', no_replace_for_regen: false,
      message_from: 0, shared_app_name: '', shared_app_id: '',
      sse_recv_event_options: { support_chunk_delta: true }, support_lazy_fetch_stream: true,
      is_ai_playground: false, is_old_user: true,
      general_task_param: { server_do_compare: true },
      recovery_option: { is_recovery: false, req_create_time_sec: Math.floor(nowMs / 1000), append_sse_event_scene: 0 },
      message_storage_type: 0, related_deleted_message_ids: {}, connector_info_list: [],
      model_config: { model_item_key: mk, model_extra_params: {}, reasoning_effort: mode.reasoningEffort },
      aggregate_params: {
        mention_skill_list: '[]', mention_plugin_list: '[]', mention_ext: '[{}]',
        conversation_mode: String(mode.conversationMode), mode_id: mode.modeId, model_item_key: mk,
        agent_mode: String(mode.agentMode), reasoning_effort: String(mode.reasoningEffort), provider_id: '',
      },
      conversation_mode: mode.conversationMode,
    },
    user_context: [],
    ext: {
      agent_mode: String(mode.agentMode), use_deep_think: '0', sub_conv_firstmet_type: '1',
      general_task_param: JSON.stringify({ server_do_compare: true }),
      collection_id: '', is_finish: '1',
      conversation_init_option: JSON.stringify({ need_ack_conversation: true }),
      commerce_credit_config_enable: '0',
    },
  };
}
class DbxFrameParser {
  constructor() { this.event = ''; this.data = ''; }
  push(line) {
    const s = String(line || '').replace(/\r$/, '');
    if (s === '') {
      const ev = this.event, data = this.data;
      this.event = ''; this.data = '';
      if (!ev) return null;
      let obj = {};
      if (data) { try { obj = JSON.parse(data); } catch { obj = { _raw: data }; } }
      return { event: ev, data: obj };
    }
    if (s.startsWith('event:')) this.event = s.slice(6).trim();
    else if (s.startsWith('data:')) this.data += s.slice(5).trim();
    return null;
  }
}
function dbxNewStreamState() {
  return { conversationId: '', sectionId: '', questionId: '', answerMessageId: '', parts: [], suggestions: [], creations: [] };
}
/* 深扫任意流式载荷里的创作项（creation_block.creations / rich_media_layout_block.media[].creation） */
function dbxCreationItemUrl(cr) {
  if (!cr || typeof cr !== 'object') return null;
  const img = (cr.image && typeof cr.image === 'object') ? cr.image : cr;
  const imgKeys = ['image_ori_raw', 'image_ori', 'image_raw', 'image_thumb_raw', 'image_thumb_ori', 'image_thumb', 'image_preview', 'preview_img'];
  for (const k of imgKeys) {
    const u = (((img[k] || {}).url) || '');
    if (u) return { kind: 'img', url: u };
  }
  const vid = (cr.video && typeof cr.video === 'object') ? cr.video : {};
  const vu = (((vid.video_raw || {}).url) || ((cr.video_raw || {}).url) || (typeof cr.video === 'string' ? cr.video : '') || (typeof vid.url === 'string' ? vid.url : '') || cr.video_url || '');
  if (vu) return { kind: 'video', url: vu };
  return null;
}
function dbxScanCreations(node, out, depth) {
  if (!node || typeof node !== 'object' || (depth || 0) > 7) return;
  if (Array.isArray(node)) { node.forEach(x => dbxScanCreations(x, out, (depth || 0) + 1)); return; }
  for (const k of Object.keys(node)) {
    const v = node[k];
    if (k === 'creations' && Array.isArray(v)) {
      for (const cr of v) { const hit = dbxCreationItemUrl(cr); if (hit) out.push(hit); }
      // 继续深扫每个 creation 内部可能的嵌套布局
      v.forEach(cr => dbxScanCreations(cr, out, (depth || 0) + 1));
    } else if (k === 'creation' && v && typeof v === 'object' && !Array.isArray(v)) {
      const hit = dbxCreationItemUrl(v);
      if (hit) out.push(hit);
      dbxScanCreations(v, out, (depth || 0) + 1);
    } else if (v && typeof v === 'object') dbxScanCreations(v, out, (depth || 0) + 1);
  }
}
function dbxCollectCreations(st, items) {
  const fresh = [];
  for (const it of items || []) {
    if (it && it.url && !st.creations.some(x => x.url === it.url)) { st.creations.push(it); fresh.push(it); }
  }
  return fresh;
}
function dbxTextBlocks(content) {
  const out = [];
  for (const blk of ((content && content.content_block) || [])) {
    const t = ((((blk || {}).content || {}).text_block || {}).text || '');
    if (typeof t === 'string' && t) out.push(t);
  }
  return out;
}
function dbxProcessEvent(ev, data, st) {
  const out = [];
  const push = t => { if (t) { st.parts.push(t); out.push({ type: 'delta', text: t }); } };
  switch (ev) {
    case 'SSE_ACK': {
      const ack = data.ack_client_meta || {};
      if (ack.conversation_id) st.conversationId = String(ack.conversation_id);
      if (ack.section_id) st.sectionId = String(ack.section_id);
      if (Array.isArray(data.query_list) && data.query_list[0] && data.query_list[0].question_id) st.questionId = String(data.query_list[0].question_id);
      out.push({ type: 'meta', conversationId: st.conversationId, sectionId: st.sectionId, questionId: st.questionId });
      break;
    }
    case 'STREAM_MSG_NOTIFY': {
      const meta = data.meta || {};
      if (meta.message_id) st.answerMessageId = String(meta.message_id);
      dbxTextBlocks(data.content).forEach(push);
      const scan1 = []; dbxScanCreations(data, scan1, 0);
      const fresh1 = dbxCollectCreations(st, scan1);
      if (fresh1.length) out.push({ type: 'creation', items: fresh1 });
      break;
    }
    case 'CHUNK_DELTA': push(data.text ? String(data.text) : ''); break;
    case 'STREAM_CHUNK': {
      for (const op of (data.patch_op || [])) {
        const objType = Number(op.patch_object);
        const val = op.patch_value || {};
        const scanC = []; dbxScanCreations(val, scanC, 0);
        const freshC = dbxCollectCreations(st, scanC);
        if (freshC.length) out.push({ type: 'creation', items: freshC });
        if (objType === 1) dbxTextBlocks(val).forEach(push);
        else if (objType === 50) {
          const ext = val.ext || {};
          if (ext.sp_v2) {
            try {
              const arr = JSON.parse(ext.sp_v2);
              if (Array.isArray(arr)) st.suggestions = arr.map(x => String((x && x.content) || '').trim()).filter(Boolean);
            } catch {}
          }
        }
      }
      break;
    }
    case 'SSE_REPLY_END': {
      const endType = Number(data.end_type);
      if (endType === 1) out.push({ type: 'body_end', text: st.parts.join('') });
      else if (endType === 3) out.push({
        type: 'done', text: st.parts.join(''), conversationId: st.conversationId,
        questionId: st.questionId, answerMessageId: st.answerMessageId, suggestions: st.suggestions,
        creations: st.creations,
      });
      break;
    }
    default: break;
  }
  return out;
}
async function dbxStreamDesktop({ text, conversationId = '', mode = 'doubao-fast', model = null, onEvent, attachments = null }) {
  const missing = dbxMissingCookies();
  if (missing.length) throw new Error('Cookie 缺少必需项: ' + missing.join(', '));
  const m = model || dbxResolveMode(mode);
  const envelope = dbxBuildEnvelope(text, m, conversationId ? String(conversationId) : '', attachments);
  const url = DBX_UP + '/chat/completion?' + dbxDesktopQuery();
  const headers = {
    'content-type': 'application/json',
    'agw-js-conv': 'str',
    'user-agent': dbxUA(),
    'accept': '*/*',
    'accept-encoding': 'identity',
    'accept-language': 'zh-CN,zh;q=0.9',
    'origin': DBX_UP,
    'referer': DBX_UP + '/',
    'priority': 'u=1, i',
  };
  const st = dbxNewStreamState();
  const parser = new DbxFrameParser();
  let buf = '', sawDone = false;
  const handleFrame = frame => {
    for (const ev of dbxProcessEvent(frame.event, frame.data, st)) {
      onEvent(ev);
      if (ev.type === 'done') sawDone = true;
    }
  };
  const r = await nativeApi(url, {
    method: 'POST', headers, body: JSON.stringify(envelope), stream: true,
    onChunk: chunk => {
      if (sawDone) return;
      buf += chunk;
      let idx;
      while ((idx = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, idx); buf = buf.slice(idx + 1);
        const frame = parser.push(line);
        if (frame) handleFrame(frame);
        if (sawDone) break;
      }
    },
  });
  if (!r.status) throw new Error('连接豆包上游失败（网络不可达）');
  if (r.status >= 400) throw new Error('豆包上游 HTTP ' + r.status);
  if (!sawDone) {
    const tail = parser.push('');
    if (tail) handleFrame(tail);
  }
  if (!sawDone) onEvent({ type: 'done', text: st.parts.join(''), conversationId: st.conversationId, questionId: st.questionId, answerMessageId: st.answerMessageId, suggestions: st.suggestions, creations: st.creations });
  return st;
}
function dbxRandomDigits(n) {
  let out = '';
  for (let i = 0; i < n; i++) out += String(Math.floor(Math.random() * 10));
  return out;
}
function dbxBuildSamanthaBody(text, conversationId, model) {
  const needCreate = !conversationId;
  return {
    bot_id: DBX_CFG.botId,
    completion_option: { is_regen: false, with_suggest: false, need_create_conversation: needCreate, launch_stage: 1, use_auto_cot: false, use_deep_think: false },
    conversation_id: conversationId ? String(conversationId) : '0',
    local_conversation_id: 'local_' + (Date.now() * 1000),
    local_message_id: dbxUuid(),
    messages: [{ content: JSON.stringify({ text: String(text || '') }), content_type: 2001, attachments: [], references: [] }],
    ext: Object.assign({ fp: dbxFp() }, (model && model.modelItemKey) ? { model_item_key: String(model.modelItemKey), reasoning_effort: String(model.reasoningEffort) } : {}),
  };
}
function dbxSamanthaQuery() {
  const deviceId = '7' + dbxRandomDigits(18);
  const webId = '7' + dbxRandomDigits(18);
  return new URLSearchParams({
    aid: '497858', device_id: deviceId, device_platform: 'web', language: 'zh',
    pc_version: DBX_CFG.imPcVersion, pkg_type: 'release_version', real_aid: '497858',
    region: 'CN', samantha_web: '1', sys_region: 'CN', tea_uuid: webId,
    'use-olympus-account': '1', version_code: '20800', web_id: webId, web_tab_id: dbxUuid(),
  }).toString();
}
function dbxFindConvId(obj, depth) {
  depth = depth || 0;
  if (!obj || typeof obj !== 'object' || depth > 5) return '';
  if (typeof obj.conversation_id === 'string' && obj.conversation_id && obj.conversation_id !== '0') return obj.conversation_id;
  if (typeof obj.conversation_id === 'number' && obj.conversation_id) return String(obj.conversation_id);
  for (const v of Object.values(obj)) { const r = dbxFindConvId(v, depth + 1); if (r) return r; }
  return '';
}
function dbxProcessSamantha(parsed, st) {
  const out = [];
  if (!parsed) return out;
  const cid = dbxFindConvId(parsed.data || {}) || dbxFindConvId(parsed.raw || {});
  if (cid && !st.conversationId) { st.conversationId = cid; out.push({ type: 'meta', conversationId: cid }); }
  if (parsed.event_type === 2001) {
    const msg = (parsed.data || {}).message || {};
    const ct = msg.content_type;
    if ([10000, 2001, 2008, 2071].includes(ct)) {
      let text = '', thinking = '';
      const rc = msg.content;
      if (typeof rc === 'string' && rc) {
        try { const cj = JSON.parse(rc); text = cj.text || ''; thinking = cj.thinking || cj.reasoning_content || ''; if (ct === 2008 && !thinking) { thinking = text; text = ''; } }
        catch { text = rc; }
      } else if (rc && typeof rc === 'object') { text = rc.text || ''; thinking = rc.thinking || rc.reasoning_content || ''; }
      if (thinking && !st.thinkingSent) { st.thinkingSent = true; out.push({ type: 'thinking', text: thinking }); }
      if (text) { st.parts.push(text); out.push({ type: 'delta', text }); }
    }
  }
  return out;
}
async function dbxStreamSamantha({ text, conversationId = '', model = null, onEvent }) {
  const body = dbxBuildSamanthaBody(text, conversationId || '', model);
  const headers = {
    'content-type': 'application/json',
    'accept': 'text/event-stream',
    'agw-js-conv': 'str',
    'user-agent': dbxBrowserUA(),
    'origin': DBX_UP,
    'referer': DBX_UP + '/chat/',
    'x-flow-trace': JSON.stringify({ trace_id: dbxUuid().replace(/-/g, ''), span_id: dbxUuid().replace(/-/g, '') }),
  };
  const m = dbxParseCookies((state.settings && state.settings.cookie) || '');
  const csrf = m.passport_csrf_token || m.passport_csrf_token_default;
  if (csrf) headers['x-tt-passport-csrf-token'] = csrf;
  const st = { conversationId: '', parts: [], thinkingSent: false };
  let buf = '';
  const r = await nativeApi(DBX_UP + '/samantha/chat/completion?' + dbxSamanthaQuery(), {
    method: 'POST', headers, body: JSON.stringify(body), stream: true,
    onChunk: chunk => {
      buf += chunk;
      let idx;
      while ((idx = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, idx); buf = buf.slice(idx + 1);
        if (!line.startsWith('data:')) continue;
        const raw = line.slice(5).trim();
        if (!raw || raw === '[DONE]') continue;
        let outer; try { outer = JSON.parse(raw); } catch { continue; }
        let inner = outer.event_data;
        if (typeof inner === 'string' && inner) { try { inner = JSON.parse(inner); } catch { inner = {}; } }
        for (const ev of dbxProcessSamantha({ event_type: outer.event_type, data: inner || {}, raw: outer }, st)) onEvent(ev);
      }
    },
  });
  if (!r.status) throw new Error('连接豆包上游失败（网络不可达）');
  if (r.status >= 400) throw new Error('Samantha 上游 HTTP ' + r.status);
  onEvent({ type: 'done', text: st.parts.join(''), conversationId: st.conversationId, via: 'samantha' });
  return st;
}
async function dbxStreamChat(args) {
  let progressed = false;
  const wrap = ev => { if (ev.type === 'delta' || ev.type === 'meta' || ev.type === 'creation') progressed = true; args.onEvent(ev); };
  try {
    await dbxStreamDesktop({ ...args, onEvent: wrap });
  } catch (e) {
    if (progressed) throw e;
    await dbxStreamSamantha(args);
  }
}
function dbxDataUrlBytes(src) {
  const m = /^data:([^;,]+)?(;base64)?,([\s\S]*)$/.exec(src || '');
  if (!m) return null;
  const mime = m[1] || 'application/octet-stream';
  if (m[2]) {
    const bin = atob(m[3]);
    const b = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
    return { bytes: b, mime };
  }
  return { bytes: new TextEncoder().encode(decodeURIComponent(m[3])), mime };
}
async function dbxSha256Hex(bytes) {
  const h = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(h)].map(x => x.toString(16).padStart(2, '0')).join('');
}
function dbxImgDims(bytes, mime) {
  return new Promise(res => {
    const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
    const im = new Image();
    im.onload = () => { URL.revokeObjectURL(url); res({ width: im.naturalWidth || 0, height: im.naturalHeight || 0 }); };
    im.onerror = () => { URL.revokeObjectURL(url); res({ width: 0, height: 0 }); };
    im.src = url;
  });
}
function dbxBytesB64(bytes) {
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  return btoa(s);
}
async function dbxRegisterResource(uri, resourceType, meta) {
  const j = await dbxAlicePost('/alice/resource/register', {
    tenant_id: '5', scene_id: '5',
    resource_list: [{ uri, resource_type: resourceType, meta: meta || {} }],
    extra: '',
  });
  if (j && j.code !== undefined && String(j.code) !== '0')
    throw new Error('资源注册被拒: ' + (j.msg || j.message || j.code));
  const data = (j && j.data) || {};
  const item = data[uri] || data;
  return (item && (item.resource_id || item.resourceId)) || '';
}
async function dbxSignFileUrl(uri, type, format) {
  // 不再静默吞错：签名拿不到 URL 时抛出服务端原文，避免发出残缺附件块让模型「收不到图」
  const j = await dbxAlicePost('/alice/message/get_file_url', { uris: [uri], type: type || 'image', format: format || '', expire_second: 3600 });
  const list = (j && ((j.data && j.data.file_urls) || j.file_urls)) || [];
  let f = {};
  if (Array.isArray(list)) f = list.find(x => x && (x.uri === uri || x.main_url || x.backup_url || x.url)) || list[0] || {};
  else if (list && typeof list === 'object') f = list[uri] || {};
  const url = (f && (f.main_url || f.backup_url || f.back_url || f.url || f.mainUrl)) || '';
  if (!url || !/^https?:\/\//.test(url))
    throw new Error('附件签名失败（get_file_url 未返回可用 URL）：' + JSON.stringify(j).slice(0, 260));
  return url;
}
function dbxCrc32Hex(bytes) {
  let table = dbxCrc32Hex._t;
  if (!table) {
    table = dbxCrc32Hex._t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      table[n] = c >>> 0;
    }
  }
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) crc = table[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
  return (((crc ^ 0xFFFFFFFF) >>> 0).toString(16).padStart(8, '0'));
}
function dbxHexOf(bytes) {
  return [...bytes].map(x => x.toString(16).padStart(2, '0')).join('');
}
async function dbxHmacSha256(key, msg) {
  const enc = new TextEncoder();
  const kb = typeof key === 'string' ? enc.encode(key) : key;
  const mb = typeof msg === 'string' ? enc.encode(msg) : msg;
  const ck = await crypto.subtle.importKey('raw', kb, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', ck, mb));
}
function dbxQueryString(params) {
  return Object.keys(params).sort()
    .map(k => encodeURIComponent(k) + '=' + encodeURIComponent(params[k]))
    .join('&');
}
function dbxParseServerTime(v) {
  if (v == null || v === '') return 0;
  if (typeof v === 'number') return v < 1e12 ? v * 1000 : v;
  const n = Number(v);
  if (!isNaN(n) && n > 0) return n < 1e12 ? n * 1000 : n;
  const t = Date.parse(v);
  return isNaN(t) ? 0 : t;
}
// TOP 网关 SigV4 签名（与网页 TOP SDK signer 一致，CI 探针从 cd chunk 挖到）：
// signer 有 volc/AWS 两套常量，cd chunk 内所有构造点均未传 isVolcengine（全仓仅构造函数定义处出现该词），
// 故网页版 Apply/Commit 实际走 AWS 分支：algorithm=AWS4-HMAC-SHA256, v4Identifier=aws4_request,
// dateHeader=X-Amz-Date, tokenHeader=x-amz-security-token, contentSha256Header=X-Amz-Content-Sha256,
// kDatePrefix=AWS4。不签头黑名单：authorization/content-type/content-length/user-agent/
// presigned-expires/expect/x-amzn-trace-id；host 不在请求头中故不签。
// AWS4-HMAC-SHA256 Credential=ak/date8/region/service/aws4_request, SignedHeaders=..., Signature=...
async function dbxVolcSign(o) {
  const enc = new TextEncoder();
  const dt = new Date(o.now).toISOString().replace(/[:\-]|\.\d{3}/g, '');
  const date8 = dt.substr(0, 8);
  const headers = { 'x-amz-date': dt };
  if (o.token) headers['x-amz-security-token'] = o.token;
  let payloadHash;
  if (o.bodyStr != null) {
    payloadHash = await dbxSha256Hex(enc.encode(o.bodyStr));
    headers['x-amz-content-sha256'] = payloadHash;
  } else {
    payloadHash = await dbxSha256Hex(new Uint8Array(0));
  }
  const signedKeys = Object.keys(headers).sort();
  const canonVal = v => String(v).replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
  const canonHeaders = signedKeys.map(k => k + ':' + canonVal(headers[k]) + '\n').join('');
  const canonical = [String(o.method).toUpperCase(), o.pathname, dbxQueryString(o.query || {}), canonHeaders, signedKeys.join(';'), payloadHash].join('\n');
  const scope = date8 + '/' + o.region + '/' + o.service + '/aws4_request';
  const stringToSign = ['AWS4-HMAC-SHA256', dt, scope, await dbxSha256Hex(enc.encode(canonical))].join('\n');
  let k = await dbxHmacSha256('AWS4' + o.sk, date8);
  k = await dbxHmacSha256(k, o.region);
  k = await dbxHmacSha256(k, o.service);
  k = await dbxHmacSha256(k, 'aws4_request');
  const sig = dbxHexOf(await dbxHmacSha256(k, stringToSign));
  const out = { 'X-Amz-Date': headers['x-amz-date'] };
  if (headers['x-amz-security-token']) out['x-amz-security-token'] = headers['x-amz-security-token'];
  if (headers['x-amz-content-sha256']) out['X-Amz-Content-Sha256'] = headers['x-amz-content-sha256'];
  out.Authorization = 'AWS4-HMAC-SHA256 Credential=' + o.ak + '/' + scope + ', SignedHeaders=' + signedKeys.join(';') + ', Signature=' + sig;
  return out;
}
async function dbxTopUpload(bytes, att, prep) {
  // 官方网页版 TOP SDK 协议（CI 探针从网页 bundle cd chunk 逐段确证）：
  // 1) GET /top/v1?Action=ApplyImageUpload（ImageX SigV4 + STS）→ SessionKey + StoreInfos[{UploadID,Auth,StoreUri}] + UploadHosts[0]
  // 2) TOS 初始化：POST {host}/upload/v1/{StoreUri}?uploadmode=part&phase=init → {code:2000,data:{uploadid}}
  // 3) TOS 直传：POST .../upload/v1/{StoreUri}?uploadid=..&part_number=1&phase=transfer（二进制，头 Authorization=Auth/Content-CRC32/X-Storage-U）
  // 3.5) TOS 合并：POST ...?uploadmode=part&phase=finish&uploadid=..，body "1:<crc32>"
  // 4) POST /top/v1?Action=CommitImageUpload，body {"SessionKey":...} → Result.Uri
  const auth = (prep && prep.auth) || {};
  const ak = auth.access_key_id || auth.access_key || dbxDeepPick(prep, ['access_key_id', 'AccessKeyId', 'access_key', 'AccessKey']) || '';
  const sk = auth.secret_access_key || auth.secret_key || dbxDeepPick(prep, ['secret_access_key', 'SecretAccessKey', 'secret_key', 'SecretKey']) || '';
  const token = auth.session_token || dbxDeepPick(prep, ['session_token', 'SessionToken']) || '';
  const serviceId = dbxDeepPick(prep, ['service_id', 'serviceId']) || '';
  if (!ak || !sk || !serviceId) throw new Error('上传凭证不完整（prepare_upload 未返回 auth/service_id）');
  const region = 'cn-north-1';
  const svc = 'imagex';
  const base = 'https://www.doubao.com/top/v1';
  const serverMs = dbxParseServerTime(auth.current_time) || dbxParseServerTime(dbxDeepPick(prep, ['current_time', 'CurrentTime']));
  const mime = (att && att.mime) || '';
  // 与 SDK getFileSuffix 一致：后缀带点（如 ".jpg"），含点长度 >8 则不设置该参数
  let ext = '';
  const rawName = (att && att.name) || '';
  const dotIdx = rawName.lastIndexOf('.');
  if (dotIdx > 0) {
    const sfx = '.' + rawName.substring(dotIdx + 1).toLowerCase().replace(/[^a-z0-9]/g, '');
    if (sfx.length > 1 && sfx.length <= 8) ext = sfx;
  }
  if (!ext) {
    const mt = (mime.split('/')[1] || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (mt && mt.length <= 7) ext = '.' + mt;
  }
  const profNow = (() => { try { return curProfile() || {}; } catch { return {}; } })();
  const userId = dbxDeepPick(prep, ['user_id', 'userId', 'uid']) || profNow.userId || profNow.doubaoId || '';
  const errOf = j => {
    try {
      const e = (j && j.ResponseMetadata && j.ResponseMetadata.Error) || {};
      return e.Message || e.Code || JSON.stringify(j).slice(0, 200);
    } catch { return JSON.stringify(j).slice(0, 200); }
  };
  // ---- 1) ApplyImageUpload ----
  const applyParams = {
    Action: 'ApplyImageUpload', Version: '2018-08-01', ServiceId: serviceId,
    FileSize: bytes.length, NeedFallback: 'true', 'X-Amz-Expires': '604800',
    s: Math.random().toString(36).substring(2),
  };
  if (ext) applyParams.FileExtension = ext;
  const applyHeaders = await dbxVolcSign({ method: 'GET', pathname: '/top/v1', query: applyParams, ak, sk, token, region, service: svc, now: serverMs || Date.now() });
  const ra = await nativeApi(base + '?' + dbxQueryString(applyParams), { method: 'GET', headers: applyHeaders, timeoutMs: 60000 });
  let ja = null;
  try { ja = JSON.parse(ra.body); } catch {}
  if (!ja) throw new Error('ApplyImageUpload 无响应（HTTP ' + (ra && ra.status) + '）：' + String((ra && ra.body) || '').slice(0, 120));
  const ua = ja.Result && ja.Result.UploadAddress;
  if (!ua) throw new Error('ApplyImageUpload 被拒：' + errOf(ja));
  const sessionKey = ua.SessionKey || '';
  const stores = ua.StoreInfos || ua.store_infos || [];
  const st0 = stores[0] || {};
  let uploadId = st0.UploadID || st0.UploadId || st0.upload_id || '';
  const tosAuth = st0.Auth || st0.auth || '';
  const storeUri = st0.StoreUri || st0.store_uri || '';
  // SDK 上下文赋值确证：oid = StoreInfos[0].StoreUri，tosDomain = "https://" + UploadHosts[0]（字符串域名）
  const hostObj = (Array.isArray(ua.UploadHosts) && ua.UploadHosts[0]) || ua.UploadHost || '';
  const tosDomain = (typeof hostObj === 'string' ? hostObj
    : (hostObj.Name || hostObj.name || hostObj.Host || hostObj.host || hostObj.Domain || hostObj.domain || '')) || '';
  const oid = storeUri;
  if (!sessionKey || !tosAuth || !oid || !tosDomain)
    throw new Error('ApplyImageUpload 返回缺少关键字段：' + JSON.stringify(ja).slice(0, 280));
  const tos = 'https://' + String(tosDomain).replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const upHeader = (ua.UploadHeader && typeof ua.UploadHeader === 'object') ? ua.UploadHeader : {};
  const tosBaseHeaders = () => {
    const h = {};
    if (tosAuth) h.Authorization = tosAuth;
    h['X-Storage-U'] = encodeURIComponent(String(userId || ''));
    Object.keys(upHeader).forEach(k => { if (k.toLowerCase() !== 'x-storage-mode') h[k] = upHeader[k]; });
    return h;
  };
  const tosCodeErr = (stage, r) => {
    if (!r || !r.status) return stage + '无响应（网络不可达）';
    if (r.status >= 400) return stage + '被拒（HTTP ' + r.status + '）：' + String(r.body || '').slice(0, 200);
    try {
      const j = JSON.parse(r.body);
      if (j && j.code !== undefined && String(j.code) !== '2000' && String(j.code) !== '0')
        return stage + '被拒（code ' + j.code + '）：' + String(j.message || j.msg || r.body).slice(0, 200);
    } catch {}
    return '';
  };
  // ---- 2) TOS 初始化（SDK initUpload 阶段）：创建分片上传会话，响应 {code:2000,data:{uploadid}} ----
  const initUrl = tos + '/upload/v1/' + oid + '?uploadmode=part&phase=init';
  const ri = await nativeApi(initUrl, { method: 'POST', headers: tosBaseHeaders(), timeoutMs: 60000 });
  const initErr = tosCodeErr('TOS 初始化', ri);
  if (initErr) throw new Error(initErr);
  try {
    const ji = JSON.parse(ri.body);
    const initId = (ji && ji.data && (ji.data.uploadid || ji.data.upload_id)) || dbxDeepPick(ji, ['uploadid', 'upload_id', 'UploadID', 'UploadId']);
    if (initId) uploadId = initId;
    else if (ji && String(ji.code) === '2000') throw new Error('TOS 初始化响应缺少 uploadid：' + String(ri.body).slice(0, 200));
  } catch (e) {
    if (e && e.message && e.message.indexOf('TOS 初始化响应缺少') === 0) throw e;
    // init 响应非 JSON 时沿用 Apply 返回的 UploadID
  }
  // ---- 3) TOS 直传（单分片，与 SDK slice uploader 相同的 URL/头）----
  const crcHex = dbxCrc32Hex(bytes);
  const upUrl = tos + '/upload/v1/' + oid
    + '?uploadid=' + encodeURIComponent(uploadId) + '&part_number=1&phase=transfer';
  const upHeaders = tosBaseHeaders();
  upHeaders['Content-Type'] = 'application/octet-stream';
  upHeaders['Content-CRC32'] = crcHex;
  upHeaders['Content-Disposition'] = 'attachment; filename="' + encodeURI((att && att.name) || 'file') + '"';
  const ru = await nativeApi(upUrl, { method: 'POST', headers: upHeaders, bodyB64: dbxBytesB64(bytes), timeoutMs: 180000 });
  const upErr = tosCodeErr('TOS 直传', ru);
  if (upErr) throw new Error(upErr);
  // ---- 3.5) TOS 合并（SDK mergeFile/fileMerge 阶段）：body = "1:<crc32>" ----
  const finUrl = tos + '/upload/v1/' + oid + '?uploadmode=part&phase=finish&uploadid=' + encodeURIComponent(uploadId);
  const finHeaders = tosBaseHeaders();
  finHeaders['Content-Type'] = 'text/plain;charset=UTF-8';
  const rf = await nativeApi(finUrl, { method: 'POST', headers: finHeaders, body: '1:' + crcHex, timeoutMs: 60000 });
  const finErr = tosCodeErr('TOS 合并', rf);
  if (finErr) throw new Error(finErr);
  // ---- 4) CommitImageUpload ----
  const commitParams = { Action: 'CommitImageUpload', Version: '2018-08-01', ServiceId: serviceId };
  const commitBody = JSON.stringify({ SessionKey: sessionKey });
  const commitHeaders = await dbxVolcSign({ method: 'POST', pathname: '/top/v1', query: commitParams, bodyStr: commitBody, ak, sk, token, region, service: svc, now: serverMs || Date.now() });
  commitHeaders['Content-Type'] = 'application/json';
  const rc = await nativeApi(base + '?' + dbxQueryString(commitParams), { method: 'POST', headers: commitHeaders, body: commitBody, timeoutMs: 60000 });
  let jc = null;
  try { jc = JSON.parse(rc.body); } catch {}
  if (!jc) throw new Error('CommitImageUpload 无响应（HTTP ' + (rc && rc.status) + '）：' + String((rc && rc.body) || '').slice(0, 120));
  // Commit 响应（SDK complete 阶段确证）：Result.Results[0] = {Uri, UriStatus(2000=成功), ...}
  const cRes = (jc.Result && Array.isArray(jc.Result.Results) && jc.Result.Results[0]) || {};
  const uri = cRes.Uri || cRes.uri || (jc.Result && (jc.Result.Uri || jc.Result.uri)) || dbxDeepPick(jc.Result || jc, ['Uri', 'uri', 'StoreUri', 'store_uri']) || storeUri || '';
  if (!uri || (cRes.UriStatus !== undefined && String(cRes.UriStatus) !== '2000'))
    throw new Error('CommitImageUpload 被拒：' + errOf(jc) + ' UriStatus=' + (cRes.UriStatus !== undefined ? cRes.UriStatus : ''));
  return uri;
}
async function dbxAttBytes(att) {
  // 附件来源三类：data URL（相册/相机）、blob/object URL、http(s) URL（历史同步图/最近图片复用）
  const src = (att && att.src) || '';
  if (!src) return null;
  if (src.indexOf('data:') === 0) return dbxDataUrlBytes(src);
  if (src.indexOf('blob:') === 0 || /^https?:\/\//.test(src)) {
    try {
      const r = await fetch(src);
      if (!r.ok) return null;
      const buf = await r.arrayBuffer();
      const mime = ((r.headers.get('content-type') || '').split(';')[0] || '').trim();
      return { bytes: new Uint8Array(buf), mime };
    } catch { return null; }
  }
  return null;
}
function dbxMimeByName(name, fallback) {
  if (fallback && fallback !== 'application/octet-stream') return fallback;
  const ext = ((name || '').split('.').pop() || '').toLowerCase();
  const map = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', avif: 'image/avif', heic: 'image/heic', heif: 'image/heif', pdf: 'application/pdf' };
  return map[ext] || fallback || '';
}
async function dbxUploadChatAtt(att) {
  const parsed = await dbxAttBytes(att);
  if (!parsed) throw new Error('附件数据不可用（无法读取图片/文件字节，请重新选择附件）');
  parsed.mime = dbxMimeByName(att.name, parsed.mime);
  const { bytes, mime } = parsed;
  if (bytes.length > 12 * 1024 * 1024) throw new Error('附件过大（超过 12MB）');
  const isImg = att.type === 'img';
  const name = att.name || (isImg ? 'image.jpg' : 'file');
  const fmt = (mime.split('/')[1] || '').toLowerCase().replace('jpeg', 'jpeg').replace(/[^a-z0-9]/g, '');
  const identifier = dbxUuid();
  let uri = '', targetMeta = null;
  const sha = await dbxSha256Hex(bytes).catch(() => '');
  if (isImg) {
    try {
      const pre = await dbxAlicePost('/alice/resource/pre_check_fast_upload', {
        tenant_id: '5', scene_id: '5',
        fingerprint_meta: { origin_hash: sha, file_size: bytes.length, data_type: 'image', biz_domain: 'bot_chat', upload_scene: 'CHAT_DIRECT_IMAGE', mime_type: mime, file_name: name },
      });
      const d = (pre && pre.data) || {};
      if (d && d.hit === true && d.target_uri) {
        uri = d.register_uri || d.target_uri;
        targetMeta = { target_uri: d.target_uri, target_resource_id: d.target_resource_id || '' };
      }
    } catch {}
  }
  if (!uri) {
    let prep = {};
    try {
      const prepJ = await dbxAlicePost('/alice/resource/prepare_upload', { tenant_id: '5', scene_id: '5', resource_type: isImg ? 2 : 1 });
      prep = (prepJ && (prepJ.data || prepJ)) || {};
    } catch {}
    uri = await dbxTopUpload(bytes, { name, mime, size: bytes.length }, prep);
  }
  if (!uri) throw new Error('上传未返回资源地址');
  if (isImg) {
    const dims = await dbxImgDims(bytes, mime);
    const meta = { image_meta: { data: { identifier }, parse_extra: {}, image_info: { file_name: name, width: dims.width, height: dims.height, size: bytes.length, format: fmt } } };
    if (targetMeta) meta.target_meta = targetMeta;
    const resourceId = await dbxRegisterResource(uri, 2, meta);
    const signed = await dbxSignFileUrl(uri, 'image', fmt);
    return {
      type: 1, identifier,
      // 官方附件构建器（CI 探针确证）：image={name, uri, image_ori:{url,width,height,format,url_formats}}，项上带 src
      image: {
        name, uri,
        image_ori: { url: signed, width: dims.width, height: dims.height, format: fmt, url_formats: {} },
      },
      parse_state: 1, review_state: 1, upload_status: 1, progress: 100,
      src: signed,
      _resourceId: resourceId, _uri: uri,
    };
  }
  const meta = { file_meta: { file_name: name, identifier, size: bytes.length } };
  const resourceId = await dbxRegisterResource(uri, 1, meta);
  const signed = await dbxSignFileUrl(uri, 'file', fmt);
  return {
    type: 3, identifier,
    file: { uri, url: signed, name, size: bytes.length },
    parse_state: 1, review_state: 1, upload_status: 1, progress: 100,
    src: signed,
    _resourceId: resourceId, _uri: uri,
  };
}
async function sendDirect(c, text, typingEl, atts) {
  typingEl.remove();
  const rm = { role: 'bot', text: '', atts: [] };
  c.msgs.push(rm);
  const box = $('#msgs');
  const el = msgEl(rm, { lastBot: true });
  const target = el.querySelector('.m-text');
  const setStatus = st => { target.innerHTML = '<span class="typing"><i></i><i></i><i></i></span>' + (st ? '<span class="m-status"> ' + escHtml(st) + '</span>' : ''); };
  setStatus('');
  box.appendChild(el); scrollMsgs();
  try {
    const wireAtts = [];
    const srcAtts = (atts || []).filter(a => a && a.src);
    for (let i = 0; i < srcAtts.length; i++) {
      setStatus('上传附件 ' + (i + 1) + '/' + srcAtts.length + ' …');
      try { wireAtts.push(await dbxUploadChatAtt(srcAtts[i])); }
      catch (e) {
        const note = '（附件上传失败：' + e.message + '。图片/文件与文本均未发送，可去掉附件后重试。）';
        rm.text = note;
        target.innerHTML = md(note);
        saveChats(); scrollMsgs();
        toast('附件上传失败：' + e.message);
        return;
      }
    }
    const cleanAtts = wireAtts.map(a => { const o = { ...a }; delete o._resourceId; delete o._uri; return o; });
    setStatus('');
  const sendLimit = await dbxCheckSendLimit();
  if (sendLimit && sendLimit.isLimit) {
    let note = sendLimit.limitTips || '发送过于频繁，请稍后再试。';
    if (!sendLimit.limitTips && sendLimit.limitTime) {
      note += sendLimit.limitTime > 1e9
        ? '（约 ' + new Date(sendLimit.limitTime * 1000).toLocaleTimeString('zh-CN') + ' 后恢复）'
        : '（约 ' + sendLimit.limitTime + ' 秒后恢复）';
    }
    rm.text = note;
    target.innerHTML = md(note);
    saveChats(); scrollMsgs();
    toast('已被限频：' + note);
    return;
  }
  let full = '', convId = c.serviceId ? String(c.serviceId) : '';
  try {
    const st = await dbxStreamChat({
      text, conversationId: convId, attachments: cleanAtts.length ? cleanAtts : null,
      mode: state.mode === 'work' ? 'doubao-auto' : 'doubao-fast',
      model: dbxResolveSendModel(),
      onEvent: ev => {
        const liveImgs = () => { const lv = el.querySelector('.m-imgs-live'); if (lv) lv.innerHTML = attsHTML(rm.atts); };
        const addCreations = items => {
          let changed = false;
          for (const it of (items || [])) {
            if (it && it.url && !rm.atts.some(x => x.src === it.url)) {
              rm.atts.push({ type: it.kind === 'video' ? 'video' : 'img', src: it.url });
              changed = true;
            }
          }
          if (changed) { liveImgs(); if (!full) setStatus('生成中…'); scrollMsgs(); }
        };
        if (ev.type === 'delta') { full += ev.text || ''; if (full) { target.textContent = full; target.classList.add('streaming'); } scrollMsgs(); }
        else if (ev.type === 'meta') {
          if (ev.conversationId) convId = String(ev.conversationId);
          if (ev.answerMessageId) rm.mid = String(ev.answerMessageId);
          if (ev.questionId) {
            const meMsg = [...c.msgs].reverse().find(x => x.role === 'me');
            if (meMsg && !meMsg.mid) meMsg.mid = String(ev.questionId);
          }
        }
        else if (ev.type === 'creation') addCreations(ev.items);
        else if (ev.type === 'done') { if (ev.conversationId) convId = String(ev.conversationId); if (ev.text) full = ev.text; if (ev.answerMessageId) rm.mid = String(ev.answerMessageId); if (ev.creations) addCreations(ev.creations); }
      },
    });
    if (!convId && st && st.conversationId) convId = String(st.conversationId);
    if (!full && st && st.parts) full = st.parts.join('');
    if (!full) full = (rm.atts && rm.atts.length) ? '🎨 已为你生成内容，见上方图片。' : '（网页版未返回内容，可打开网页版对话查看。）';
    rm.text = full;
    target.classList.remove('streaming');
    target.innerHTML = md(full);
    if (convId) {
      c.serviceId = convId;
      if (!state.syncedChats.some(x => String(x.id) === String(convId))) {
        state.syncedChats.unshift({ id: convId, title: c.title, url: DBX_UP + '/chat/' + convId });
        store.set('syncedChats', state.syncedChats);
      }
    }
    saveChats(); renderChatList($('#sb-search-input').value); scrollMsgs();
  } catch (e) {
    const note = '（直连网页版失败：' + e.message + '。可检查登录是否过期，或点侧栏在浏览器中查看。）';
    rm.text = full ? (full + '\n\n' + note) : note;
    target.innerHTML = md(rm.text);
    saveChats();
    toast('直连网页版失败：' + e.message);
  }
  } finally { setReplying(false); }
}
async function dbxOpenConversation(id) {
  const [msgs, info] = await Promise.all([
    dbxConversationMessages(id, 50).catch(() => []),
    dbxConversationInfo(id).catch(() => null),
  ]);
  return { messages: msgs, conversation: { title: info && info.title ? info.title : '' } };
}
async function syncDirect() {
  if (!hasDirectCookie()) return false;
  try {
    const prof = await dbxGetProfile().catch(() => null);
    if (prof && (prof.name || prof.avatarUrl || prof.phone)) applySyncData({ profile: prof }, '浏览器登录');
    const convs = await dbxRecentConversations(120).catch(() => null);
    if (convs && convs.length) {
      applySyncData({ conversations: convs }, '浏览器登录');
      toast('已同步网页版对话 ' + convs.length + ' 条');
      (async () => { for (const c of convs.slice(0, 10)) { try { await cacheConvMessages(c); } catch {} } })();
    }
    const quota = await dbxGetQuota().catch(() => null);
    if (quota && quota.pools && quota.pools.length) {
      state.quota = quota;
      if (state.view === 'settings') renderSetPage();
    }
    return !!(prof || convs);
  } catch { return false; }
}
function updateNativeLoginUI() {
  const badge = $('#native-login-badge');
  if (!badge) return;
  const logged = hasDirectCookie();
  badge.textContent = logged ? '已登录' : '未登录';
  badge.classList.toggle('ok', logged);
}
window.__nativeLogin = payload => {
  if (!payload || !payload.cookie) {
    updateNativeLoginUI();
    if (payload === null) toast('未检测到浏览器登录，请先点「在浏览器中登录豆包」完成登录');
    return;
  }
  if (typeof effSw === 'function' && !effSw('cookieRemote')) {
    updateNativeLoginUI();
    toast('远程 Cookie 同步已关闭（可在隐私与权限中开启）');
    return;
  }
  const c = String(payload.cookie);
  const changed = (state.settings.cookie || '') !== c;
  state.settings.cookie = c;
  saveSettings();
  updateNativeLoginUI();
  toast('浏览器登录成功，Cookie 已导入，正在同步账户数据…');
  if (changed) syncDirect();
};
window.__nativeSetTheme = dark => {
  try {
    state.settings.theme = dark ? 'dark' : 'light';
    saveSettings();
    applyTheme();
  } catch {}
};
window.__nativeSetTheme = dark => {
  try {
    state.settings.theme = dark ? 'dark' : 'light';
    saveSettings();
    applyTheme();
  } catch {}
};
window.__nativeShellFail = url => {
  try {
    if (String(url).includes('/chat/creation')) {
      try { window.MiniBridge.postMessage(JSON.stringify({ action: 'closeChatWeb' })); } catch {}
      switchView('aicreate'); renderAiCreate(); toast('网页版创作页加载失败，已打开本地示例页');
      return;
    }
    const c = (state.syncedChats || []).find(x => x.url === url || ('https://www.doubao.com/chat/' + x.id) === url);
    try { window.MiniBridge.postMessage(JSON.stringify({ action: 'closeChatWeb' })); } catch {}
    if (c && state.activeSyncedId === c.id) { openDirectChat(c); }
    else { toast('网页版会话加载失败，已返回本地会话'); }
  } catch {}
};
function nativeOpenLogin() {
  if (window.MiniBridge && window.MiniBridge.postMessage) {
    window.MiniBridge.postMessage(JSON.stringify({ action: 'openLogin', url: 'https://www.doubao.com/chat/' }));
    toast('已在应用内浏览器打开豆包，登录后返回将自动导入');
  } else {
    toast('应用内登录仅在 App 内可用，请在手机上打开本应用后从同步弹窗登录');
  }
}

function applySyncData(raw, sourceLabel) {
  const data = unwrapSync(raw);
  const profIn = (data.profile && typeof data.profile === 'object') ? data.profile : {};
  const merged = { ...profIn, ...data };
  const name = deepPick(profIn, ['nickname', 'nick_name', 'nickName', 'screen_name', 'show_name', 'user_name', 'userName', 'username', 'display_name', 'name'])
    || deepPick(data, ['nickname', 'nick_name', 'user_name', 'display_name']);
  const avatarUrl = dbxAvatarUrl(merged);
  const phone = deepPick(merged, ['phone', 'mobile', 'phone_number', 'mobile_phone']);
  const userId = deepPick(profIn, ['user_id', 'user_id_str', 'uid', 'sec_uid', 'doubao_id', 'doubaoId']) || deepPick(data, ['user_id', 'user_id_str', 'uid'])
    || (() => { try { const m = String((state.settings && state.settings.cookie) || '').match(/(?:^|;\s*)(?:user_id|uid_tt|uid)=([^;]+)/); return m ? decodeURIComponent(m[1]) : ''; } catch { return ''; } })();
  const bio = deepPick(merged, ['bio', 'description', 'signature', 'intro']);
  let plan = deepPick(merged, ['plan_name', 'plan', 'subscription_type', 'sub_name', 'vip_type', 'member_type']);
  if (!plan) { const blob = JSON.stringify(data).slice(0, 8000); if (/专业版|pro版/i.test(blob)) plan = '专业版'; else if (/免费版/.test(blob)) plan = '免费版'; }
  if (/专业|pro/i.test(plan) && !/免费/.test(plan)) plan = '专业版'; else if (/免费/.test(plan)) plan = '免费版'; else if (plan) plan = plan.slice(0, 20);
  const prof = { ...(state.profile || { ...DEMO_PROFILE }), demo: false, source: sourceLabel || data.source || '同步脚本', syncedAt: data.syncedAt || new Date().toISOString() };
  if (prof.phone === '+86 138****0000') prof.phone = '';
  if (prof.doubaoId === 'db_mini_2026') prof.doubaoId = '';
  if (!bio && prof.bio === '这个人很懒，什么都没写') prof.bio = '';
  if (name) prof.name = name;
  if (validAvatarUrl(avatarUrl)) prof.avatarUrl = avatarUrl;
  if (validAvatarUrl(avatarUrl) && prof.avatarSrc !== avatarUrl) prof.avatarData = '';
  if (prof.avatarUrl) cacheAvatarImage(prof);
  if (phone) prof.phone = formatPhone(phone);
  if (userId) prof.doubaoId = String(userId);
  if (bio) prof.bio = bio;
  if (plan) prof.plan = plan;
  const devs = Array.isArray(data.devices) ? data.devices.map(dv => ({ name: String(dv.name || dv.device || '已登录设备'), time: String(dv.time || dv.lastActive || '已登录') })).filter(dv => dv.name) : null;
  if (devs && devs.length) prof.devices = devs;
  state.profile = prof; store.set('profile', prof);
  if (!prof.demo) cleanupSeedChats();
  const convs = normalizeConversations(data.conversations || data.chats || data.chatList || data.sessions || data.session_list);
  if (convs.length) { const kept = convs.filter(c => !deletedSyncedIds.has(String(c.id))); kept.forEach(c => { c.archived = archivedSyncedIds.has(String(c.id)); }); state.syncedChats = kept; store.set('syncedChats', kept); state.activeSyncedId = null; }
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
  if (state.view === 'settings') renderSetPage();
  const msg = '已同步「' + (prof.name || '登录账户') + '」' + (convs.length ? ('，对话 ' + convs.length + ' 条') : '');
  toast(msg); setSyncStatus(msg);
  return prof;
}
function clearSyncData() {
  state.profile = null; store.set('profile', null);
  state.syncedChats = []; store.set('syncedChats', []);
  archivedSyncedIds.clear(); deletedSyncedIds.clear(); persistSyncedMarks();
  state.activeSyncedId = null;
  renderAccount(); renderChatList($('#sb-search-input')?.value || '');
  if (state.view === 'settings') renderSetPage();
  setSyncStatus('已清除同步账户，恢复显示演示账户。');
  toast('已清除同步账户');
}
function openSync() {
  $('#ov-sync').classList.remove('hidden');
  updateNativeLoginUI();
  const p = curProfile();
  setSyncStatus(p.demo
    ? '尚未同步，当前显示演示账户 HongBin2。点上方「在浏览器中登录豆包」完成登录后即可自动同步你的账户。'
    : '当前账户：' + (p.name || '') + '（' + (p.plan || '') + '），同步于 ' + (p.syncedAt ? new Date(p.syncedAt).toLocaleString('zh-CN') : ''));
}
function closeSync() { $('#ov-sync').classList.add('hidden'); }
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch {}
  const ta = document.createElement('textarea');
  ta.value = t; document.body.appendChild(ta); ta.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch {}
  ta.remove(); return ok;
}
window.addEventListener('message', e => {
  if (!e.data || e.data.type !== 'doubao-mini-sync' || !e.data.data) return;
  if (e.origin && e.origin !== 'https://www.doubao.com') return;
  applySyncData(e.data.data, '书签脚本自动回传');
  closeSync();
});

function directMsgsMap(list) {
  return (list || []).map(m => ({
    role: m.role === 'user' ? 'me' : 'bot',
    text: m.text || '',
    atts: (m.images || []).filter(u => typeof u === 'string' && u.trim()).map(u => ({ type: 'img', src: u })),
    mid: m.messageId || '', replyId: m.replyId || '',
  }));
}
async function refreshDirectChat(c) {
  if (!c.serviceId) return;
  try {
    const data = await dbxOpenConversation(String(c.serviceId));
    const msgs = directMsgsMap(data.messages || []);
    if (msgs.length) { c.msgs = msgs; saveChats(); renderMsgs(); }
  } catch (e) { toast('刷新对话失败：' + e.message); }
}
async function cacheConvMessages(c) {
  if (!c || !c.id || !hasDirectCookie()) return;
  try {
    const data = await dbxOpenConversation(String(c.id));
    const msgs = directMsgsMap(data.messages || []);
    if (!msgs.length) return;
    let chat = state.chats.find(x => x.serviceId === c.id);
    if (!chat) { chat = { id: 'svc_' + c.id, serviceId: c.id, title: c.title || '网页版对话', ts: Date.now(), msgs }; state.chats.unshift(chat); }
    else chat.msgs = msgs;
    if (data.conversation && data.conversation.title) chat.title = data.conversation.title;
    saveChats();
  } catch {}
}
async function openDirectChat(c) {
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
  loading.innerHTML = `<div class="m-av"><img src="${botAvatar()}" alt=""></div><div class="m-body"><div class="m-name">豆包</div><div class="m-bubble"><span class="typing"><i></i><i></i><i></i></span></div></div>`;
  box.appendChild(loading); scrollMsgs();
  try {
    const data = await dbxOpenConversation(c.id);
    loading.remove();
    const msgs = directMsgsMap(data.messages || []);
    if (msgs.length) { chat.msgs = msgs; saveChats(); renderMsgs(); }
    if (data.conversation && data.conversation.title) {
      chat.title = data.conversation.title; c.title = data.conversation.title;
      saveChats(); $('#topbar-title').textContent = chat.title;
      renderChatList($('#sb-search-input').value);
    }
    if (!msgs.length && !(chat.msgs || []).length) toast('该对话暂无可加载的历史消息');
  } catch (e) {
    loading.remove();
    if (chat.msgs && chat.msgs.length) { renderMsgs(); toast('当前网络不可用，已展示本地缓存的对话'); }
    else toast('加载网页版对话失败：' + e.message);
  }
}
function deleteSyncedChat(c) {
  if (hasDirectCookie()) {
    dbxDeleteConversation(c.id)
      .then(() => toast('已在网页版删除该对话'))
      .catch(e => toast('网页版删除失败，仅本地移除：' + e.message));
  } else {
    toast('已移除（仅本地）');
  }
  deletedSyncedIds.add(String(c.id));
  archivedSyncedIds.delete(String(c.id));
  persistSyncedMarks();
  state.syncedChats = state.syncedChats.filter(x => x.id !== c.id);
  store.set('syncedChats', state.syncedChats);
  const svcIds = state.chats.filter(x => x.serviceId === c.id).map(x => x.id);
  if (svcIds.length) {
    const wasActive = svcIds.includes(state.activeId);
    state.chats = state.chats.filter(x => x.serviceId !== c.id);
    saveChats();
    if (wasActive) { state.activeId = null; switchView('home'); }
  }
  if (state.activeSyncedId === c.id) state.activeSyncedId = null;
  renderChatList($('#sb-search-input').value);
}

/* ---------------- 通话/相机按钮事件等 ---------------- */
function drawerNav(nav) {
  const closeMobile = () => {
    if (window.innerWidth < 980) { $('#app').classList.remove('sb-open'); $('#dr-scrim').classList.add('hidden'); }
  };
  if (nav === 'main') openMainChat();
  else if (nav === 'new') newChat();
  else if (nav === 'work') { switchView('home'); setHomeMode('work'); setTimeout(() => $('#input').focus(), 60); }
  else if (nav === 'aicreate') openCreationWeb();
  else switchView(nav);
  closeMobile();
}

function wire() {
  // 抽屉侧栏
  const appEl = $('#app');
  const closeMobileDrawer = () => {
    if (window.innerWidth < 980) { appEl.classList.remove('sb-open'); $('#dr-scrim').classList.add('hidden'); }
  };
  $('#btn-menu').onclick = toggleDrawer;
  $('#dr-scrim').onclick = closeMobileDrawer;
  const drThemeBtn = $('#dr-theme-btn');
  if (drThemeBtn) drThemeBtn.onclick = () => {
    const darkNow = document.documentElement.dataset.theme === 'dark';
    state.settings.theme = darkNow ? 'light' : 'dark';
    saveSettings(); applyTheme();
    try { if (setStack.length && setStack[setStack.length - 1] === 'fontbg') renderSetPage(); } catch {}
  };
  $('#dr-search-btn').onclick = () => {
    $('#sidebar').classList.add('dr-searching');
    $('#dr-searchrow').classList.remove('hidden');
    $('#sb-search-input').focus();
  };
  const exitSearch = () => {
    $('#sb-search-input').value = '';
    $('#sidebar').classList.remove('dr-searching');
    $('#dr-searchrow').classList.add('hidden');
    renderChatList('');
  };
  $('#dr-search-close').onclick = exitSearch;
  $('#sb-search-input').oninput = e => renderChatList(e.target.value);
  $('#sb-search-input').onkeydown = e => { if (e.key === 'Escape') exitSearch(); };
  $$('#dr-menu .dr-item[data-nav]').forEach(b => b.onclick = () => drawerNav(b.dataset.nav));
  $('#dr-more-btn').onclick = () => {
    const m = $('#dr-more');
    m.classList.toggle('hidden');
    drExpanded = !m.classList.contains('hidden');
    $('#dr-more-label').textContent = drExpanded ? '收起' : '更多';
    syncDrawerChrome();
  };
  $('#dr-archived-chip').onclick = () => { drArchivedMode = false; setManageMode(false); renderChatList(drSearchText); syncDrawerChrome(); };
  const recentMenu = $('#dr-recent-menu');
  const closeRecentMenu = () => recentMenu.classList.add('hidden');
  const drRefreshBtn = $('#dr-refresh-btn');
  if (drRefreshBtn) drRefreshBtn.onclick = async () => {
    if (drRefreshBtn.classList.contains('spin')) return;
    drRefreshBtn.classList.add('spin');
    try {
      const ok = await syncDirect();
      if (!ok) toast(hasDirectCookie() ? '同步失败，请检查网络后重试' : '未检测到登录，请先同步登录账户');
    } catch { toast('同步失败，请检查网络后重试'); }
    finally { drRefreshBtn.classList.remove('spin'); }
  };
  $('#dr-recent-more').onclick = e => {
    e.stopPropagation();
    if (recentMenu.classList.contains('hidden')) {
      const head = $('#dr-recent-head').getBoundingClientRect();
      const sb = $('#sidebar').getBoundingClientRect();
      recentMenu.style.top = (head.bottom - sb.top + 4) + 'px';
      recentMenu.classList.remove('hidden');
    } else closeRecentMenu();
  };
  document.addEventListener('pointerdown', e => {
    if (!recentMenu.classList.contains('hidden') && !e.target.closest('#dr-recent-menu') && !e.target.closest('#dr-recent-more')) closeRecentMenu();
  });
  $('#dr-pop-manage').onclick = () => { closeRecentMenu(); setManageMode(true); };
  $('#dr-pop-archived').onclick = () => { closeRecentMenu(); setManageMode(false); drArchivedMode = true; renderChatList(drSearchText); syncDrawerChrome(); };
  $('#dr-recent-done').onclick = () => setManageMode(false);
  $('#dr-backmain').onclick = () => drawerNav('main');
  $('#sb-account').onclick = e => {
    if (!e.target.closest('#dr-switch') && !e.target.closest('#dr-bell') && !e.target.closest('#dr-gear')) openAccountSheet();
  };
  $('#dr-switch').onclick = e => { e.stopPropagation(); openAccountSheet(); };
  $('#dr-bell').onclick = e => { e.stopPropagation(); closeMobileDrawer(); switchView('settings', { setting: 'notify' }); };
  $('#dr-gear').onclick = e => { e.stopPropagation(); closeMobileDrawer(); switchView('settings'); };
  $('#btn-sync').onclick = openSync;
  $$('[data-back]').forEach(b => b.onclick = () => switchView(backTarget()));

  // 顶栏
  $('#btn-call').onclick = () => openCall(false);
  $('#btn-vcall').onclick = () => openCall(true);
  $('#btn-new-topic').onclick = () => newChat();
  $('#topbar-titlebtn').onclick = () => { if (state.view === 'chat') openModelSheet(); };

  // 首页
  $$('#seg-mode button').forEach(b => b.onclick = () => setHomeMode(b.dataset.mode));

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

  // 模式 chips 与模式菜单
  function syncModeChip() {
    const m = state.settings.inputMode || 'fast';
    const lab = $('#chip-mode-label'); if (lab) lab.textContent = m === 'expert' ? '专家' : (m === 'worklite' ? '工作任务 Lite' : '快速');
    const ic = $('#chip-mode-ico'); if (ic) { const u = ic.querySelector('use'); if (u) u.setAttribute('href', m === 'expert' ? '#i-chip' : (m === 'worklite' ? '#i-briefcase' : '#i-sparkle')); }
    $$('#mode-menu .mm-item').forEach(b => b.classList.toggle('on', b.dataset.modepick === m));
  }
  $$('#mode-chips .mchip').forEach(c => c.onclick = () => {
    const k = c.dataset.chip;
    if (k === 'mode') { const mm = $('#mode-menu'); if (mm) mm.classList.toggle('hidden'); return; }
    if (k === 'rec') { startSpeechInput($('#input'), autoGrow); return; }
    if (k === 'ai') { openCreationWeb(); return; }
    if (k === 'call') { openCall(); return; }
  });
  $$('#mode-menu .mm-item').forEach(b => b.onclick = () => {
    state.settings.inputMode = b.dataset.modepick;
    saveSettings();
    syncModeChip();
    const mm = $('#mode-menu'); if (mm) mm.classList.add('hidden');
  });
  syncModeChip();
  document.addEventListener('click', e => {
    const mm = $('#mode-menu');
    if (mm && !mm.classList.contains('hidden') && !e.target.closest('#mode-menu') && !e.target.closest('#chip-mode')) mm.classList.add('hidden');
  });
  // 回到底部
  const msgsEl = $('#msgs');
  const sdb = $('#btn-scrolldown');
  if (msgsEl && sdb) {
    msgsEl.addEventListener('scroll', () => {
      const away = msgsEl.scrollHeight - msgsEl.scrollTop - msgsEl.clientHeight > 160;
      sdb.classList.toggle('hidden', !away);
    });
    sdb.onclick = () => { msgsEl.scrollTop = msgsEl.scrollHeight; sdb.classList.add('hidden'); };
  }

  // 附件
  $$('[data-act]', $('#dock')).forEach(b => {
    const a = b.dataset.act;
    if (b.closest('.attach-panel') || b.classList.contains('icon-btn')) {
      b.onclick = e => {
        e.stopPropagation();
        if (a === 'camera') openCamera();
        if (a === 'album') openPicker();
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
    if (!e.target.closest('#attach-panel') && !e.target.closest('[data-act="album"]') && !e.target.closest('[data-act="file"]') && !e.target.closest('[data-act="camera"]') && !e.target.closest('[data-act="call"]') && !e.target.closest('#attach-panel')) {
      $('#attach-panel').classList.add('hidden');
      document.body.classList.remove('attach-on');
    }
    if (!e.target.closest('#emoji-pop') && !e.target.closest('#btn-emoji')) $('#emoji-pop').classList.add('hidden');
  });

  // 最近照片：真实历史图片（无则整区隐藏）
  renderAttachRecent();

  // 表情
  const emojis = ['😀','😄','😂','🥰','😍','🤔','😅','😭','👍','👏','🙏','💪','🎉','❤️','🔥','✨','🌙','☀️','🍀','🌈','☕','🍔','⚽','🎵','📚','💻','🧠','🚀','🐱','🐶','🌸','⭐'];
  const ep = $('#emoji-pop');
  emojis.forEach(em => {
    const b = document.createElement('button'); b.textContent = em;
    b.onclick = () => { input.value += em; autoGrow(); input.focus(); };
    ep.appendChild(b);
  });
  $('#btn-emoji').onclick = e => { e.stopPropagation(); ep.classList.toggle('hidden'); $('#attach-panel').classList.add('hidden'); };
  $('#btn-plus').onclick = e => {
    e.stopPropagation();
    const p = $('#attach-panel');
    if (p.classList.contains('hidden')) openAttach();
    else p.classList.add('hidden');
  };
  const __toneStart='data:audio/mpeg;base64,//OExAAAAAAAAAAAAFhpbmcAAAAPAAAAFwAAClAACgoKChkZGRklJSUlJT4+Pj5ISEhIUlJSUlJcXFxcZmZmZnNzc3NzfX19fYeHh4eRkZGRkZubm5ulpaWlr6+vr6+5ubm5w8PDw83Nzc3N19fX1+Hh4eHr6+vr6/X19fX/////AAAAPExBTUUzLjEwMAI4AAAAAAAAAAAUICQCoCIAABAAAApQi9JBugAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA//NExAANCGKUX08IAgrl3/AAiSp80ydlzUdmA0yDi3ibi5lzZ8PFer2d/HufKAgCAY5/hjl/4P8p/l38EHZc/wwqKwEAcv1Gw1Gw2GwAAAU0AF8QgiHGhPNNAPefC4Y4//NkxB4ksfbGX5qhIoEWSazSDgp1KRhQJr4CGAEtjyEC7kFs4AgADBmgYRE4rL0DEjABlIGNEhbtiBEeUfBukFzAcoHFkmMyK8Q4khyfiBhChBxSoyYuAxZJJbfjLEiMmR5SJAilI6tEyV/Js2K5OHSqVy4XnMVsl//NS+dMjTqaMjCiAZ8x6M9oMDBBdjA0//NUxA4dyM3oAZ/YAEqBMArASTBagaU+eOkaMyBLIDRhij8xMAIrMAMBzjAQAO83DwEMNMVISzOY1MAysUMcMFwBIzAhQdICDZwgekwcM0ESyrgECpiAGAAH9/8Py/ttpTEnKmf///edjDktpREeNy4fDH//yNXB//OUxAEuad51n5zwAhGceJKTRxNAAAA/TK1B00QAA/2/cdMPCVTK5LCoBEJIIJJrqNw49bBzOrW3Nj89kw8BqAMBmYryhxmCgZtTcSN2zXHOfMYcFswJgJDAXAYMEsGYwMAiR4HQwDgL//v+YDAERgRADCQD4MAGBQChgIAGmAMAO4TlO93///AwEcPNcd5UjTIBiiApNFH1+e////tISEZJB8MSy1+u1pU7VXD/////58YlnKSk596axxxrU1NQjrAieWCq1Ko1LrXyl2Xdruy7tI4RgBYBUYB+AUGAFAM5gSwCSYDoB/mCJAPJgsYd//NExCocqMYgAd/oAEGMNkSRl2aIEcnj4YGTaBgRh+4coYfGI3HfUwmvR/mJh1GUwbGIYWGEYOGCYCLOYC16XRqHpd9LS0vatLZEQ8NiUFVA0MBr8S3/94YGAxCEDY0g//NExAoRiJ4MAKf6pDzbTArgLcwOMD6MFIBhzCJQw4xJIqjMWr5vzffhH8xSUF8MG+AMDCBAjJBSzK+QDZEkjCIE0enBj1ft7qq30AACD3+AAN629eZjoFnkAFxgDAAM//NExBYP2IYyXqewwskwOI8MMcKE11F4zD3FfMIYGQwPQNT3s8QPpQQN1LYZ7f/kft0/Z/ntFegApy7gAf+f/hh+ev/PPdaQu0pkl6QggAArMAzAOYdqOVRuMKgVSWbK//NExCkROIItf13AAl2gItAlTAuHy8Qc/7fL/l/yjiE/fXeH1HEuLyBNBQKhUKlxyyzbf8AADd7C7cpcss6zQ3OxaVBrTwqDNtOIcT4hUWWNYQAAw20AONG4Db7XC6Ix//NUxDcjKk6qX5qtIwrogNAQc8mDQDbBJAaV4OAgbOamSqnQNFxNhGlUxImZOvXWmfaPZ4mCHF1zFupSfUzMfQqWxugpzFalrdA0W+m7l8vlycMT7mheSYy/smbqb+XyKGWN+oA+XbcADUkloo60UVJJJTImhlhA//NExBUMwJadn9QwAmAwcIMTCdhcwTjVvIkUaWdg1LPKnYK+W/5Y9xL/lRaXAAALt/6AA+1E9MFHW5MNRRCAgNCeKxkcWp1L155EEAORMwmAYEAYMgeOBEBgamdN79P+//NExDUO6IYu/hZ6ho+/R/p+R0pQAAA557AAH9f+ZjmClxPoX5AWJAY1qBtPxhYjBm4lT2Y/g55gmBGGBmCCcK51BAuIGgtQo7xrX3+O7fX/lv8t3bmyBXf/gAc5+GHP//NExEwQOIoKPqeywv3hhz/3lSxp2mGqBBQDzB0WjNuADWEAjBQAUmzZH0C5F7GJ/wfwfA+XfAAYxAyr//XzqohQACmoLddsAABRv97j+vZEQ9voMJCgRx5d3nKXHyiM//NExF4PWIIaH114AuU2N/DvxfThF4fqPEUZTLD2HfE4IOEpUadFzd2D5RyBUt6fl4IABmgADAKBQMBwAAAJe/y+OoSFL9FVDfexqxW78t/iL+7/q//VgA4AGv////////NExHMRAJZlf4bLYv/8q7gtNTRLIpEGEYqGRp2HKojG6RdmLQQigBKgApDOhd0PWn//////+umAwAPj//gAL/+9bisKSLMEIIRubi8poYXo7OnF3ta9I3O5L/Uzy/+m//NExIIJeHcp34HFIv9f3Wr9zkxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVUBgABeOP+AAv8Bj8xSZNBkvcCJgt/Y5F69yPzuEJQBst+YM/92j2RnoVu1qTEFNRTMu//NExK8NAIYBR93AAjEwMKqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqWEW0jwFAGi3NaTEFNRTMu//NExM4LgH4Bvgv4hjEwMKqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqvbawFbt/+AAiPZ99a9IAHr6HEBi04PvKH4IOUQg+H1g+fKAnEAYgg4uH4nfIUHJR1tdTEFNRTMu//NExNgK2H4CXgp0ojEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVIQnERAaNHBQ1TEFNRTMu//NExLYCcHIkAABSgTEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX6xUVVTEFNRTMu//NExN4MaGJqXghEKjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMu//NExLUCMGowAABSoTEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NExLAA0ADcAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NExKwAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV';
const __toneDone='data:audio/mpeg;base64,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//NExGIMqIZRngv0pi4P6PB8+nKO8NPbA5JiiCKVvVobHpXpAA3LvwAMsrRWlAzK8DP9WegRDqaFB2KB0FwJEymQeQKeQV0Iv6+5OBFnya0rNH0t3pGQACdu/AAWI1Km//NExIIRIJYGPg66irMDL1KWzVvQMmeAZx/K4OSu7GaUFcqCp325UShQO6r9JZ7/CnIrd0VRoAACXb9bJGykskPWEPncfVcwOGjBXoJIxIOcWLWcnYDKFI5z33/v+csZ//NExJAMeH4lngjyaupMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVqQm2/AAXmiecntcq0WwYKuQx9LQXEHNHOvYHI/LAVWMf99zzrUkmNp1f/761TEFNRTMu//NExLEMqIYaPgl0MjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVXEQLuAoFIyXZlsTEFNRTMu//NExNELAIoGWAj2ojEwMKqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq4AAqAB/9DKEVTEFNRTMu//NExNkLIH4JXgs0ijEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMu//NExLYCeH4EAAFepDEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NExLUCGAY2QAhEAlVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NExKwAAAF4AAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV';
function uiTone(k){try{const a=new Audio(k==='done'?__toneDone:__toneStart);a.volume=.45;const p=a.play();if(p&&p.catch)p.catch(()=>{});}catch(e){}}
  function setVoiceMode(on) {
    const t = $('#input');
    t.dataset.voiceMode = on ? '1' : '';
    t.placeholder = on ? '按住说话' : '发消息或按住说话…';
    t.readOnly = on;
    t.style.webkitUserSelect = on ? 'none' : '';
    t.style.userSelect = on ? 'none' : '';
    $('#btn-mic').classList.toggle('hidden', on);
    $('#btn-voice').classList.toggle('hidden', !on);
    if (!on) t.focus();
  }
  $('#btn-voice').onclick = () => {
    const was = $('#input').dataset.voiceMode === '1';
    setVoiceMode(!was);
    uiTone(was ? 'done' : 'start');
    if (was) toast('已切换为文字输入');
  };
  $('#btn-mic').onclick = () => $('#btn-voice').click();
  let holdSR = null, holdText = '', holdStream = null, holdActive = false, holdHadSR = false;
  let holdRec = null, holdChunks = [], holdStartY = 0, holdCancelled = false;
  function holdStart(e) {
    const t = $('#input');
    if (t.dataset.voiceMode !== '1' || holdActive) return;
    e.preventDefault();
    holdActive = true; holdText = ''; holdHadSR = false;
    holdChunks = []; holdCancelled = false; holdStartY = (e.clientY || 0);
    try { if (t.setPointerCapture && e.pointerId != null) t.setPointerCapture(e.pointerId); } catch {}
    try { window.MiniBridge?.postMessage?.(JSON.stringify({ action: 'mediaPerms', for: 'mic' })); } catch {}
    const hh0 = $('#hold-hint'); if (hh0) { hh0.classList.remove('hidden'); hh0.classList.remove('cancel'); const tx0 = hh0.querySelector('.hold-hint-txt'); if (tx0) tx0.textContent = '松开结束 · 上滑取消'; }
    t.classList.add('holding'); t.placeholder = '松开结束…';
    uiTone('start');
    try {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (SR) {
        holdHadSR = true;
        holdSR = new SR();
        holdSR.lang = 'zh-CN'; holdSR.interimResults = true; holdSR.continuous = true;
        holdSR.onresult = ev => { let s = ''; for (const r of ev.results) s += r[0].transcript; holdText = s; t.value = s; autoGrow(); };
        holdSR.onerror = () => {};
        holdSR.start();
      }
    } catch {}
    try {
      const p = navigator.mediaDevices && navigator.mediaDevices.getUserMedia({ audio: true });
      if (p && p.then) p.then(s => { holdStream = s; try { const mt = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'].find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || ''; holdRec = new MediaRecorder(s, mt ? { mimeType: mt } : undefined); holdRec.ondataavailable = ev => { if (ev.data && ev.data.size) holdChunks.push(ev.data); }; holdRec.start(200); } catch {} }).catch(() => { if (!holdHadSR && !holdRec) toast('语音转文字不可用，可点右上角电话与豆包语音聊天'); });
      else if (!holdHadSR) toast('语音转文字不可用，可点右上角电话与豆包语音聊天');
    } catch { if (!holdHadSR) toast('语音转文字不可用，可点右上角电话与豆包语音聊天'); }
  }
  function holdEnd() {
    if (!holdActive) return;
    holdActive = false;
    const t = $('#input');
    t.classList.remove('holding');
    try { if (holdSR) holdSR.stop(); } catch {}
    holdSR = null;
    try { if (holdStream) holdStream.getTracks().forEach(tr => tr.stop()); } catch {}
    holdStream = null;
    const hh2 = $('#hold-hint'); if (hh2) { hh2.classList.add('hidden'); hh2.classList.remove('cancel'); }
    uiTone('done');
    const finishVoice = blob => {
      if (holdCancelled) { t.placeholder = '按住说话'; toast('已取消发送'); return; }
      if (holdText.trim()) { const txt = holdText; setVoiceMode(false); t.value = txt; autoGrow(); return; }
      if (blob && blob.size > 1024) {
        const rd = new FileReader();
        rd.onload = () => {
          addAtt({ type: 'file', name: '语音消息.' + (blob.type.includes('mp4') ? 'm4a' : 'webm'), size: blob.size, src: rd.result });
          setVoiceMode(false);
          t.value = '请把这段语音转成文字，逐字复述并回答其中的问题';
          autoGrow(); sendMsg(); toast('已按语音消息发送');
        };
        rd.readAsDataURL(blob);
        return;
      }
      t.placeholder = '按住说话'; if (holdHadSR) toast('未听到内容，再试一次');
    };
    if (holdRec) {
      const rec = holdRec; holdRec = null;
      rec.onstop = () => { let b = null; try { b = new Blob(holdChunks, { type: rec.mimeType || 'audio/webm' }); } catch {} holdChunks = []; finishVoice(b); };
      try { rec.stop(); } catch { finishVoice(null); }
    } else finishVoice(null);
  }
  const inpHold = $('#input');
  inpHold.addEventListener('pointerdown', holdStart);
  window.addEventListener('pointermove', e => {
    if (!holdActive) return;
    const c = (e.clientY || 0) < holdStartY - 70;
    if (c !== holdCancelled) {
      holdCancelled = c;
      const hh = $('#hold-hint');
      if (hh) { hh.classList.toggle('cancel', c); const tx = hh.querySelector('.hold-hint-txt'); if (tx) tx.textContent = c ? '松开取消发送' : '松开结束 · 上滑取消'; }
    }
  }, { passive: true });
  inpHold.addEventListener('pointerup', holdEnd);
  inpHold.addEventListener('pointerleave', holdEnd);
  inpHold.addEventListener('pointercancel', holdEnd);

  // 文件：图片单选进裁剪编辑器（可跳过），多选直接添加；文档可多选
  $('#file-album').onchange = e => {
    const files = [...e.target.files];
    e.target.value = '';
    if (!files.length) return;
    if (files.length === 1 && /^image\/(jpeg|png|webp|bmp)/.test(files[0].type || '')) {
      const f = files[0];
      const r = new FileReader();
      r.onload = () => openCrop(r.result, f.name);
      r.readAsDataURL(f);
      return;
    }
    files.forEach(f => {
      const r = new FileReader();
      r.onload = () => addAtt({ type: 'img', src: r.result, name: f.name, size: f.size });
      r.readAsDataURL(f);
    });
  };
  $('#file-doc').onchange = e => {
    [...e.target.files].forEach(f => {
      const r = new FileReader();
      r.onload = () => addAtt({ type: 'file', name: f.name, size: f.size, src: r.result });
      r.readAsDataURL(f);
    });
    e.target.value = '';
  };

  // 相机
  $('#cam-cancel').onclick = closeCamera;
  $('#cam-shot').onclick = () => {
    const v = $('#cam-video');
    if (!v || !v.videoWidth) { toast('相机未就绪，请稍候'); return; }
    const scale = Math.min(1, 2048 / Math.max(v.videoWidth, v.videoHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(v.videoWidth * scale)); c.height = Math.max(1, Math.round(v.videoHeight * scale));
    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
    closeCamera();
    openCrop(c.toDataURL('image/jpeg', .88), '相机照片.jpg', true);
  };

  // 通话
  $('#ca-end').onclick = () => $('#ov-callend').classList.remove('hidden');
  $('#callend-cancel').onclick = () => $('#ov-callend').classList.add('hidden');
  $('#callend-ok').onclick = () => { $('#ov-callend').classList.add('hidden'); closeCall(); };
  $('#call-more').onclick = e => showPopMenu(e.currentTarget, [
    { icon: 'i-mic', label: '麦克风开/关', fn: () => toggleMic() },
    { icon: 'i-chat', label: '字幕开/关', fn: () => $('#call-word').click() },
    { icon: 'i-image', label: '切换情景', fn: () => $('#call-scene').click() },
    { icon: 'i-x', label: '结束通话', danger: true, fn: () => $('#ov-callend').classList.remove('hidden') },
  ]);
  $('#call-word').onclick = () => { const p = $('#speak-pill'); const off = p.classList.toggle('hidden'); $('#call-word').style.opacity = off ? '.55' : ''; toast(off ? '字幕已关闭' : '字幕已开启'); };
  const scenePill = $('#call-scene-pill');
  if (scenePill) scenePill.onclick = () => $('#call-scene').click();
  $('#ca-mic').onclick = toggleMic;
  $('#call-mute').onclick = toggleMic;
  $('#ca-video').onclick = async () => {
    const v = $('#call-video');
    try {
      if (!v.classList.contains('hidden')) {
        callStream?.getVideoTracks().forEach(t => t.stop());
        v.classList.add('hidden'); $('#orb').style.visibility = ''; $('#ca-video').classList.remove('on-white');
      } else {
        const vs = await navigator.mediaDevices.getUserMedia({ video: true });
        vs.getVideoTracks().forEach(t => callStream?.addTrack(t));
        v.srcObject = vs; v.classList.remove('hidden'); $('#orb').style.visibility = 'hidden'; $('#ca-video').classList.add('on-white');
      }
    } catch { toast('摄像头不可用'); }
  };
  $('#ca-share').onclick = async () => { try { const ds = await navigator.mediaDevices.getDisplayMedia({ video: true }); const v = $('#call-video'); v.srcObject = ds; v.classList.remove('hidden'); $('#orb').style.visibility = 'hidden'; toast('屏幕共享中'); const tr = ds.getVideoTracks && ds.getVideoTracks()[0]; if (tr) tr.onended = () => { v.classList.add('hidden'); v.srcObject = null; $('#orb').style.visibility = ''; }; } catch { toast('屏幕共享不可用'); } };
  let scene = 0;
  $('#call-scene').onclick = () => {
    scene = (scene + 1) % 3;
    $('#orb').style.filter = `blur(2px) hue-rotate(${scene * 120}deg)`;
    const pill = $('#call-scene-pill');
    if (pill) { pill.classList.toggle('hidden', scene === 0); pill.textContent = ['▦ 选择情景', '▦ 极光情景', '▦ 落日情景'][scene]; }
    toast(['情景：默认光球', '情景：极光', '情景：落日'][scene]);
  };

  // 插件/AI创作等页面绑定在各自 bind 函数中（boot 调用）

  // 隐藏浏览器（Via）绑定在 viaInit 中

  // 设置（单栏推页）
  bindSetPageOnce();
  bindAccountSheet();
  bindConfirm();

  // 账户同步弹窗
  $('#sync-close').onclick = closeSync;
  const nlb = $('#native-login-btn'); if (nlb) nlb.onclick = nativeOpenLogin;
  const nib = $('#native-import-btn'); if (nib) nib.onclick = () => {
    if (window.MiniBridge && window.MiniBridge.postMessage) window.MiniBridge.postMessage(JSON.stringify({ action: 'importCookie' }));
    else toast('应用内导入仅在 App 内可用');
  };
  $('#sync-clear').onclick = clearSyncData;

  // 快捷键
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey) {
      if (e.shiftKey && e.key.toLowerCase() === 'b') { e.preventDefault(); openVia(''); }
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
  applyFontScale();
  renderAccount();
  renderChatList();
  renderQuick();
  renderWorkPanel();
  renderPlugins();
  renderAiCreate();
  renderLibrary();
  renderProjects();
  viaInit();
  bindPlugins();
  bindAiCreate();
  bindTasks();
  bindLibrary();
  bindProjects();
  renderAtts();
  wire();
  autoGrow();
  initNative();
  if (hasDirectCookie()) syncDirect().catch(() => {});
  ensureMainChat();
  cleanupSeedChats();
  switchView('home');
  setTimeout(warmImgCache, 1500);
}
document.addEventListener('DOMContentLoaded', boot);
