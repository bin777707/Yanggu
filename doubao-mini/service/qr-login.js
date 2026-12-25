'use strict';
/**
 * 豆包扫码登录 (passport 三端点, 移植公开实测实现 hj01857655/Doubao2api 的 qrlogin)
 *
 *   GET /chat/                                              暖会话落地设备 Cookie (ttwid 等)
 *   GET /passport/safe/csrf_token/?aid=497858               取 CSRF (Set-Cookie + body)
 *   GET /passport/web/get_qrcode/?next=...&aid=497858       出码 (头带 x-tt-passport-csrf-token)
 *   GET /passport/web/check_qrconnect/?next=&token=&aid=    轮询状态 new/scanned/confirmed/expired
 *   GET <redirect_url> 逐跳跟随                            收齐登录 Cookie (每跳手动跟随合并 Set-Cookie)
 *
 * 要点 (实测坑):
 *   - 登录面 aid=497858 (与桌面 chat 面 582478 不能混用)
 *   - CSRF 必须放请求头 x-tt-passport-csrf-token, 缺失时轮询恒返回 2035 非法请求
 *   - 二维码约 60 秒过期, 过期后同一会话重新出码即可 (服务端在 poll 层自动刷新)
 *   - 只认 www.doubao.com 的 passport 路径 (accounts.doubao.com 为同源别名时亦可经 BaseOverride)
 */
const client = require('./doubao-client');

function createSession(base) {
  return {
    base: String(base || client.UPSTREAM).replace(/\/$/, ''),
    aid: '497858',
    next: 'https://www.doubao.com',
    cookies: new Map(),
    token: '', qrcode: '', expireTime: 0,
    status: '', description: '', redirectUrl: '',
    createdAt: Date.now(), primed: false,
  };
}
function cookieHeader(s) {
  return [...s.cookies.entries()].map(([k, v]) => k + '=' + v).join('; ');
}
function mergeSetCookies(s, resp) {
  let lines = [];
  try { lines = resp.headers.getSetCookie ? resp.headers.getSetCookie() : []; } catch {}
  if (!lines.length) {
    const single = resp.headers.get ? resp.headers.get('set-cookie') : null;
    if (single) lines = [single];
  }
  for (const line of lines) {
    const first = String(line).split(';')[0];
    const i = first.indexOf('=');
    if (i > 0) s.cookies.set(first.slice(0, i).trim(), first.slice(i + 1).trim());
  }
}
async function httpGet(s, url, headers) {
  const h = { ...(headers || {}) };
  const ch = cookieHeader(s);
  if (ch) h.Cookie = ch;
  let resp;
  try {
    resp = await fetch(url, { method: 'GET', headers: h, redirect: 'manual' });
  } catch (e) {
    throw new client.UpstreamError('TRANSPORT', 'passport 请求失败: ' + (e && e.message ? e.message : String(e)));
  }
  mergeSetCookies(s, resp);
  const text = await resp.text().catch(() => '');
  return { status: resp.status, text, location: resp.headers.get('location') || '' };
}
function qrHeaders(s, csrf) {
  const h = {
    'User-Agent': client.userAgent(),
    'Accept': 'application/json, text/plain, */*',
    'Referer': s.base + '/chat/login',
    'Origin': s.base,
  };
  if (csrf) h['x-tt-passport-csrf-token'] = csrf;
  return h;
}
function jsonBody(t) { try { return JSON.parse(t); } catch { return {}; } }
function errCode(data) {
  const d = (data && data.data) || {};
  if (d.error_code !== undefined && d.error_code !== null && d.error_code !== '') return Number(d.error_code);
  if (data && data.error_code !== undefined && data.error_code !== null && data.error_code !== '') return Number(data.error_code);
  return 0;
}
function pngDataUri(q) {
  if (!q) return '';
  return q.startsWith('data:') ? q : 'data:image/png;base64,' + q;
}
async function prime(s) {
  if (s.primed) return;
  s.primed = true;
  try { await httpGet(s, s.base + '/chat/', qrHeaders(s, '')); } catch {}
}
async function csrfToken(s) {
  const cached = s.cookies.get('passport_csrf_token');
  if (cached) return cached;
  await prime(s);
  const { text } = await httpGet(s, s.base + '/passport/safe/csrf_token/?aid=' + s.aid, qrHeaders(s, ''));
  const j = jsonBody(text);
  const tok = String((j.data && j.data.passport_csrf_token) || j.passport_csrf_token || '');
  if (!tok)
    throw new client.UpstreamError('QR_AUTH', '获取 CSRF 失败（可能被风控或登录面变更）: ' + text.slice(0, 150));
  s.cookies.set('passport_csrf_token', tok);
  return tok;
}
async function qrStart(s) {
  const csrf = await csrfToken(s);
  const url = s.base + '/passport/web/get_qrcode/?next=' + encodeURIComponent(s.next) + '&aid=' + s.aid;
  const { text } = await httpGet(s, url, qrHeaders(s, csrf));
  const j = jsonBody(text);
  const d = j.data || {};
  const code = errCode(j);
  const token = String(d.token || '');
  if (code !== 0 || !token)
    throw new client.UpstreamError('QR_AUTH', '获取二维码失败: error_code=' + code + ' ' + (d.description || j.message || '') + ' ' + text.slice(0, 150));
  s.token = token;
  s.qrcode = String(d.qrcode || '');
  s.expireTime = Number(d.expire_time || 0);
  s.status = 'new'; s.description = ''; s.redirectUrl = '';
  return {
    token: s.token,
    qrcodeDataUri: pngDataUri(s.qrcode),
    qrcodeIndexUrl: String(d.qrcode_index_url || ''),
    expireTime: s.expireTime,
    status: s.status,
    appName: String(d.app_name || ''), webName: String(d.web_name || ''),
  };
}
function state(s, code) {
  return {
    token: s.token, status: s.status, description: s.description,
    errorCode: code, expireTime: s.expireTime, confirmed: s.status === 'confirmed',
  };
}
async function qrPoll(s) {
  if (!s.token) throw new client.UpstreamError('QR_AUTH', '尚未获取二维码');
  const csrf = s.cookies.get('passport_csrf_token') || '';
  const url = s.base + '/passport/web/check_qrconnect/?next=' + encodeURIComponent(s.next)
    + '&token=' + encodeURIComponent(s.token) + '&aid=' + s.aid;
  const { text } = await httpGet(s, url, qrHeaders(s, csrf));
  const j = jsonBody(text);
  const d = j.data || {};
  const code = errCode(j);
  const desc = String(d.description || j.message || '');
  s.description = desc;
  if (code !== 0) {
    if (/expired/i.test(desc) || desc.includes('过期')) s.status = 'expired';
    return state(s, code);
  }
  if (d.status) s.status = String(d.status);
  if (d.redirect_url) s.redirectUrl = String(d.redirect_url);
  return state(s, 0);
}
async function qrCollect(s) {
  if (!s.redirectUrl) throw new client.UpstreamError('QR_AUTH', '未收到 redirect_url，登录尚未确认');
  let url = s.redirectUrl.startsWith('http') ? s.redirectUrl : new URL(s.redirectUrl, s.base + '/').href;
  for (let i = 0; i < 6; i++) {
    const r = await httpGet(s, url, qrHeaders(s, ''));
    if (r.status >= 300 && r.status < 400 && r.location) { url = new URL(r.location, url).href; continue; }
    break;
  }
  const jarStr = [...s.cookies.entries()].map(([k, v]) => k + '=' + v).join('; ');
  const built = client.buildCookie(jarStr);
  if (built.missing.length)
    throw new client.UpstreamError('COOKIE_INCOMPLETE', '登录回跳后 Cookie 仍缺: ' + built.missing.join(', '));
  return built.cookie;
}

module.exports = { createSession, qrStart, qrPoll, qrCollect, state, pngDataUri };
