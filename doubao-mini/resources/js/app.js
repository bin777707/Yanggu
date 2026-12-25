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
    theme: 'dark', voice: '默认', fontScale: 1, defaultMode: '对话', msgBehavior: '引导',
    customInstr: '', compliance: false, wmDoc: '有水印', wmImg: '有水印',
    defModelChat: '记忆上次', defModelWork: '记忆上次', avatarPick: 'female',
    voiceName: '温柔妹子（升级版）', voicePitch: 100, voiceSpeed: 100, subTab: 'standard', subPlan: 0,
    sw: { enterSend: true, autoSave: true, minor: false, cam: true, mic: true, loc: false, startup: true,
      remind: true, memory: true, voiceBg: true,
      nBanner: true, nPreview: true, nChat: true, nTask: true, nActive: true,
      cookieRemote: true, clipRead: false, minorMode: false, minorRemind: true, minorWeb: true, minorAi: true },
  }, store.get('settings', {})),
  browser: { stack: [], idx: -1, url: '' },
  history: store.get('history', []),
};

function seedChats() {
  const t = ['新对话', '文章提取整理与衔接', '图片相关', '图片相关', '英语听力问答任务说明', '学科名作业（2026年12月17日）', '解答（Markdown格式）', '对话主题'];
  const c = t.map((title, i) => ({ id: 'c' + Date.now() + i, title, ts: Date.now() - i * 864e5, msgs: [] }));
  store.set('chats', c);
  return c;
}
const saveChats = () => store.set('chats', state.chats);
const saveSettings = () => store.set('settings', state.settings);

/* ---------------- 账户（跟随网页版登录账户同步，未同步时用演示账户） ---------------- */
const DEMO_PROFILE = {
  name: '用户', plan: '免费版', phone: '+86 138****0000',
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
const TITLES = { home: '豆包', chat: '对话', plugins: '插件·技能', aicreate: 'AI 创作', tasks: '定时任务', library: '资料库', projects: '项目', settings: '设置', via: '浏览器' };
let navPrevView = null;
function backTarget() { return (navPrevView && navPrevView !== 'via') ? navPrevView : 'home'; }
function switchView(v, opts = {}) {
  const fromView = state.view;
  if (fromView && fromView !== v && fromView !== 'via') navPrevView = fromView;
  state.view = v;
  $$('.view').forEach(el => el.classList.add('hidden'));
  const vel = $('#view-' + v);
  if (vel) vel.classList.remove('hidden');

  // 输入坞跟随首页/对话
  const dock = $('#dock');
  if (v === 'home') $('#dock-slot-home').appendChild(dock);
  if (v === 'chat') $('#dock-slot-chat').appendChild(dock);
  dock.style.display = (v === 'home' || v === 'chat') ? '' : 'none';

  // 顶栏：仅首页/对话显示（其余页面自带页头）
  const inChat = v === 'chat';
  $('#topbar').style.visibility = (v === 'home' || inChat) ? 'visible' : 'hidden';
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
  if (svc.ready) { openServiceChat(c); return; }
  if (isNative()) { openExternal(c.url); toast('已在独立窗口打开网页版对话'); return; }
  openVia(c.url);
}

/* 抽屉状态：搜索 / 已归档筛选 / 管理模式 / 更多展开（按原版层级） */
let drArchivedMode = false;
let drManageMode = false;
let drExpanded = false;
let drSearchText = '';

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
  if (title) title.textContent = searching ? '搜索结果' : (drArchivedMode ? '已归档' : '最近');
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
  c.archived = !c.archived;
  if (kind === 'local') saveChats();
  toast(c.archived ? '已归档' : '已取消归档');
  renderChatList(drSearchText);
  syncDrawerChrome();
}

function deleteLocalChat(id) {
  state.chats = state.chats.filter(x => x.id !== id);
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
  let any = false;
  box.innerHTML = '';
  const mk = (kind, c, tag) => {
    if (archivedView ? !c.archived : c.archived) return;
    if (f && !c.title.includes(f)) return;
    any = true;
    const active = kind === 'synced' ? c.id === state.activeSyncedId : c.id === state.activeId;
    const el = document.createElement('button');
    el.className = 'dr-item2' + (active ? ' on' : '');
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
  for (const c of state.syncedChats) mk('synced', c, '网页');
  for (const c of state.chats) { if (c.id !== 'main') mk('local', c, ''); }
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
      if (name === '作品商城') { switchView('aicreate'); return; }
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
    openExternal('https://www.doubao.com/');
    toast('已在应用窗口中打开网页版豆包');
  } else {
    openVia('https://www.doubao.com/');
  }
}

/* ---------------- 输入坞 ---------------- */
function autoGrow() {
  const t = $('#input');
  t.style.height = 'auto';
  t.style.height = Math.min(t.scrollHeight, 160) + 'px';
  const has = !!t.value.trim() || !!state.atts.length;
  const send = $('#btn-send'), voice = $('#btn-voice');
  if (send) { send.classList.toggle('hidden', !has); send.disabled = !has; }
  if (voice) voice.classList.toggle('hidden', has);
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
    return '我看到了你发送的图片。**演示模式**下我无法真正识别图片内容 —— 通过抽屉右下角齿轮进入「关于豆包」，点底部空白区打开内置浏览器进入网页版豆包，就能上传图片获得完整的视觉理解能力。';
  if (atts && atts.some(a => a.type === 'file'))
    return '文件已收到。在网页版豆包中我可以直接解析文档内容（PDF / Word / 表格都可以），本地演示模式暂不支持读取文件。';
  const t = text.toLowerCase();
  const has = (...k) => k.some(x => t.includes(x));
  if (has('你好', '您好', 'hi', 'hello', '在吗')) return '你好呀！我是豆包 mini 的本地演示助手 👋\n\n当前是**离线演示模式**，回复由本地生成。连接本地服务并扫码登录后，即可使用完整的网页版能力。';
  if (has('周报', '工作总结')) return '好的，帮你拟一份周报框架：\n\n**本周进展**\n1. 完成 Doubao-enhance 客户端 UI 高仿还原\n2. 打通网页版嵌入与内核浏览器\n3. 语音通话、附件面板联调完成\n\n**下周计划**\n1. 打包发布 mini 安装包\n2. 补充浅色主题\n\n**风险与求助**\n- 需要确认应用商店上架材料';
  if (has('翻译', 'translate', '英文')) return 'Sure! Here is the translation:\n\n> 今天天气真不错\n\n**Today the weather is really nice.**\n\n需要更口语化或更正式的版本可以告诉我～';
  if (has('代码', 'python', '脚本', 'code')) return '这是一个批量重命名文件的 Python 示例：\n\n```python\nfrom pathlib import Path\n\nfor i, p in enumerate(sorted(Path(".").glob("*.jpg")), 1):\n    p.rename(p.with_name(f"img_{i:03d}{p.suffix}"))\n```\n\n把 `Path(".")` 换成你的目录即可运行。';
  if (has('画', '图像', '柴犬', '图片生成')) return '🎨 图像生成已就绪（演示）：\n\n「一只戴红色围巾的柴犬，吉卜力动画风格，冬日雪景」\n\n在网页版中点击输入框的 **✨ AI创作** 即可生成真实图片。';
  if (has('搜索', '新闻', '大事')) return '🔍 AI 搜索（演示）：本周行业热点摘要 —\n\n1. 多模态智能体正在从「对话」转向「干活」\n2. 端侧小模型 + 云端大模型混合架构成为主流\n3. 浏览器形态的 AI 客户端重新受到关注\n\n完整实时搜索请接入网页版。';
  if (has('你是谁', '介绍', '能做什么')) return '我是 **豆包 mini** —— 一个网页套壳 + 高仿 UI 的轻量客户端：\n\n- 🎯 高仿豆包 App 界面（首页 / 对话 / 通话 / 设置）\n- 🌐 本地服务直连网页版，扫码登录即用\n- 🕶️ 「关于豆包」底部空白藏有内置浏览器，支持无痕浏览\n- 📦 独立打包，体积只有几 MB';
  if (has('谢谢', '感谢', '3q')) return '不客气，随时找我～ 😄';
  if (has('再见', '拜拜', 'bye')) return '再见！保持联系 👋';
  return `我收到了你的消息：「${text.slice(0, 40)}${text.length > 40 ? '…' : ''}」\n\n这是**本地演示回复**。接入网页版后，这里会是真正的豆包在回答 —— 启动本地服务并扫码登录试试。`;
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
  if (m.role === 'bot') {
    el.innerHTML = `<div class="m-av"><img src="${AVATAR_FEMALE}" alt=""></div>
      <div class="m-body"><div class="m-bubble">${attsHTML(m.atts)}<div class="m-text"></div></div>
      <div class="m-acts"><button class="act-copy">复制</button><button class="act-speak">朗读</button></div></div>`;
    el.querySelector('.m-text').innerHTML = md(m.text);
    el.querySelector('.act-copy').onclick = () => { navigator.clipboard?.writeText(m.text); toast('已复制'); };
    el.querySelector('.act-speak').onclick = () => speakText(m.text);
  } else {
    el.innerHTML = `<div class="m-body"><div class="m-bubble">${attsHTML(m.atts)}<div class="m-text"></div></div></div>`;
    el.querySelector('.m-text').innerHTML = md(m.text);
  }
  return el;
}
function speakText(text) {
  try {
    const u = new SpeechSynthesisUtterance(String(text).replace(/[#*`>-]/g, '').slice(0, 400));
    u.lang = 'zh-CN';
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  } catch { toast('当前环境不支持朗读'); }
}

function heroHTML() {
  const sugg = ['帮我写个 C++ 圣诞树代码', '什么是奔猫效应？它如何影响人', '1 的无穷次方为什么不是 1？', '3A 游戏中的 3A 指的是什么？', '上传照片 · 生成真实 3D 建模', '为什么越来越多的家长开始重视阅读？'];
  return `<div class="main-hero">
    <img class="main-face" src="${AVATAR_FEMALE}" alt="">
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
      if (t.startsWith('上传照片')) $('#file-album').click();
    });
    const nt = $('#hero-newtopic');
    if (nt) nt.onclick = () => newChat();
    return;
  }
  if (!c || !c.msgs.length) {
    box.innerHTML = '<div class="msg-note">发送消息开始新对话</div>';
    return;
  }
  c.msgs.forEach(m => box.appendChild(msgEl(m)));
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
  typing.innerHTML = `<div class="m-av"><img src="${AVATAR_FEMALE}" alt=""></div>
    <div class="m-body"><div class="m-bubble"><span class="typing"><i></i><i></i><i></i></span></div></div>`;
  box.appendChild(typing); scrollMsgs();

  if (svc.ready) { sendViaService(c, text, typing); return; }
  if (hasDirectCookie()) { sendDirect(c, text, typing); return; }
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
function closePops() { $('#attach-panel').classList.add('hidden'); $('#emoji-pop').classList.add('hidden'); }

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
async function openCall(videoMode) {
  closePops();
  $('#ov-call').classList.remove('hidden');
  $('#call-video').classList.add('hidden');
  $('#orb').style.visibility = '';
  $('#ca-video').classList.toggle('on-white', !!videoMode);
  try { window.MiniBridge?.postMessage?.(JSON.stringify({ action: 'mediaPerms' })); } catch {}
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
    toast('麦克风不可用，进入演示通话');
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
  $('#ca-mic').classList.toggle('off', !track.enabled);
  $('#call-mute').style.color = track.enabled ? '' : 'var(--red)';
  $('#speak-pill').textContent = track.enabled ? '请说话' : '已静音';
}

/* ---------------- 插件·技能 ---------------- */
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
let plugTab = 'plug', plugCat = '精选';
const plugState = {};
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
  PLUGS.filter(x => x[6] === plugTab && (plugCat === '精选' || x[5] === plugCat || x[5] === '精选')).forEach(([name, desc, uses, color, letter]) => {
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
      toast(plugState[name] ? `已连接「${name}」（演示）` : `已断开「${name}」`);
      renderPlugins();
    };
    list.appendChild(row);
  });
  if (!list.children.length) list.innerHTML = '<div class="empty-state">该分类暂无插件</div>';
}
function bindPlugins() {
  $$('#plug-tabs button').forEach(b => b.onclick = () => {
    plugTab = b.dataset.pt;
    $$('#plug-tabs button').forEach(x => x.classList.toggle('on', x === b));
    renderPlugins();
  });
  $('#plug-search-btn').onclick = () => toast('搜索插件（演示）');
}

/* ---------------- AI 创作 ---------------- */
const AI_CATS = ['推荐', '视频', 'P图', '萌宠', '宝可梦', '动漫'];
const AI_WORKS = [
  ['linear-gradient(150deg,#f6d365,#fda085)', '小满', '328', '动漫'],
  ['linear-gradient(150deg,#a18cd1,#fbc2eb)', 'Luna', '517', '动漫'],
  ['linear-gradient(150deg,#ff5e7a,#ff9a5a)', '阿桔', '164', 'P图'],
  ['linear-gradient(150deg,#43e97b,#38f9d7)', 'momo', '209', '萌宠'],
  ['linear-gradient(150deg,#4facfe,#00f2fe)', '晚风', '432', '视频'],
  ['linear-gradient(150deg,#fbc2eb,#a6c1ee)', '星野', '286', '宝可梦'],
  ['linear-gradient(150deg,#30cfd0,#330867)', 'Kira', '118', '视频'],
  ['linear-gradient(150deg,#fddb92,#d1fdff)', '团子', '764', '萌宠'],
  ['linear-gradient(150deg,#9890e3,#b0f3cd)', '白昼', '193', 'P图'],
  ['linear-gradient(150deg,#f6d365,#ffa18e)', '橘子汽水', '541', '宝可梦'],
];
let aiCat = '推荐';
function renderAiCreate() {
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
  chips.innerHTML = ['生图', '做视频', '照片动起来', '创意扩图'].map(c => `<button class="mchip" data-aichip="${c}">${c}</button>`).join('');
  $$('[data-aichip]', chips).forEach(b => b.onclick = () => { $('#ai-input').value = b.dataset.aichip + '：'; $('#ai-input').focus(); });
  AI_WORKS.filter(w => aiCat === '推荐' || w[3] === aiCat).forEach(([grad, author, likes]) => {
    const el = document.createElement('button');
    el.className = 'ai-card';
    el.innerHTML = `<div class="ai-thumb" style="background:${grad}"></div>
      <div class="ai-card-meta"><span class="a-av" style="background:${grad}">${escHtml(author[0])}</span><span class="a-name"></span><span class="a-like">♥ ${likes}</span></div>`;
    el.querySelector('.a-name').textContent = author;
    el.onclick = () => { $('#ai-input').value = '参考这张作品进行创作：'; $('#ai-input').focus(); };
    grid.appendChild(el);
  });
  if (!grid.children.length) grid.innerHTML = '<div class="empty-state">该分类暂无作品</div>';
}
function bindAiCreate() {
  const send = () => {
    const v = $('#ai-input').value.trim();
    if (!v) { toast('先描述你想创作的内容'); return; }
    $('#ai-input').value = '';
    toast('已提交创作（演示），生成中…');
  };
  $('#ai-input').onkeydown = e => { if (e.key === 'Enter') send(); };
  $('#ai-plus').onclick = () => $('#file-album').click();
  $('#ai-cam').onclick = openCamera;
  $('#ai-mic').onclick = () => toast('语音输入（演示）');
  $('#ai-dots').onclick = () => toast('AI 创作设置（演示）');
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
    else if (act === 'up-img') libCreateDoc('image');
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
  ['豆', '豆包', 'https://www.doubao.com/', '#2e6ae0'],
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
      $('#via-status-text').textContent = '已加载 · ' + viaHost(tab.url);
      renderViaState();
    }
    // 检测 X-Frame-Options 空白拦截（同源可读的空白页）
    setTimeout(() => {
      try {
        const d = f.contentDocument;
        const empty = d && (!d.head || d.head.childNodes.length === 0) && (!d.body || d.body.childNodes.length === 0);
        tab.blocked = !!empty;
        if (empty && viaActiveTab() === tab && tab.url) $('#via-blank').classList.remove('hidden');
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
  $('#via-status-text').textContent = '加载中… ' + viaHost(url);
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
const FALSE_SW = ['clipRead', 'minorMode', 'compliance'];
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
  const svcVal = svc.ready ? '已连接' : (svc.mode ? '已启动·未配置' : '未启动');
  const devCount = (p.devices && p.devices.length) ? p.devices.length : (p.demo ? 4 : 1);
  $('#acct-rows').innerHTML = `
    <div class="s-row plain" data-acct-act="current">
      <span class="avatar" style="width:44px;height:44px">${avatarInner(p)}</span>
      <span class="s-label">${escHtml(p.name)}<small>${escHtml(p.plan || '免费版')} · ${escHtml(p.phone || '未绑定手机号')}</small></span>
      <span class="ri ri-b1" style="border-radius:50%"><svg class="ico16"><use href="#i-check"/></svg></span>
    </div>
    ${sRow({ icon: ri('plus', 'ri-gr'), label: '添加账号', act: 'acct-add', plain: true })}
    <div style="height:10px"></div>
    ${sRow({ icon: ri('user', 'ri-pu'), label: '个人资料', act: 'acct-profile', plain: true })}
    ${sRow({ icon: ri('phone', 'ri-gn'), label: '手机号', val: p.phone || '未同步', act: 'acct-profile' })}
    ${sRow({ icon: ri('music', 'ri-gy'), label: '抖音', val: '去绑定', act: 'acct-bind' })}
    ${sRow({ icon: ri('devices', 'ri-gn'), label: '登录设备管理', val: String(devCount), act: 'acct-logindev' })}
    ${sRow({ icon: ri('shield', 'ri-b1'), label: '授权管理', val: '1', act: 'acct-privacy' })}
    ${sRow({ icon: ri('desktop', 'ri-cy'), label: '本地服务（直连同步）', val: svcVal, act: 'acct-sync' })}
    <div style="height:10px"></div>
    ${sRow({ icon: ri('exit', 'ri-rd'), label: '注销豆包账号', act: 'acct-cancel', danger: true, plain: true })}
    ${sRow({ icon: ri('exit', 'ri-rd'), label: '退出登录', act: 'acct-logout', danger: true })}`;
  $('#ov-account').classList.remove('hidden');
}
function closeAccountSheet() { $('#ov-account').classList.add('hidden'); }
function bindAccountSheet() {
  $('#acct-close').onclick = closeAccountSheet;
  $('#acct-scrim').onclick = closeAccountSheet;
  $('#acct-manage').onclick = () => toast('账号管理（演示）');
  $('#acct-rows').addEventListener('click', e => {
    const row = e.target.closest('[data-acct-act]');
    const actEl = e.target.closest('[data-act]');
    const act = (row && row.dataset.acctAct) || (actEl && actEl.dataset.act) || '';
    if (!act || act === 'current') { if (act === 'current') closeAccountSheet(); return; }
    if (act === 'acct-add' || act === 'acct-sync') { closeAccountSheet(); openSync(); }
    else if (act === 'acct-profile') { closeAccountSheet(); switchView('settings'); openSetPage('profile', true); }
    else if (act === 'acct-logindev') { closeAccountSheet(); switchView('settings'); openSetPage('loginDevices', true); }
    else if (act === 'acct-privacy') { closeAccountSheet(); switchView('settings'); openSetPage('privacy', true); }
    else if (act === 'acct-bind') toast('绑定抖音账号后可同步订单与权益（演示）');
    else if (act === 'acct-cancel') showConfirm('注销豆包账号', '注销后账号数据将被清除，15 天内可登录恢复。确定要注销吗？', '确认注销', true, () => toast('注销申请已提交（演示）'));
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
const AVATAR_FEMALE = 'data:image/png;base64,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';
document.querySelectorAll('[data-face]').forEach(el => { el.innerHTML = '<img src="' + AVATAR_FEMALE + '" alt="">'; });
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
        sRow({ icon: ri('sparkle', 'ri-gr'), label: '订阅豆包', val: '享更多额度', nav: 'sub', plain: true }) +
        sRow({ icon: ri('recycle', 'ri-b1'), label: '订阅与额度管理', nav: 'submanage' })
      )}
      ${card(
        sRow({ icon: '<span class="ri" style="background:transparent;padding:0"><svg style="width:31px;height:31px"><use href="#i-face"/></svg></span>', label: '豆包形象', nav: 'avatar', plain: true }) +
        sRow({ icon: ri('speaker', 'ri-pu'), label: '声音', nav: 'voice' }) +
        sRow({ icon: ri('aa', 'ri-gr'), label: '字号与背景', nav: 'fontbg' }) +
        sRow({ icon: ri('brain', 'ri-b1'), label: '记忆', val: () => effSw('memory') ? '已开启' : '未开启', nav: 'memory' }) +
        sRow({ icon: ri('bell', 'ri-pu'), label: '通知设置', nav: 'notify' })
      )}
      ${card(
        sRow({ icon: ri('chatplus', 'ri-b1'), label: '开启新话题', nav: 'newtopic', plain: true }) +
        sRow({ icon: ri('search', 'ri-b1'), label: '查找聊天内容', nav: 'findchat' })
      )}
      ${card(
        sRow({ icon: ri('launch', 'ri-b1'), label: '启动豆包时打开新对话', sw: 'startup', plain: true }) +
        sRow({ icon: ri('mode', 'ri-b1'), label: '默认开启模式', val: () => state.settings.defaultMode || '对话', act: 'default-mode' }) +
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
        sRow({ icon: ri('switchacct', 'ri-gr'), label: '切换账号', act: 'switch-acct', plain: true }) +
        sRow({ icon: ri('exit', 'ri-rd'), label: '退出登录', act: 'logout', danger: true })
      )}
      <div class="set-foot">Version: 16.2.0<br><span class="bl">由豆包大模型提供支持</span></div>
    </div>`;
  },

  sub() {
    const t = SUB_TABS[state.settings.subTab] || SUB_TABS.standard;
    const tabs = [['free', '免费'], ['standard', '标准'], ['advanced', '高级'], ['premium', '豪华']];
    return `<div class="set-col">
      ${setHead('豆包订阅', `<button class="icon-btn" data-act="sub-menu"><svg class="ico20"><use href="#i-dots"/></svg></button>`)}
      <div style="position:relative">
        <div class="sub-tabs">${tabs.map(([k, l]) => `<button class="${state.settings.subTab === k ? 'on' : ''}" data-sub-tab="${k}">${l}</button>`).join('')}</div>
        <div class="pop-menu hidden" id="sub-pop">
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
        sRow({ icon: ri('sparkle', 'ri-gr'), label: '订阅豆包', val: '享更多特权', nav: 'sub', plain: true }) +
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
    const pick = g => `<button class="ap-pick ${state.settings.avatarPick === g ? 'on' : ''}" data-avatar-pick="${g}"${g === 'female' ? '' : ' style="background:linear-gradient(150deg,#4facfe,#2e4be0)"'}>${g === 'female' ? `<img src="${AVATAR_FEMALE}" alt="温柔妹子（升级版）">` : '<svg><use href="#i-face"/></svg>'}</button>`;
    return `<div class="set-col">
      ${setHead('设置形象')}
      <div class="avatar-pick">${pick('female')}${pick('male')}</div>
      ${card(sRow({ icon: ri('user', 'ri-pu'), label: state.settings.avatarPick === 'female' ? '温柔妹子（升级版）' : '阳光少年（升级版）', val: '更换', act: 'avatar-change', plain: true }))}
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
    const n = state.chats.filter(c => c.id !== 'main').length;
    return `<div class="set-col">
      ${setHead('资料库存储')}
      ${card(
        sRow({ icon: ri('folder', 'ri-b1'), label: '资料库占用', val: () => fmtMB(storageSizeMB()), noChev: true, plain: true }) +
        sRow({ icon: ri('chat', 'ri-b1'), label: '已保存对话', val: String(n), noChev: true }) +
        sRow({ icon: ri('history', 'ri-gr'), label: '浏览器历史', val: state.history.length + ' 条', noChev: true })
      )}
      <button class="blue-cta" data-act="clean">清理缓存</button>
      <p class="fine-print">本地数据（对话 / 设置 / 同步账户）保存在本机存储中，不上传到服务器。</p>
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
        sRow({ icon: ri('plus', 'ri-gn'), label: '充值', act: 'wallet-toast', plain: true }) +
        sRow({ icon: ri('doc', 'ri-gr'), label: '账单明细', act: 'wallet-toast' }) +
        sRow({ icon: ri('lock', 'ri-b1'), label: '支付设置', act: 'wallet-toast' })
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
    return `<div class="set-col">
      ${setHead('已归档内容')}
      <div class="empty-state" style="padding-top:22vh"><p>暂无归档内容</p></div>
    </div>`;
  },

  privacy() {
    const permRow = (icon, cls, name, key) => sRow({ icon: ri(icon, cls), label: name, val: '去设置', act: 'perm', sub: undefined, plain: false }) ;
    return `<div class="set-col">
      ${setHead('隐私与权限')}
      <div class="set-sec-label">个性化</div>
      ${card(
        sRow({ icon: ri('chat', 'ri-b1'), label: '已分享的对话', nav: 'archived', plain: true }) +
        sRow({ icon: ri('sparkle', 'ri-pu'), label: '帮助模型改进效果', act: 'privacy-soon' }) +
        sRow({ icon: ri('doc', 'ri-or'), label: '个性化内容推荐', val: '未开启', act: 'privacy-soon' }) +
        sRow({ icon: ri('globe', 'ri-gn'), label: '远程网页界面的 Cookie', sw: 'cookieRemote' })
      )}
      <div class="set-sec-label" style="margin-top:22px">系统权限</div>
      ${card(
        sRow({ icon: ri('shield', 'ri-or'), label: '未授予权限', val: '去设置', act: 'perm', plain: true }) +
        sRow({ icon: ri('camera', 'ri-gr'), label: '相机权限', val: '去设置', act: 'perm' }) +
        sRow({ icon: ri('image', 'ri-gn'), label: '存储权限', val: '去设置', act: 'perm' }) +
        sRow({ icon: ri('globe', 'ri-b1'), label: '位置权限', val: '去设置', act: 'perm' }) +
        sRow({ icon: ri('bell', 'ri-rd'), label: '推送通知', val: '去设置', act: 'perm' }) +
        sRow({ icon: ri('dots', 'ri-gr'), label: '更多权限', val: '去设置', act: 'perm' })
      )}
      ${card(sRow({ icon: ri('copy', 'ri-b1'), label: '自动读取剪贴板', sw: 'clipRead', plain: true }))}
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
    const extras = (p.devices && p.devices.length) ? p.devices : (p.demo ? [
      { name: 'Android 手机', time: '2 小时前活跃（演示）' },
      { name: '网页版浏览器', time: '昨天活跃（演示）' },
      { name: '平板电脑', time: '3 天前活跃（演示）' },
    ] : []);
    return `<div class="set-col">
      ${setHead('登录设备管理')}
      <p class="page-title-note">当前登录 ${1 + extras.length} 台设备</p>
      ${card(
        `<div class="s-row plain"><span class="s-label">${escHtml(thisDevice)}<small>刚刚活跃 · 当前设备</small></span><span class="s-val" style="color:var(--green)">当前设备</span></div>` +
        extras.map(dv => `<div class="s-row"><span class="s-label">${escHtml(dv.name)}<small>${escHtml(dv.time || dv.lastActive || '已登录')}</small></span><button class="s-val" data-act="device-kick" style="background:none;border:none;font-size:14px">退出</button></div>`).join('')
      )}
    </div>`;
  },

  help() {
    return `<div class="set-col">
      ${setHead('帮助与反馈')}
      ${card(
        sRow({ icon: ri('chat', 'ri-pu'), label: '在线客服', val: '7×24 小时', act: 'help-service', plain: true }) +
        sRow({ icon: ri('edit', 'ri-gn'), label: '意见反馈', nav: 'feedback' }) +
        sRow({ icon: ri('info', 'ri-b1'), label: '版本信息', val: '1.0.0 (mini)', act: 'update' })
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
      <div class="set-foot">豆包 mini 1.0.0<br>客服热线：957126</div>
      <div class="about-blank-zone" data-about-blank title=""></div>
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
        sRow({ label: '简介', val: escHtml(p.bio || '这个人很懒，什么都没写'), noChev: true }) +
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
    '本机说明：对话记录、偏好设置与同步账户信息仅保存在本机；连接本地服务扫码登录后，Cookie 仅保存在本机服务配置中。',
    '完整规则请查阅《隐私政策》。',
  ]),
  'h5-privacy': () => h5Page('隐私政策', [
    '我们非常重视你的个人信息保护。本政策页面当前显示：更新日期 2026 年 12 月 21 日，生效日期 2026 年 12 月 28 日。官方全文：www.doubao.com/legal/privacy-policy',
    '政策目录：收集和使用个人信息、Cookie 等技术、合作方/转移/公开、信息的存储、保护措施、个人信息权利、未成年人条款、修订通知、联系方式。',
    '个人信息权利入口：可在 App「我的—设置—隐私与权限—系统权限」管理授权；隐私相关联系邮箱：Dataprivacy@bytedance.com；官方联系电话 957126。',
    '本机说明：对话、语音、图片等内容仅保存在本机浏览器存储中；开启本地服务后，请求由你本机直接发往 doubao.com。我们不会出售你的个人信息。',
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
  ]),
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
  ]),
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

function renderSetPage() {
  const host = $('#set-pages');
  if (!host) return;
  if (!setStack.length) setStack = ['home'];
  const id = setStack[setStack.length - 1] || 'home';
  host.innerHTML = SET_PAGES[id] ? SET_PAGES[id]() : SET_PAGES.home();
  host.scrollTop = 0;
  applyFontScale();
}
function openSetPage(id, reset) {
  if (!setStack.length || setStack[0] !== 'home') setStack = ['home'];
  if (reset || id === 'home') setStack = id === 'home' ? ['home'] : ['home', id];
  else if (setStack[setStack.length - 1] !== id) setStack.push(id);
  renderSetPage();
}
function setBack() {
  if (setStack.length > 1) setStack.pop();
  renderSetPage();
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
  if (vis('#ov-account')) { closeAccountSheet(); return true; }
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
  state.chats.filter(c => c.id !== 'main' && c.title.includes(kw)).forEach(c => rows.push(`<button class="s-row plain" data-open-chat="${escHtml(c.id)}"><span class="dr-conv-ic"><svg class="ico16"><use href="#i-chat"/></svg></span><span class="s-label">${escHtml(c.title)}</span><span class="s-val">本地</span></button>`));
  state.syncedChats.filter(c => c.title.includes(kw)).forEach(c => rows.push(`<button class="s-row" data-open-svc="${escHtml(c.id)}"><span class="dr-conv-ic"><svg class="ico16"><use href="#i-chat"/></svg></span><span class="s-label">${escHtml(c.title)}</span><span class="s-val">网页版</span></button>`));
  box.innerHTML = rows.length ? `<div class="set-card">${rows.join('')}</div>` : '<div class="empty-state" style="padding-top:16vh"><p>没有找到相关对话</p></div>';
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
    if (apick) { state.settings.avatarPick = apick.dataset.avatarPick; saveSettings(); renderSetPage(); return; }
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
    const nav = e.target.closest('[data-nav]');
    if (nav) { openSetPage(nav.dataset.nav); return; }
    const actEl = e.target.closest('[data-act]');
    if (!actEl) return;
    const a = actEl.dataset.act;
    if (a === 'sethome') exitSettings();
    else if (a === 'set-more') showPopMenu(actEl, [
      { icon: 'i-trash', label: '删除聊天记录', danger: true, fn: () => showConfirm('删除聊天记录', '确定删除全部聊天记录吗？此操作不可恢复。', '删除', true, () => { state.chats = state.chats.filter(c => c.id === 'main'); state.chats.forEach(c => { c.msgs = []; }); state.syncedChats = []; state.activeId = 'main'; saveChats(); renderChatList(''); renderMsgs(); toast('聊天记录已删除'); }) },
      { icon: 'i-warn', label: '举报', fn: () => toast('已提交举报（演示）') },
      { icon: 'i-share', label: '分享', fn: () => toast('分享链接已生成（演示）') },
    ]);
    else if (a === 'acct-sheet') openAccountSheet();
    else if (a === 'switch-acct') openAccountSheet();
    else if (a === 'logout') showConfirm('退出登录', '退出后可随时重新登录。', '退出登录', true, doLogout);
    else if (a === 'official') openExternal('https://www.doubao.com/');
    else if (a === 'default-mode') { state.settings.defaultMode = state.settings.defaultMode === '工作' ? '对话' : '工作'; saveSettings(); renderSetPage(); }
    else if (a === 'clean') { const freed = cleanCacheData(); toast(freed > 0.005 ? '已清理 ' + fmtMB(freed) + ' 缓存' : '没有可清理的缓存'); renderSetPage(); }
    else if (a === 'update') toast('已是最新版本 1.0.0 (mini)');
    else if (a === 'sync-open') { if (window.MiniBridge && window.MiniBridge.postMessage) nativeOpenLogin(); else openSync(); }
    else if (a === 'newtopic-go') newChat();
    else if (a === 'sub-menu') { const m = $('#sub-pop'); if (m) m.classList.toggle('hidden'); }
    else if (a === 'sub-about') { const m = $('#sub-pop'); if (m) m.classList.add('hidden'); openSetPage('h5-model'); }
    else if (a === 'sub-buy') toast('演示环境暂不支持真实支付');
    else if (a === 'gift-buy') toast('演示环境暂不支持真实支付');
    else if (a === 'gift-redeem') { const v = ($('#gift-code')?.value || '').trim(); toast(v ? '兑换码无效（演示）' : '请输入礼品卡兑换码'); }
    else if (a === 'avatar-save') toast('形象已保存');
    else if (a === 'avatar-change') toast('更换形象（演示）');
    else if (a === 'voice-use') toast('已使用音色：' + state.settings.voiceName);
    else if (a === 'voice-clone') toast('克隆我的声音（演示）：录制 10 秒音频后生成专属音色');
    else if (a === 'font-preview') { switchView('chat'); toast('当前字号：' + ['小', '标准', '大'][state.settings.fontScale]); }
    else if (a === 'instr-save') { state.settings.customInstr = $('#custom-instr')?.value || ''; saveSettings(); toast('自定义指令已保存'); }
    else if (a === 'memory-manage') toast('记忆内容由对话自动积累（演示）');
    else if (a === 'memory-clear') showConfirm('清除全部记忆', '清除后豆包将不再记住你的偏好。', '清除', true, () => { setSw('memory', false); toast('记忆已清除'); renderSetPage(); });
    else if (a === 'notify-sys') showConfirm('系统推送通知', '去开启后，可在系统设置中允许豆包发送通知。', '去设置', false, () => toast('演示环境无法跳转系统设置'));
    else if (a === 'privacy-soon') toast('该设置为演示项，暂无实际效果');
    else if (a === 'perm') {
      const label = actEl.querySelector('.s-label')?.textContent || '权限';
      const descMap = { '相机权限': '相机权限用于拍摄照片、扫码与视频通话。关闭后，将无法使用相应拍照功能。', '存储权限': '存储权限用于保存图片、文件与缓存。', '位置权限': '位置权限用于本地化服务推荐。', '推送通知': '推送通知用于接收对话消息与定时任务提醒。' };
      showConfirm('授权权限', descMap[label] || '关闭后，将无法使用相应功能。', '去设置', false, () => toast('演示环境无法跳转系统设置'));
    }
    else if (a === 'wm-doc') { state.settings.wmDoc = state.settings.wmDoc === '有水印' ? '无水印（公众账号）' : '有水印'; saveSettings(); renderSetPage(); }
    else if (a === 'wm-img') { state.settings.wmImg = state.settings.wmImg === '有水印' ? '无水印（公众账号）' : '有水印'; saveSettings(); renderSetPage(); }
    else if (a === 'minor-contact') toast('紧急联系人（演示）：未成年人模式下用于联系监护人');
    else if (a === 'wallet-toast') toast('钱包功能（演示）');
    else if (a === 'device-connect') toast('正在搜索电脑设备（演示）');
    else if (a === 'device-soon') toast('专属云电脑即将推出');
    else if (a === 'device-kick') showConfirm('退出该设备', '退出后该设备将无法登录当前账号。', '退出', true, () => { toast('已退出该设备（演示）'); renderSetPage(); });
    else if (a === 'cloud-use') { newChat(); $('#input').value = '使用云电脑帮我：'; autoGrow(); }
    else if (a === 'cloud-prompt') { newChat(); $('#input').value = actEl.dataset.prompt || ''; autoGrow(); }
    else if (a === 'help-service') toast('在线客服 7×24 小时（演示）');
    else if (a === 'feedback-send') { const v = ($('#feedback-text')?.value || '').trim(); toast(v ? '反馈已提交（演示）' : '请填写反馈内容'); if (v) setBack(); }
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
/* ---------------- 应用内直连（原生桥 + 浏览器登录 Cookie） ----------------
   登录在内嵌浏览器完成，Cookie 经原生层导入到 state.settings.cookie；
   接口请求由原生代理携带 Cookie 直发 doubao.com（协议与本地服务同一套）。 */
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
function nativeApi(url, { method = 'GET', headers = {}, body = null, stream = false, onChunk = null } = {}) {
  return new Promise(resolve => {
    if (!(window.MiniBridge && window.MiniBridge.postMessage)) { resolve({ status: 0, body: '' }); return; }
    const id = 'a' + (++__apiSeq) + '_' + Date.now().toString(36);
    if (stream) {
      __apiStreams.set(id, { onChunk: onChunk || (() => {}), onDone: st => resolve({ status: st, body: '' }) });
    } else {
      __apiPending.set(id, resolve);
      setTimeout(() => { if (__apiPending.delete(id)) resolve({ status: 0, body: '' }); }, 45000);
    }
    try { window.MiniBridge.postMessage(JSON.stringify({ action: 'api', id, url, method, headers, body, stream })); }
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
async function dbxRecentConversations(limit = 40) {
  const body = await dbxPostIm('/im/chain/recent_conv', {
    cmd: 3200,
    uplink_body: {
      pull_recent_conv_chain_uplink_body: {
        conv_version: 0, limit: Math.min(Math.max(limit | 0, 1), 100),
        message_count_per_conv: 1, ext: {}, api_version: 1, direction: 3,
        option: { not_need_message: false, need_complete_conversation: true, need_coco_conversation: true, need_coco_bot: true, pc_pin_query_type: 0 },
      },
    },
    sequence_id: dbxUuid(), channel: 2, version: '1',
  });
  return dbxParseRecent(body);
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
function dbxExtractProfile(j) {
  const name = dbxDeepPick(j, ['nickname', 'nick_name', 'user_name', 'display_name', 'name']);
  if (!name) return null;
  const avatarUrl = dbxDeepPick(j, ['avatar_url', 'avatarUrl', 'avatar', 'head_img', 'headImg', 'profile_image_url']);
  const phone = dbxDeepPick(j, ['phone', 'mobile', 'phone_number', 'mobile_phone']);
  const userId = dbxDeepPick(j, ['user_id', 'uid', 'doubao_id', 'doubaoId']);
  const bio = dbxDeepPick(j, ['bio', 'description', 'signature', 'intro']);
  let plan = dbxDeepPick(j, ['plan_name', 'plan', 'subscription_type', 'sub_name', 'vip_type', 'member_type']);
  if (!plan) { const blob = JSON.stringify(j).slice(0, 8000); if (/专业版|pro版/i.test(blob)) plan = '专业版'; else if (/免费版/.test(blob)) plan = '免费版'; }
  if (/专业|pro/i.test(plan) && !/免费/.test(plan)) plan = '专业版'; else if (/免费/.test(plan)) plan = '免费版';
  const out = { name };
  if (/^https?:\/\//.test(avatarUrl || '') || /^data:image\//.test(avatarUrl || '')) out.avatarUrl = avatarUrl;
  if (phone) out.phone = phone;
  if (userId) out.doubaoId = String(userId);
  if (bio) out.bio = bio;
  if (plan) out.plan = plan;
  return out;
}
async function dbxGetProfile() {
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
  if (byName) return byName;
  return dbxResolveMode(state.mode === 'work' ? 'doubao-auto' : 'doubao-fast');
}
function dbxBuildEnvelope(text, mode, conversationID) {
  const localConvID = 'local_' + Date.now() * 1000;
  const nowMs = Date.now();
  const mk = mode.modelItemKey;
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
      content_block: [{
        block_type: 10000,
        content: { text_block: { text: String(text || ''), icon_url: '', icon_url_dark: '', summary: '' }, pc_event_block: '' },
        block_id: dbxUuid(), parent_id: '', meta_info: [], extra_info: {}, append_fields: [],
      }],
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
  return { conversationId: '', sectionId: '', questionId: '', answerMessageId: '', parts: [], suggestions: [] };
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
      break;
    }
    case 'CHUNK_DELTA': push(data.text ? String(data.text) : ''); break;
    case 'STREAM_CHUNK': {
      for (const op of (data.patch_op || [])) {
        const objType = Number(op.patch_object);
        const val = op.patch_value || {};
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
      });
      break;
    }
    default: break;
  }
  return out;
}
async function dbxStreamDesktop({ text, conversationId = '', mode = 'doubao-fast', model = null, onEvent }) {
  const missing = dbxMissingCookies();
  if (missing.length) throw new Error('Cookie 缺少必需项: ' + missing.join(', '));
  const m = model || dbxResolveMode(mode);
  const envelope = dbxBuildEnvelope(text, m, conversationId ? String(conversationId) : '');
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
  if (!sawDone) onEvent({ type: 'done', text: st.parts.join(''), conversationId: st.conversationId, questionId: st.questionId, answerMessageId: st.answerMessageId, suggestions: st.suggestions });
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
  const wrap = ev => { if (ev.type === 'delta' || ev.type === 'meta') progressed = true; args.onEvent(ev); };
  try {
    await dbxStreamDesktop({ ...args, onEvent: wrap });
  } catch (e) {
    if (progressed) throw e;
    await dbxStreamSamantha(args);
  }
}
async function sendDirect(c, text, typingEl) {
  typingEl.remove();
  const rm = { role: 'bot', text: '' };
  c.msgs.push(rm);
  const box = $('#msgs');
  const el = msgEl(rm);
  const target = el.querySelector('.m-text');
  box.appendChild(el); scrollMsgs();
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
      text, conversationId: convId,
      mode: state.mode === 'work' ? 'doubao-auto' : 'doubao-fast',
      model: dbxResolveSendModel(),
      onEvent: ev => {
        if (ev.type === 'delta') { full += ev.text || ''; target.textContent = full; scrollMsgs(); }
        else if (ev.type === 'meta' && ev.conversationId) { convId = String(ev.conversationId); }
        else if (ev.type === 'done') { if (ev.conversationId) convId = String(ev.conversationId); if (ev.text) full = ev.text; }
      },
    });
    if (!convId && st && st.conversationId) convId = String(st.conversationId);
    if (!full && st && st.parts) full = st.parts.join('');
    if (!full) full = '（网页版未返回内容，可打开网页版对话查看。）';
    rm.text = full;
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
    if (prof && prof.name) applySyncData({ profile: prof }, '浏览器登录');
    const convs = await dbxRecentConversations(40).catch(() => null);
    if (convs && convs.length) {
      applySyncData({ conversations: convs }, '浏览器登录');
      toast('已同步网页版对话 ' + convs.length + ' 条');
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
  const c = String(payload.cookie);
  const changed = (state.settings.cookie || '') !== c;
  state.settings.cookie = c;
  saveSettings();
  updateNativeLoginUI();
  toast('浏览器登录成功，Cookie 已导入，正在同步账户数据…');
  if (changed) syncDirect();
};
function nativeOpenLogin() {
  if (window.MiniBridge && window.MiniBridge.postMessage) {
    window.MiniBridge.postMessage(JSON.stringify({ action: 'openLogin', url: 'https://www.doubao.com/chat/' }));
    toast('已在应用内浏览器打开豆包，登录后返回将自动导入');
  } else {
    toast('应用内登录仅在 App 内可用，桌面版请使用下方本地服务');
  }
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
  if (state.view === 'settings') renderSetPage();
  const msg = '已同步「' + (prof.name || '登录账户') + '」' + (convs.length ? ('，对话 ' + convs.length + ' 条') : '');
  toast(msg); setSyncStatus(msg);
  return prof;
}
function clearSyncData() {
  state.profile = null; store.set('profile', null);
  state.syncedChats = []; store.set('syncedChats', []);
  state.activeSyncedId = null;
  renderAccount(); renderChatList($('#sb-search-input')?.value || '');
  if (state.view === 'settings') renderSetPage();
  setSyncStatus('已清除同步账户，恢复显示演示账户。');
  toast('已清除同步账户');
}
function openSync() {
  $('#ov-sync').classList.remove('hidden');
  probeService();
  updateNativeLoginUI();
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
      if (state.view === 'settings') renderSetPage();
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
    const data = hasDirectCookie() && !svc.ready ? await dbxOpenConversation(c.id) : await svcFetch('/v1/conversations/' + encodeURIComponent(c.id));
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
  } else if (hasDirectCookie()) {
    dbxDeleteConversation(c.id)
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
function drawerNav(nav) {
  const closeMobile = () => {
    if (window.innerWidth < 980) { $('#app').classList.remove('sb-open'); $('#dr-scrim').classList.add('hidden'); }
  };
  if (nav === 'main') openMainChat();
  else if (nav === 'new') newChat();
  else if (nav === 'work') { switchView('home'); setHomeMode('work'); setTimeout(() => $('#input').focus(), 60); }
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
  $('#topbar-titlebtn').onclick = () => { if (state.view === 'chat') toast('选择模型（演示）'); };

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

  // 模式 chips
  $$('#mode-chips .mchip').forEach(c => c.onclick = () => {
    const k = c.dataset.chip;
    if (k === 'chat') { switchView('home'); return; }
    if (k === 'gift') { toast('🎁 领圣诞礼盒（演示）'); return; }
    if (k === 'rec') { openCall(); return; }
    if (k === 'ai') { switchView('aicreate'); return; }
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
  $('#btn-plus').onclick = e => {
    e.stopPropagation();
    const p = $('#attach-panel');
    if (p.classList.contains('hidden')) openAttach();
    else p.classList.add('hidden');
  };
  $('#btn-voice').onclick = () => {
    const t = $('#input');
    const on = t.dataset.voiceMode === '1';
    t.dataset.voiceMode = on ? '' : '1';
    t.placeholder = on ? '发消息或按住说话...' : '按住说话';
    toast(on ? '已切换为文字输入' : '按住说话（演示）');
  };
  $('#btn-mic').onclick = () => $('#btn-voice').click();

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
  $('#ca-end').onclick = () => $('#ov-callend').classList.remove('hidden');
  $('#callend-cancel').onclick = () => $('#ov-callend').classList.add('hidden');
  $('#callend-ok').onclick = () => { $('#ov-callend').classList.add('hidden'); closeCall(); };
  $('#call-more').onclick = () => toast('通话更多（演示）');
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
  $('#ca-share').onclick = () => toast('共享屏幕在独立应用中可用');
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
  $('#sync-open').onclick = () => {
    setSyncStatus('已打开网页版（新标签页）。登录后在该页面运行脚本，数据会自动回传到本页。');
    if (isNative()) openExternal('https://www.doubao.com/chat');
    else window.open('https://www.doubao.com/chat', '_blank');
  };
  $('#sync-open-inapp').onclick = () => { closeSync(); openVia('https://www.doubao.com/chat'); };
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
  $('#svc-autostart').onclick = () => tryStartService(true);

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

/* ---------------- 本地服务自动拉起（打包版） ---------------- */
let svcStartBusy = false;
async function tryStartService(manual) {
  if (svcStartBusy) return false;
  if (!isNative()) { if (manual) toast('浏览器预览：请手动运行 node service/server.js'); return false; }
  if (!window.Neutralino || !Neutralino.os || !Neutralino.os.execCommand) {
    if (manual) toast('当前环境无法自动启动服务');
    return false;
  }
  svcStartBusy = true;
  try {
    if (manual) toast('正在尝试启动本地服务…');
    try {
      const pr = Neutralino.os.execCommand('node service/server.js');
      if (pr && pr.catch) pr.catch(() => {});
    } catch {}
    for (let i = 0; i < 6; i++) {
      await new Promise(r => setTimeout(r, 1500));
      if (await probeService()) { toast('本地服务已启动并连接'); return true; }
    }
    if (manual) toast('自动启动失败：请确认已安装 Node.js ≥ 18，或在应用目录运行 node service/server.js');
    else toast('本地服务未连接：点头像或齿轮同步登录');
    return false;
  } finally { svcStartBusy = false; }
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
  probeService().then(ok => { if (!ok && isNative()) setTimeout(() => tryStartService(false), 1500); });
  autoGrow();
  initNative();
  ensureMainChat();
  switchView('home');
}
document.addEventListener('DOMContentLoaded', boot);
