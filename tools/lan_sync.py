#!/usr/bin/env python3
"""书忆 · 零依赖局域网 WebDAV 同步服务（Python 3 标准库）。

在电脑或 NAS 上运行，手机连同一 Wi-Fi 后，在「设定 → 同步与转移 → WebDAV」
填入终端打印的地址（如 http://192.168.1.8:8765/）即可上传 / 拉取 / 合并日记。

用法：
    python3 tools/lan_sync.py                # 默认端口 8765，数据保存在 data/
    python3 tools/lan_sync.py --port 9000 --token mysecret
"""
import argparse
import base64
import ipaddress
import json
import os
import socket
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / 'data'
FILE_NAME = 'shuyi-journal.json'
MAX_BODY = 64 * 1024 * 1024


def lan_ips():
    ips = []
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None):
            ip = info[4][0]
            addr = ipaddress.ip_address(ip)
            if addr.is_private and not addr.is_loopback and addr.version == 4:
                if ip not in ips:
                    ips.append(ip)
    except Exception:
        pass
    return ips or ['127.0.0.1']


class Handler(BaseHTTPRequestHandler):
    token = ''
    server_version = 'ShuyiLanSync/2.0'

    def log_message(self, fmt, *args):
        print(f'[{datetime.now().strftime("%H:%M:%S")}] {self.address_string()} {fmt % args}')

    def _cors(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, PUT, HEAD, POST, OPTIONS, PROPFIND, MKCOL, DELETE')
        self.send_header('Access-Control-Allow-Headers', 'Authorization, Content-Type, Depth, If-Match, X-Requested-With')
        self.send_header('Access-Control-Expose-Headers', 'ETag, Last-Modified')
        self.send_header('Access-Control-Max-Age', '86400')

    def _authorized(self):
        if not self.token:
            return True
        auth = self.headers.get('Authorization', '')
        if auth.startswith('Basic '):
            try:
                raw = base64.b64decode(auth[6:]).decode('utf-8')
                return raw.split(':', 1)[-1] == self.token
            except Exception:
                return False
        return auth.replace('Bearer ', '', 1).strip() == self.token

    def _file(self):
        return DATA_DIR / FILE_NAME

    def _send(self, status, body=b'', ctype='application/json; charset=utf-8', extra=None):
        self.send_response(status)
        self._cors()
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(body)))
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if body and self.command != 'HEAD':
            self.wfile.write(body)

    def _json(self, status, obj):
        self._send(status, json.dumps(obj, ensure_ascii=False).encode('utf-8'))

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.send_header('DAV', '1')
        self.send_header('Content-Length', '0')
        self.end_headers()

    def do_GET(self):
        if not self._authorized():
            return self._json(401, {'error': 'unauthorized'})
        path = unquote(urlparse(self.path).path)
        if path in ('/', '/health'):
            return self._json(200, {'app': '书忆 LAN WebDAV', 'file': '/' + FILE_NAME,
                                    'time': datetime.now(timezone.utc).isoformat()})
        if not path.endswith('/' + FILE_NAME):
            return self._json(404, {'error': 'not found'})
        f = self._file()
        if not f.exists():
            return self._json(404, {'error': '尚无同步文件，请从书忆点击「上传到 WebDAV」'})
        data = f.read_bytes()
        self._send(200, data, 'application/json; charset=utf-8', {
            'ETag': '"' + hex(len(data))[2:] + '"',
            'Last-Modified': self.date_time_string(f.stat().st_mtime)
        })

    def do_HEAD(self):
        self.do_GET()

    def do_PUT(self):
        if not self._authorized():
            return self._json(401, {'error': 'unauthorized'})
        path = unquote(urlparse(self.path).path)
        if path != '/' + FILE_NAME and not path.endswith('/' + FILE_NAME):
            return self._json(403, {'error': 'only ' + FILE_NAME + ' is writable'})
        try:
            length = int(self.headers.get('Content-Length', '0'))
        except ValueError:
            return self._json(400, {'error': 'bad Content-Length'})
        if length <= 0 or length > MAX_BODY:
            return self._json(413, {'error': 'empty or too large'})
        body = self.rfile.read(length)
        try:
            obj = json.loads(body.decode('utf-8'))
            if not isinstance(obj, dict) or not isinstance(obj.get('diaries'), list):
                raise ValueError('invalid')
        except Exception:
            return self._json(400, {'error': 'not a valid 书忆 backup JSON'})
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        tmp = self._file().with_suffix('.tmp')
        tmp.write_bytes(body)
        tmp.replace(self._file())
        print(f'  ✓ 已保存 {len(obj["diaries"])} 篇日记 ({length} bytes)')
        return self._send(201, b'', extra={'ETag': '"' + hex(len(body))[2:] + '"'})

    def do_PROPFIND(self):
        if not self._authorized():
            return self._json(401, {'error': 'unauthorized'})
        path = unquote(urlparse(self.path).path).rstrip('/') or '/'
        f = self._file()
        entries = [f'/{FILE_NAME}'] if f.exists() else []
        xml = '<?xml version="1.0" encoding="utf-8"?>\n' \
              '<D:multistatus xmlns:D="DAV:">'
        for name in entries:
            xml += f'<D:response><D:href>{name}</D:href><D:propstat>' \
                   '<D:prop><D:getcontentlength>' + str(f.stat().st_size) + '</D:getcontentlength>' \
                   '<D:resourcetype/></D:prop><D:status>HTTP/1.1 200 OK</D:status>' \
                   '</D:propstat></D:response>'
        if path == '/':
            xml += '<D:response><D:href>/</D:href><D:propstat><D:prop>' \
                   '<D:resourcetype><D:collection/></D:resourcetype></D:prop>' \
                   '<D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>'
        xml += '</D:multistatus>'
        self.send_response(207)
        self._cors()
        self.send_header('Content-Type', 'application/xml; charset=utf-8')
        self.send_header('Content-Length', str(len(xml.encode('utf-8'))))
        self.send_header('DAV', '1')
        self.end_headers()
        self.wfile.write(xml.encode('utf-8'))

    def do_MKCOL(self):
        self.send_response(201)
        self._cors()
        self.send_header('Content-Length', '0')
        self.end_headers()


def main():
    ap = argparse.ArgumentParser(description='书忆 局域网 WebDAV 同步服务')
    ap.add_argument('--port', type=int, default=8765)
    ap.add_argument('--token', default='', help='可选同步密码（Basic 密码或 Bearer token）')
    args = ap.parse_args()
    Handler.token = args.token
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    srv = ThreadingHTTPServer(('0.0.0.0', args.port), Handler)
    print('📚 书忆 局域网同步服务已启动')
    for ip in lan_ips():
        print(f'   在手机书忆「设定 → 同步与转移 → WebDAV」填写： http://{ip}:{args.port}/')
    if args.token:
        print(f'   用户名可留空，密码填写： {args.token}')
    print(f'   同步文件： {DATA_DIR / FILE_NAME}')
    print('   Ctrl+C 停止')
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print('\n已停止')
        srv.server_close()


if __name__ == '__main__':
    main()
