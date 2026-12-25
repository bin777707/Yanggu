'use strict';
/**
 * 豆包mini · 本地爬虫客户端 (零依赖, Node >= 18)
 *
 * 从网页版豆包抓取数据并对接 UI:
 *   - 对话列表 / 对话历史 / 删除对话   POST /im/*            (Cookie + 设备参数)
 *   - 发送消息 (SSE 流式)              POST /chat/completion  (桌面端五段信封, 实测免签名)
 *   - 账户资料                         候选资料接口 (拿不到时由页面桥接脚本兜底)
 *
 * 协议依据公开逆向研究 (仅供个人学习, 商用请用官方开放平台):
 *   - hj01857655/Doubao2api   桌面端 /chat/completion 信封与 SSE 事件、设备参数成套要求
 *   - 5201213/doubao-free-api /im/* 对话链接口与消息结构解析
 *
 * Cookie 只保存在本机 service/config.json (权限 0600), 仅用于请求 www.doubao.com 本身。
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const UPSTREAM = (process.env.DOUBAO_UPSTREAM_BASE || 'https://www.doubao.com').replace(/\/$/, '');
const CONFIG_PATH = path.join(__dirname, 'config.json');
const envOr = (k, d) => (process.env[k] ? process.env[k] : d);

const DEFAULTS = {
  cookie: '',
  deviceId: envOr('DOUBAO_DEVICE_ID', '854749611058841'),
  webId: envOr('DOUBAO_WEB_ID', '7696568307852379690'),
  teaUuid: '',
  pcVersion: envOr('DOUBAO_PC_VERSION', '2.32.5'),
  chromiumVersion: envOr('DOUBAO_CHROMIUM_VERSION', '147.0.7727.149'),
  imPcVersion: '3.22.1',
  botId: envOr('DOUBAO_BOT_ID', '7338286299411103781'),
};

let config = loadConfig();
function loadConfig() {
  try { return { ...DEFAULTS, ...JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')) }; }
  catch { return { ...DEFAULTS }; }
}
function saveConfig(patch) {
  config = { ...config, ...patch };
  try { fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2), { mode: 0o600 }); } catch {}
  return publicConfig();
}
function clearConfig() {
  config = { ...DEFAULTS };
  try { fs.unlinkSync(CONFIG_PATH); } catch {}
  return publicConfig();
}
function publicConfig() {
  const b = buildCookie(config.cookie || '');
  const m = parseCookieString(config.cookie || '');
  const sid = m.sessionid || '';
  return {
    configured: !!config.cookie,
    complete: !!config.cookie && b.missing.length === 0,
    missingCookies: b.missing,
    cookiePreview: sid ? ('sessionid=' + sid.slice(0, 3) + '***' + sid.slice(-3) + '（' + sid.length + ' 字符）') : '',
    device: {
      deviceId: config.deviceId || '',
      webId: config.webId || '',
      custom: (config.deviceId && config.deviceId !== DEFAULTS.deviceId) || (config.webId && config.webId !== DEFAULTS.webId),
    },
  };
}

/* ---------------- Cookie ---------------- */
const REQUIRED_COOKIES = ['sessionid', 'sessionid_ss', 'sid_tt', 'sid_guard', 'uid_tt', 'uid_tt_ss', 'ttwid', 'passport_csrf_token'];
const OPTIONAL_COOKIES = ['d_ticket', 's_v_web_id', 'passport_csrf_token_default'];

function parseCookieString(raw) {
  const out = {};
  String(raw || '').split(';').forEach(part => {
    const i = part.indexOf('=');
    if (i <= 0) return;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k && v) out[k] = v;
  });
  return out;
}
function buildCookie(raw) {
  const m = parseCookieString(raw);
  const missing = REQUIRED_COOKIES.filter(k => !m[k]);
  const parts = [...REQUIRED_COOKIES, ...OPTIONAL_COOKIES].filter(k => m[k]).map(k => k + '=' + m[k]);
  return { cookie: parts.length ? parts.join('; ') : String(raw || ''), missing, map: m };
}

/* ---------------- 设备参数 / 请求头 ---------------- */
const webTabId = crypto.randomUUID();
function chromiumMajor() { return String(config.chromiumVersion || '147').split('.')[0]; }
function userAgent() {
  return 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) '
    + 'Chrome/' + config.chromiumVersion + ' Safari/537.36 SamanthaDoubao/' + config.pcVersion;
}
function fp() { return 'verify_' + config.deviceId; }
function desktopQuery() {
  const pairs = [
    ['aid', '582478'], ['real_aid', '582478'], ['channel', 'win'],
    ['chromium_version', config.chromiumVersion], ['client_platform', 'pc_client'],
    ['device_id', config.deviceId], ['device_platform', 'web'],
    ['doubao_device_platform', 'desktop'], ['doubao_pc_version', config.pcVersion],
    ['fp', fp()], ['language', 'zh'], ['pc_version', config.pcVersion],
    ['pkg_type', 'release_version'], ['region', 'CN'], ['runtime', 'web'],
    ['runtime_version', '3.41.2'], ['samantha_web', '1'], ['sys_region', 'CN'],
    ['tea_uuid', config.teaUuid || config.deviceId], ['tz_name', 'Asia/Shanghai'],
    ['use-olympus-account', '1'], ['version_code', '20800'], ['web_id', config.webId],
    ['web_platform', 'desktop'], ['web_tab_id', webTabId],
  ];
  const sp = new URLSearchParams();
  pairs.forEach(([k, v]) => sp.append(k, v));
  return sp.toString();
}
function imQuery() {
  const sp = new URLSearchParams({
    version_code: '20800', language: 'zh', device_platform: 'web',
    aid: '497858', real_aid: '497858', pkg_type: 'release_version',
    device_id: config.deviceId, pc_version: config.imPcVersion,
    web_id: config.webId, tea_uuid: config.teaUuid || config.deviceId,
    region: 'CN', sys_region: 'CN', samantha_web: '1', web_platform: 'browser',
    'use-olympus-account': '1', web_tab_id: webTabId,
  });
  return sp.toString();
}

class UpstreamError extends Error {
  constructor(code, message) { super(message); this.code = code; this.name = 'UpstreamError'; }
}
function requireCookie() {
  if (!config.cookie) throw new UpstreamError('NO_COOKIE', '尚未配置登录 Cookie，请在同步弹窗粘贴 doubao.com 的 Cookie');
}
async function fetchUpstream(url, opts = {}, timeoutMs = 30000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try { return await fetch(url, { ...opts, signal: ctrl.signal }); }
  catch (e) {
    if (e && e.name === 'AbortError') throw new UpstreamError('TIMEOUT', '请求豆包上游超时');
    throw new UpstreamError('TRANSPORT', '连接豆包上游失败: ' + (e && e.message ? e.message : String(e)));
  } finally { clearTimeout(t); }
}
function imHeaders() {
  return {
    'User-Agent': userAgent(),
    'Accept': 'application/json, text/plain, */*',
    'Content-Type': 'application/json; encoding=utf-8',
    'Origin': UPSTREAM,
    'Referer': UPSTREAM + '/chat/',
    'agw-js-conv': 'str',
    'Cookie': buildCookie(config.cookie).cookie || config.cookie,
  };
}
async function postIm(pathname, body) {
  requireCookie();
  const url = UPSTREAM + pathname + '?' + imQuery();
  const resp = await fetchUpstream(url, { method: 'POST', headers: imHeaders(), body: JSON.stringify(body) });
  const text = await resp.text();
  if (!resp.ok) throw new UpstreamError('UPSTREAM', pathname + ' 返回 HTTP ' + resp.status + ': ' + text.slice(0, 200));
  let payload;
  try { payload = JSON.parse(text); }
  catch { throw new UpstreamError('UPSTREAM', pathname + ' 返回非 JSON: ' + text.slice(0, 200)); }
  if (payload.status_code !== undefined && payload.status_code !== 0)
    throw new UpstreamError('UPSTREAM', pathname + ' status_code=' + payload.status_code + ' ' + (payload.status_desc || ''));
  return payload;
}

/* ---------------- 对话列表 / 历史 / 删除 (IM 接口) ---------------- */
function parseRecentConversations(payload) {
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
      url: UPSTREAM + '/chat/' + id,
      updatedAt: Number(conv.update_time || 0) || 0,
      createdAt: Number(conv.create_time || 0) || 0,
      messageCount: Array.isArray(conv.messages) ? conv.messages.length : 0,
      botType: conv.bot_type || 0,
    });
  }
  return out;
}
async function recentConversations(limit = 30) {
  const body = await postIm('/im/chain/recent_conv', {
    cmd: 3200,
    uplink_body: {
      pull_recent_conv_chain_uplink_body: {
        limit: Math.min(Math.max(limit | 0, 1), 100),
        message_count_per_conv: 10, api_version: 1, conv_version: 0, direction: 3,
        option: { not_need_message: true, need_complete_conversation: true, need_coco_conversation: true, need_coco_bot: true },
      },
    },
    sequence_id: crypto.randomUUID(), channel: 2, version: '1',
  });
  return parseRecentConversations(body);
}
async function conversationInfo(conversationId) {
  const body = await postIm('/im/conversation/info', {
    cmd: 1110,
    uplink_body: { get_conv_info_uplink_body: { conversation_id: String(conversationId), ext: {}, bot_id: '', conversation_type: 3, option: { need_bot_info: true } } },
    sequence_id: crypto.randomUUID(), channel: 2, version: '1',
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
function parseImMessage(msg) {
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
async function conversationMessages(conversationId, limit = 50) {
  requireCookie();
  const collected = [];
  const seen = new Set();
  let anchor = 9007199254740991;
  for (let page = 0; page < 3; page++) {
    const body = await postIm('/im/chain/single', {
      cmd: 3100,
      uplink_body: {
        pull_singe_chain_uplink_body: {
          conversation_id: String(conversationId), anchor_index: anchor,
          conversation_type: 3, direction: 1, limit: Math.min(Math.max(limit | 0, 1), 100),
          ext: {}, filter: { index_list: [] },
        },
      },
      sequence_id: crypto.randomUUID(), channel: 2, version: '1',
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
      const parsed = parseImMessage(msg);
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
async function deleteConversation(conversationId) {
  return postIm('/im/conversation/batch_del_user_conv', {
    cmd: 4171,
    uplink_body: { batch_delete_user_conversation_uplink_body: { conversation_id: [String(conversationId)], delete_all: false, conversation_type: 3 } },
    sequence_id: crypto.randomUUID(), channel: 2, version: '1',
  });
}

/* ---------------- 账户资料 (候选接口, 失败返回 null 由页面桥接兜底) ---------------- */
function deepPick(obj, keys, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 6) return '';
  if (Array.isArray(obj)) { for (const v of obj) { const r = deepPick(v, keys, depth + 1); if (r) return r; } return ''; }
  for (const k of keys) { const v = obj[k]; if ((typeof v === 'string' && v) || (typeof v === 'number' && v)) return String(v); }
  for (const v of Object.values(obj)) { const r = deepPick(v, keys, depth + 1); if (r) return r; }
  return '';
}
function extractProfile(j) {
  const name = deepPick(j, ['nickname', 'nick_name', 'user_name', 'display_name', 'name']);
  if (!name) return null;
  const avatarUrl = deepPick(j, ['avatar_url', 'avatarUrl', 'avatar', 'head_img', 'headImg', 'profile_image_url']);
  const phone = deepPick(j, ['phone', 'mobile', 'phone_number', 'mobile_phone']);
  const userId = deepPick(j, ['user_id', 'uid', 'doubao_id', 'doubaoId']);
  const bio = deepPick(j, ['bio', 'description', 'signature', 'intro']);
  let plan = deepPick(j, ['plan_name', 'plan', 'subscription_type', 'sub_name', 'vip_type', 'member_type']);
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
async function getProfile() {
  requireCookie();
  try {
    const pref = await postIm('/samantha/user/preference/get', {});
    const p1 = extractProfile(pref);
    if (p1) return p1;
  } catch {}
  const candidates = [
    UPSTREAM + '/api/user/info?aid=497858',
    UPSTREAM + '/samantha/user/info?aid=497858',
    UPSTREAM + '/api/user/profile?aid=497858',
  ];
  for (const url of candidates) {
    try {
      const resp = await fetchUpstream(url, { method: 'GET', headers: imHeaders() });
      if (!resp.ok) continue;
      const j = await resp.json().catch(() => null);
      const p = j && extractProfile(j);
      if (p) return p;
    } catch {}
  }
  return null;
}

/* ---------------- 发送消息 (桌面端 /chat/completion, 免签名信封) ---------------- */
const MODES = {
  'doubao-fast': { modelItemKey: '0', modeId: '1', conversationMode: 1, agentMode: 2, reasoningEffort: 3 },
  'doubao-expert': { modelItemKey: '3', modeId: '1', conversationMode: 1, agentMode: 2, reasoningEffort: 3 },
  'doubao-auto': { modelItemKey: '9', modeId: '3', conversationMode: 3, agentMode: 2, reasoningEffort: 3 },
};
function resolveMode(name) {
  const key = String(name || 'doubao-fast').toLowerCase().trim();
  if (MODES[key]) return { name: key, ...MODES[key] };
  const byKey = Object.entries(MODES).find(([, m]) => m.modelItemKey === key);
  if (byKey) return { name: byKey[0], ...byKey[1] };
  return { name: 'doubao-fast', ...MODES['doubao-fast'] };
}
function buildEnvelope(text, mode, conversationID) {
  const localConvID = 'local_' + Date.now() * 1000;
  const nowMs = Date.now();
  const mk = mode.modelItemKey;
  return {
    client_meta: {
      local_conversation_id: localConvID,
      conversation_id: conversationID || '',
      bot_id: config.botId,
      last_section_id: '', last_message_index: null,
      local_permissions: [
        { permission_name: 'ACCESS_COARSE_LOCATION', status: 1 },
        { permission_name: 'ACCESS_FINE_LOCATION', status: 1 },
        { permission_name: 'ACCESS_BACKGROUND_LOCATION', status: 1 },
      ],
    },
    messages: [{
      local_message_id: crypto.randomUUID(),
      content_block: [{
        block_type: 10000,
        content: { text_block: { text: String(text || ''), icon_url: '', icon_url_dark: '', summary: '' }, pc_event_block: '' },
        block_id: crypto.randomUUID(), parent_id: '', meta_info: [], extra_info: {}, append_fields: [],
      }],
      message_status: 0,
    }],
    option: {
      send_message_scene: '', create_time_ms: nowMs, collect_id: '', is_audio: false,
      answer_with_suggest: false, agent_mode: mode.agentMode, tts_switch: false,
      need_deep_think: 0, click_clear_context: false, from_suggest: false,
      is_regen: false, is_replace: false, is_from_click_option: false, is_from_click_softlink: false,
      disable_sse_cache: false, select_text_action: '', is_select_text: false,
      resend_for_regen: false, scene_type: 0, unique_key: crypto.randomUUID(), start_seq: 0,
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

class FrameParser {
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
function newStreamState() {
  return { conversationId: '', sectionId: '', questionId: '', answerMessageId: '', parts: [], suggestions: [] };
}
function textBlocks(content) {
  const out = [];
  for (const blk of ((content && content.content_block) || [])) {
    const t = ((((blk || {}).content || {}).text_block || {}).text || '');
    if (typeof t === 'string' && t) out.push(t);
  }
  return out;
}
function processUpstreamEvent(ev, data, st) {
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
      textBlocks(data.content).forEach(push);
      break;
    }
    case 'CHUNK_DELTA': push(data.text ? String(data.text) : ''); break;
    case 'STREAM_CHUNK': {
      for (const op of (data.patch_op || [])) {
        const objType = Number(op.patch_object);
        const val = op.patch_value || {};
        if (objType === 1) textBlocks(val).forEach(push);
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
    default: break; // FULL_MSG_NOTIFY / SSE_HEARTBEAT 等忽略
  }
  return out;
}
async function* streamChatDesktop({ text, conversationId = '', mode = 'doubao-fast' } = {}) {
  requireCookie();
  const built = buildCookie(config.cookie);
  if (built.missing.length)
    throw new UpstreamError('COOKIE_INCOMPLETE', 'Cookie 缺少必需项: ' + built.missing.join(', ') + '（请粘贴完整 Cookie 头，至少含这 8 项）');
  const m = resolveMode(mode);
  const envelope = buildEnvelope(text, m, conversationId ? String(conversationId) : '');
  const url = UPSTREAM + '/chat/completion?' + desktopQuery();
  const headers = {
    'content-type': 'application/json',
    'agw-js-conv': 'str',
    'user-agent': userAgent(),
    'accept': '*/*',
    'accept-encoding': 'identity',
    'accept-language': 'zh-CN,zh;q=0.9',
    'origin': UPSTREAM,
    'referer': UPSTREAM + '/',
    'cookie': built.cookie,
    'priority': 'u=1, i',
  };
  const resp = await fetchUpstream(url, { method: 'POST', headers, body: JSON.stringify(envelope) }, 120000);
  if (!resp.ok || !resp.body) {
    const t = await resp.text().catch(() => '');
    throw new UpstreamError('UPSTREAM', '豆包上游 HTTP ' + resp.status + ': ' + t.slice(0, 200));
  }
  const st = newStreamState();
  const parser = new FrameParser();
  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx); buf = buf.slice(idx + 1);
      const frame = parser.push(line);
      if (!frame) continue;
      for (const ev of processUpstreamEvent(frame.event, frame.data, st)) {
        yield ev;
        if (ev.type === 'done') return;
      }
    }
  }
  yield { type: 'done', text: st.parts.join(''), conversationId: st.conversationId, questionId: st.questionId, answerMessageId: st.answerMessageId, suggestions: st.suggestions };
}

/* ---------------- 网页版 Samantha 发送 (桌面协议失败且未产出时自动兜底, 同样免签名) ---------------- */
function randomDigits(n) { let out = ''; for (let i = 0; i < n; i++) out += String(crypto.randomInt(0, 10)); return out; }
function browserUA() {
  return 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/' + config.chromiumVersion + ' Safari/537.36';
}
function buildSamanthaBody(text, conversationId) {
  const needCreate = !conversationId;
  return {
    bot_id: config.botId,
    completion_option: { is_regen: false, with_suggest: false, need_create_conversation: needCreate, launch_stage: 1, use_auto_cot: false, use_deep_think: false },
    conversation_id: conversationId ? String(conversationId) : '0',
    local_conversation_id: 'local_' + (Date.now() * 1000),
    local_message_id: crypto.randomUUID(),
    messages: [{ content: JSON.stringify({ text: String(text || '') }), content_type: 2001, attachments: [], references: [] }],
    ext: { fp: fp() },
  };
}
function samanthaQuery() {
  const deviceId = '7' + randomDigits(18);
  const webId = '7' + randomDigits(18);
  return new URLSearchParams({
    aid: '497858', device_id: deviceId, device_platform: 'web', language: 'zh',
    pc_version: config.imPcVersion, pkg_type: 'release_version', real_aid: '497858',
    region: 'CN', samantha_web: '1', sys_region: 'CN', tea_uuid: webId,
    'use-olympus-account': '1', version_code: '20800', web_id: webId, web_tab_id: crypto.randomUUID(),
  }).toString();
}
function findConvId(obj, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 5) return '';
  if (typeof obj.conversation_id === 'string' && obj.conversation_id && obj.conversation_id !== '0') return obj.conversation_id;
  if (typeof obj.conversation_id === 'number' && obj.conversation_id) return String(obj.conversation_id);
  for (const v of Object.values(obj)) { const r = findConvId(v, depth + 1); if (r) return r; }
  return '';
}
function processSamanthaEvent(parsed, st) {
  const out = [];
  if (!parsed) return out;
  const cid = findConvId(parsed.data || {}) || findConvId(parsed.raw || {});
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
async function* streamChatSamantha({ text, conversationId = '' } = {}) {
  requireCookie();
  const built = buildCookie(config.cookie);
  const body = buildSamanthaBody(text, conversationId || '');
  const cookieMap = parseCookieString(config.cookie);
  const headers = {
    'content-type': 'application/json',
    'accept': 'text/event-stream',
    'agw-js-conv': 'str',
    'user-agent': browserUA(),
    'origin': UPSTREAM,
    'referer': UPSTREAM + '/chat/',
    'cookie': built.cookie || config.cookie,
    'x-flow-trace': JSON.stringify({ trace_id: crypto.randomUUID().replace(/-/g, ''), span_id: crypto.randomUUID().replace(/-/g, '') }),
  };
  const csrf = cookieMap.passport_csrf_token || cookieMap.passport_csrf_token_default;
  if (csrf) headers['x-tt-passport-csrf-token'] = csrf;
  const resp = await fetchUpstream(UPSTREAM + '/samantha/chat/completion?' + samanthaQuery(), { method: 'POST', headers, body: JSON.stringify(body) }, 120000);
  if (!resp.ok || !resp.body) {
    const t = await resp.text().catch(() => '');
    throw new UpstreamError('UPSTREAM', 'Samantha 上游 HTTP ' + resp.status + ': ' + t.slice(0, 200));
  }
  const st = { conversationId: '', parts: [], thinkingSent: false };
  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx); buf = buf.slice(idx + 1);
      if (!line.startsWith('data:')) continue;
      const raw = line.slice(5).trim();
      if (!raw || raw === '[DONE]') continue;
      let outer; try { outer = JSON.parse(raw); } catch { continue; }
      let inner = outer.event_data;
      if (typeof inner === 'string' && inner) { try { inner = JSON.parse(inner); } catch { inner = {}; } }
      for (const ev of processSamanthaEvent({ event_type: outer.event_type, data: inner || {}, raw: outer }, st)) yield ev;
    }
  }
  yield { type: 'done', text: st.parts.join(''), conversationId: st.conversationId, via: 'samantha' };
}
async function* streamChat(args = {}) {
  let progressed = false;
  try {
    for await (const ev of streamChatDesktop(args)) {
      if (ev.type === 'delta' || ev.type === 'meta') progressed = true;
      yield ev;
      if (ev.type === 'done') return;
    }
  } catch (e) {
    if (progressed) throw e;
    yield* streamChatSamantha(args);
  }
}

/* ---------------- 订阅额度 (alice/commerce) ---------------- */
function collectPools(node, pools, seen, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 8) return;
  if (Array.isArray(node)) { node.forEach(n => collectPools(n, pools, seen, depth + 1)); return; }
  if (node.used_percent !== undefined && node.used_percent !== null) {
    const name = String(node.name || node.title || node.pool_name || node.quota_name || node.package_name || '额度池');
    const key = name + '|' + node.used_percent + '|' + (node.end_time || '');
    if (!seen.has(key)) {
      seen.add(key);
      pools.push({ name, usedPercent: Number(node.used_percent) || 0, endTime: node.end_time ? Number(node.end_time) : 0 });
    }
  }
  Object.values(node).forEach(v => collectPools(v, pools, seen, depth + 1));
}
function parseQuota(payload) {
  const pools = [];
  collectPools(payload, pools, new Set());
  return pools.slice(0, 20);
}
async function getQuota() {
  requireCookie();
  const headers = imHeaders();
  const cookieMap = parseCookieString(config.cookie);
  const csrf = cookieMap.passport_csrf_token || cookieMap.passport_csrf_token_default;
  if (csrf) headers['x-tt-passport-csrf-token'] = csrf;
  const out = { pools: [], summary: null, overview: null };
  for (const pth of ['/alice/commerce/sale/subscription/quota/summary/', '/alice/commerce/sale/subscription/overview/']) {
    try {
      const resp = await fetchUpstream(UPSTREAM + pth + '?' + imQuery(), { method: 'POST', headers, body: '{}' });
      const text = await resp.text();
      if (!resp.ok) continue;
      const j = JSON.parse(text);
      if (pth.includes('summary')) out.summary = j; else out.overview = j;
      for (const pl of parseQuota(j))
        if (!out.pools.some(x => x.name === pl.name && x.usedPercent === pl.usedPercent)) out.pools.push(pl);
    } catch {}
  }
  if (!out.summary && !out.overview && !out.pools.length) return null;
  return out;
}

module.exports = {
  UPSTREAM, REQUIRED_COOKIES, OPTIONAL_COOKIES,
  loadConfig, saveConfig, clearConfig, publicConfig, getConfig: () => config,
  parseCookieString, buildCookie,
  desktopQuery, imQuery, userAgent,
  recentConversations, conversationInfo, conversationMessages, deleteConversation,
  parseRecentConversations, parseImMessage,
  getProfile, extractProfile,
  MODES, resolveMode, buildEnvelope,
  FrameParser, newStreamState, processUpstreamEvent,
  streamChat, streamChatDesktop, streamChatSamantha, buildSamanthaBody, processSamanthaEvent, samanthaQuery,
  getQuota, parseQuota,
  UpstreamError,
};
