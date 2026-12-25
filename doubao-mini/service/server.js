'use strict';
/**
 * 豆包mini · 本地爬虫服务
 *
 * UI 层调用本服务 -> 本服务用登录 Cookie 抓取/对接 www.doubao.com:
 *   GET    /health                          探活 + 配置状态
 *   GET    /v1/config                       查看配置 (Cookie 只回脱敏预览)
 *   POST   /v1/config  {cookie,deviceId?,webId?}   保存登录 Cookie 与设备参数
 *   DELETE /v1/config                       清除 Cookie
 *   GET    /v1/profile                      账户资料 (可能为 null, 由页面桥接兜底)
 *   GET    /v1/conversations?limit=30       对话列表 (crawler)
 *   GET    /v1/conversations/:id            对话信息 + 历史消息 (crawler)
 *   DELETE /v1/conversations/:id            在网页版删除对话
 *   POST   /v1/chat {text,conversationId?,mode?}   发送并对接回原网页 (SSE)
 *
 * 同时托管 ../resources 静态 UI, 浏览器打开 http://127.0.0.1:8787 即完整应用
 * (同源调用本服务, 无 CORS/混合内容问题)。UI 在其它源 (如临时 HTML 预览)
 * 打开时, 本服务以 CORS + Private-Network 头放行本机调用。
 * 只绑定 127.0.0.1, 不对外暴露。
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const client = require('./doubao-client');
const qrLogin = require('./qr-login');
let qrSession = null;

const HOST = process.env.DOUBAO_SVC_HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || process.env.DOUBAO_SVC_PORT || 8787);
const RES_DIR = path.join(__dirname, '..', 'resources');
const VERSION = '1.0.0';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.json': 'application/json; charset=utf-8',
};

function corsHeaders(req) {
  const origin = req.headers.origin || '*';
  return {
    'Access-Control-Allow-Origin': origin,
    'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    'Access-Control-Allow-Private-Network': 'true',
    'Access-Control-Max-Age': '86400',
  };
}
function sendJson(req, res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders(req) });
  res.end(body);
}
function sendError(req, res, e) {
  const code = (e && e.code) || 'ERROR';
  const status = code === 'NO_COOKIE' || code === 'COOKIE_INCOMPLETE' ? 401
    : code === 'BAD_REQUEST' ? 400
    : code === 'NOT_FOUND' ? 404 : 502;
  if (e && e.code !== 'NOT_FOUND') console.error('[svc]', code, e.message);
  sendJson(req, res, status, { error: { code, message: String((e && e.message) || e) } });
}
function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', chunk => {
      data += chunk;
      if (data.length > 2 * 1024 * 1024) reject(Object.assign(new Error('请求体过大'), { code: 'BAD_REQUEST' }));
    });
    req.on('end', () => {
      if (!data.trim()) return resolve({});
      try { resolve(JSON.parse(data)); }
      catch { reject(Object.assign(new Error('JSON 解析失败'), { code: 'BAD_REQUEST' })); }
    });
    req.on('error', reject);
  });
}
function serveStatic(req, res, pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { rel = '/'; }
  if (rel === '/' || rel === '') rel = '/index.html';
  const file = path.normalize(path.join(RES_DIR, rel));
  if (!file.startsWith(RES_DIR) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return false;
  const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': type, ...corsHeaders(req) });
  fs.createReadStream(file).pipe(res);
  return true;
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin || '-';
  const url = new URL(req.url || '/', 'http://' + HOST + ':' + PORT);
  const p = url.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders(req));
    res.end();
    return;
  }

  try {
    /* ---------- 健康检查 ---------- */
    if (p === '/health' && req.method === 'GET') {
      return sendJson(req, res, 200, {
        ok: true, service: 'doubao-mini-crawler', version: VERSION,
        upstream: client.UPSTREAM, config: client.publicConfig(),
      });
    }

    /* ---------- 配置 (Cookie) ---------- */
    if (p === '/v1/config' && req.method === 'GET') {
      return sendJson(req, res, 200, { config: client.publicConfig() });
    }
    if (p === '/v1/config' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const patch = {};
      if (typeof body.cookie === 'string') patch.cookie = body.cookie.trim();
      if (body.deviceId) patch.deviceId = String(body.deviceId).trim();
      if (body.webId) patch.webId = String(body.webId).trim();
      if (body.teaUuid) patch.teaUuid = String(body.teaUuid).trim();
      if (body.pcVersion) patch.pcVersion = String(body.pcVersion).trim();
      if (body.chromiumVersion) patch.chromiumVersion = String(body.chromiumVersion).trim();
      if (body.botId) patch.botId = String(body.botId).trim();
      if (!patch.cookie && !client.getConfig().cookie)
        return sendJson(req, res, 400, { error: { code: 'BAD_REQUEST', message: 'cookie 不能为空' } });
      const cfg = client.saveConfig(patch);
      return sendJson(req, res, 200, { config: cfg });
    }
    if (p === '/v1/config' && req.method === 'DELETE') {
      return sendJson(req, res, 200, { config: client.clearConfig() });
    }

    /* ---------- 扫码登录 (passport) ---------- */
    if (p === '/v1/qr/start' && req.method === 'POST') {
      qrSession = qrLogin.createSession();
      const qr = await qrLogin.qrStart(qrSession);
      return sendJson(req, res, 200, { qr });
    }
    if (p === '/v1/qr/poll' && req.method === 'GET') {
      if (!qrSession) return sendJson(req, res, 404, { error: { code: 'NOT_FOUND', message: '尚未开始扫码，请先获取二维码' } });
      let qr = await qrLogin.qrPoll(qrSession);
      if (qr.status === 'expired') {
        const info = await qrLogin.qrStart(qrSession);
        qr = { ...qr, status: 'new', refreshed: true, errorCode: 0, qrcodeDataUri: info.qrcodeDataUri, expireTime: info.expireTime };
      }
      return sendJson(req, res, 200, { qr });
    }
    if (p === '/v1/qr/collect' && req.method === 'POST') {
      if (!qrSession) return sendJson(req, res, 404, { error: { code: 'NOT_FOUND', message: '尚未开始扫码，请先获取二维码' } });
      const cookie = await qrLogin.qrCollect(qrSession);
      const cfg = client.saveConfig({ cookie });
      const names = Object.keys(client.parseCookieString(cookie));
      qrSession = null;
      return sendJson(req, res, 200, { config: cfg, cookieNames: names });
    }
    if (p === '/v1/qr/session' && req.method === 'DELETE') {
      qrSession = null;
      return sendJson(req, res, 200, { ok: true });
    }

    /* ---------- 订阅额度 ---------- */
    if (p === '/v1/quota' && req.method === 'GET') {
      const quota = await client.getQuota();
      return sendJson(req, res, 200, { quota });
    }

    /* ---------- 账户资料 ---------- */
    if (p === '/v1/profile' && req.method === 'GET') {
      const profile = await client.getProfile();
      return sendJson(req, res, 200, { profile, config: client.publicConfig() });
    }

    /* ---------- 对话列表 / 历史 / 删除 ---------- */
    if (p === '/v1/conversations' && req.method === 'GET') {
      const limit = Number(url.searchParams.get('limit') || 30);
      const conversations = await client.recentConversations(limit);
      return sendJson(req, res, 200, { conversations });
    }
    const convMatch = p.match(/^\/v1\/conversations\/([^/]+)$/);
    if (convMatch && req.method === 'GET') {
      const id = decodeURIComponent(convMatch[1]);
      const [info, messages] = await Promise.all([
        client.conversationInfo(id).catch(() => null),
        client.conversationMessages(id),
      ]);
      return sendJson(req, res, 200, { conversation: info, messages });
    }
    if (convMatch && req.method === 'DELETE') {
      const id = decodeURIComponent(convMatch[1]);
      await client.deleteConversation(id);
      return sendJson(req, res, 200, { deleted: id });
    }

    /* ---------- 发送消息 (SSE 对接回原网页) ---------- */
    if (p === '/v1/chat' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const text = String(body.text || '').trim();
      if (!text) return sendJson(req, res, 400, { error: { code: 'BAD_REQUEST', message: 'text 不能为空' } });
      const args = {
        text,
        conversationId: body.conversationId ? String(body.conversationId) : '',
        mode: body.mode ? String(body.mode) : 'doubao-fast',
      };
      if (url.searchParams.get('stream') === 'false' || body.stream === false) {
        let done = null;
        for await (const ev of client.streamChat(args)) { if (ev.type === 'done') done = ev; }
        return sendJson(req, res, 200, {
          text: done ? done.text : '', conversationId: done ? done.conversationId : '',
          questionId: done ? done.questionId : '', answerMessageId: done ? done.answerMessageId : '',
        });
      }
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache', 'Connection': 'keep-alive',
        ...corsHeaders(req),
      });
      const write = obj => res.write('data: ' + JSON.stringify(obj) + '\n\n');
      try {
        for await (const ev of client.streamChat(args)) {
          write(ev);
          if (ev.type === 'done') break;
        }
      } catch (e) {
        console.error('[svc] chat error', e.code || '', e.message);
        try { write({ type: 'error', code: e.code || 'ERROR', message: String(e.message || e) }); } catch {}
      }
      res.end();
      return;
    }

    /* ---------- 静态 UI ---------- */
    if (req.method === 'GET' && serveStatic(req, res, p)) return;

    return sendJson(req, res, 404, { error: { code: 'NOT_FOUND', message: '接口不存在: ' + req.method + ' ' + p } });
  } catch (e) {
    if (res.headersSent) { try { res.end(); } catch {} return; }
    sendError(req, res, e);
  }
});

server.listen(PORT, HOST, () => {
  const cfg = client.publicConfig();
  console.log('豆包mini爬虫服务 http://' + HOST + ':' + PORT + '/  (UI 同样可从 / 打开)');
  console.log('上游:', client.UPSTREAM, '| 已配置Cookie:', cfg.configured, cfg.complete ? '(完整)' : cfg.configured ? '(缺少 ' + cfg.missingCookies.join(',') + ')' : '');
  console.log('在 UI 同步弹窗粘贴 Cookie 保存后即可抓取对话与直连发送。');
});
