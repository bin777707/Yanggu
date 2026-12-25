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
    el.innerHTML = `<div class="m-av"><svg><use href="#i-face"/></svg></div>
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
    <svg class="main-face"><use href="#i-face"/></svg>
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
  typing.innerHTML = `<div class="m-av"><svg><use href="#i-face"/></svg></div>
    <div class="m-body"><div class="m-bubble"><span class="typing"><i></i><i></i><i></i></span></div></div>`;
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
  $('#call-video').classList.toggle('hidden', !videoMode);
  $('#orb').style.visibility = videoMode ? 'hidden' : '';
  $('#ca-video').classList.toggle('on-white', !!videoMode);
  try {
    callStream = await navigator.mediaDevices.getUserMedia(videoMode ? { audio: true, video: { facingMode: 'user' } } : { audio: true });
    if (videoMode && callStream) {
      const v = $('#call-video');
      v.srcObject = callStream.getVideoTracks().length ? new MediaStream(callStream.getVideoTracks()) : null;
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
function radioRow(group, val, label, sub, tag) {
  let cur = '';
  if (group === 'defchat') cur = state.settings.defModelChat;
  else if (group === 'defwork') cur = state.settings.defModelWork;
  else if (group === 'msgbeh') cur = state.settings.msgBehavior;
  else if (group === 'enterbeh') cur = state.settings.sw.enterSend !== false ? '发送' : '换行';
  const on = cur === val;
  return `<button class="radio-row" data-radio-group="${group}" data-radio-val="${escHtml(val)}"><span>${escHtml(label)}${sub ? `<small>${escHtml(sub)}</small>` : ''}</span>${tag ? `<span class="tag-free">${escHtml(tag)}</span>` : `<span class="radio-dot ${on ? 'on' : ''}"></span>`}</button>`;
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
    const pick = g => `<button class="ap-pick ${state.settings.avatarPick === g ? 'on' : ''}" data-avatar-pick="${g}" style="background:${g === 'female' ? 'linear-gradient(150deg,#f6a5c0,#8e5cf6)' : 'linear-gradient(150deg,#4facfe,#2e4be0)'}"><svg><use href="#i-face"/></svg></button>`;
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
    return `<div class="set-col">
      ${setHead('新对话默认模型')}
      <div class="set-sec-label">快速</div>
      ${card(radioRow('defchat', '记忆上次', '记忆上次', '快速') + radioRow('defchat', '专家', '专家', '深度思考'))}
      <div class="set-sec-label">工作</div>
      ${card(
        radioRow('defwork', '记忆上次', '记忆上次', '智能推荐') +
        radioRow('defwork', '自动', '自动', '智能推荐') +
        radioRow('defwork', '豆包 2.2 Turbo', '豆包 2.2 Turbo') +
        radioRow('defwork', 'DeepSeek V4 Flash', 'DeepSeek V4 Flash') +
        radioRow('defwork', '豆包 2.1 Lite', '豆包 2.1 Lite') +
        radioRow('defwork', '豆包 2.1 Pro', '豆包 2.1 Pro') +
        radioRow('defwork', 'Kimi K2.5 Flash', 'Kimi K2.5 Flash') +
        radioRow('defwork', 'Kimi K2.5 Pro 高速', 'Kimi K2.5 Pro 高速') +
        radioRow('defwork', 'Kimi K2.7 Pro', 'Kimi K2.7 Pro') +
        radioRow('defwork', 'Qwen 4 Max', 'Qwen 4 Max') +
        radioRow('defwork', 'GLM 5.4', 'GLM 5.4')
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
    else if (a === 'sync-open') openSync();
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
