package app.shuyi.journal;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.Enumeration;
import java.util.Locale;

import javax.net.ssl.HttpsURLConnection;

final class Sync {
    static String endpoint(Data.WebDav c) throws Exception {
        String url = c.url.trim();
        if (!url.startsWith("http://") && !url.startsWith("https://")) throw new Exception("WebDAV 地址需以 http:// 或 https:// 开头");
        if (url.matches(".*\\.json(\\?.*)?$")) return url;
        String file = c.file.isEmpty() ? "shuyi-journal.json" : c.file.replaceFirst("^/+", "");
        return url.replaceAll("/+$", "") + "/" + file;
    }
    static String auth(Data.WebDav c) {
        if (c.user.isEmpty()) return null;
        return "Basic " + Base64.getEncoder().encodeToString((c.user + ":" + c.pass).getBytes(StandardCharsets.UTF_8));
    }
    static String status(int code) {
        if (code == 401 || code == 403) return "认证失败：请检查用户名与密码";
        if (code == 404) return "远端文件不存在，可先点击上传";
        return "WebDAV 请求失败（HTTP " + code + "）";
    }
    static String request(String method, Data.WebDav c, String body) throws Exception {
        java.net.HttpURLConnection conn = (java.net.HttpURLConnection) new URL(endpoint(c)).openConnection();
        conn.setConnectTimeout(15000); conn.setReadTimeout(15000); conn.setRequestMethod(method);
        String a = auth(c);
        if (a != null) conn.setRequestProperty("Authorization", a);
        if (body != null) {
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            byte[] b = body.getBytes(StandardCharsets.UTF_8);
            conn.setFixedLengthStreamingMode(b.length);
            try (OutputStream os = conn.getOutputStream()) { os.write(b); }
        }
        int code = conn.getResponseCode();
        InputStream in = code >= 400 ? conn.getErrorStream() : conn.getInputStream();
        String out = in == null ? "" : read(in);
        conn.disconnect();
        if (code < 200 || code >= 300) throw new Exception(status(code));
        return out;
    }
    static String read(InputStream in) throws IOException {
        ByteArrayOutputStream bo = new ByteArrayOutputStream();
        byte[] buf = new byte[8192]; int n;
        while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
        in.close();
        return new String(bo.toByteArray(), StandardCharsets.UTF_8);
    }
    static Data.AppData download(Data.WebDav c) throws Exception {
        JSONObject o = new JSONObject(request("GET", c, null));
        if (!o.has("diaries")) throw new Exception("远端文件格式不正确");
        return Data.AppData.fromJson(o);
    }
    static String lanIp() {
        try {
            Enumeration<NetworkInterface> ifs = NetworkInterface.getNetworkInterfaces();
            while (ifs.hasMoreElements()) {
                NetworkInterface ni = ifs.nextElement();
                if (ni.isLoopback() || !ni.isUp()) continue;
                Enumeration<InetAddress> addrs = ni.getInetAddresses();
                while (addrs.hasMoreElements()) {
                    InetAddress a = addrs.nextElement();
                    if (a instanceof java.net.Inet4Address && !a.isLoopbackAddress()) return a.getHostAddress();
                }
            }
        } catch (Exception ignored) {}
        return "127.0.0.1";
    }
    static String lanGet(String url) throws Exception {
        URL u = new URL(url);
        java.net.HttpURLConnection c = (java.net.HttpURLConnection) u.openConnection();
        c.setConnectTimeout(8000); c.setReadTimeout(12000);
        int code = c.getResponseCode();
        String body = read(c.getInputStream());
        c.disconnect();
        if (code < 200 || code >= 300) throw new Exception("HTTP " + code);
        return body;
    }

    static class LanServer {
        ServerSocket server;
        volatile boolean running;
        Data.Store store;
        LanServer(Data.Store s) { store = s; }
        String start() throws Exception {
            server = new ServerSocket(8765, 4, InetAddress.getByName("0.0.0.0"));
            running = true;
            new Thread(() -> {
                while (running) {
                    try {
                        Socket sock = server.accept();
                        new Thread(() -> handle(sock)).start();
                    } catch (Exception e) { break; }
                }
            }, "shuyi-lan").start();
            return "http://" + lanIp() + ":8765/";
        }
        void stop() { running = false; try { server.close(); } catch (Exception ignored) {} }
        private void handle(Socket s) {
            try {
                InputStream in = s.getInputStream();
                ByteArrayOutputStream headBuf = new ByteArrayOutputStream();
                int prev = -1, cur;
                while ((cur = in.read()) >= 0) {
                    headBuf.write(cur);
                    if (prev == '\r' && cur == '\n' && headBuf.size() >= 4) {
                        byte[] hb = headBuf.toByteArray();
                        if (hb[hb.length - 4] == '\r' && hb[hb.length - 3] == '\n') break;
                    }
                    prev = cur;
                }
                String[] lines = new String(headBuf.toByteArray(), StandardCharsets.ISO_8859_1).split("\r\n");
                if (lines.length == 0) { s.close(); return; }
                String[] parts = lines[0].split(" ");
                String method = parts.length > 0 ? parts[0] : "GET";
                int len = 0;
                for (int i = 1; i < lines.length; i++) {
                    if (lines[i].toLowerCase(Locale.US).startsWith("content-length:")) {
                        try { len = Integer.parseInt(lines[i].substring(15).trim()); } catch (Exception ignored) {}
                    }
                }
                String body = "";
                if (len > 0) {
                    byte[] b = new byte[len];
                    int got = 0;
                    while (got < len) {
                        int k = in.read(b, got, len - got);
                        if (k < 0) break;
                        got += k;
                    }
                    body = new String(b, 0, got, StandardCharsets.UTF_8);
                }
                int code = 200; String out = "";
                if (method.equals("OPTIONS")) { code = 204; }
                else if (method.equals("GET")) { out = store.data.encode(); }
                else if (method.equals("PUT")) {
                    try {
                        JSONObject o = new JSONObject(body);
                        store.applyRemote(Data.AppData.fromJson(o));
                        out = "ok";
                    } catch (Exception e) { code = 400; out = "bad json"; }
                } else code = 405;
                byte[] bytes = out.getBytes(StandardCharsets.UTF_8);
                String head = "HTTP/1.1 " + code + (code == 204 ? " No Content" : " OK") + "\r\n"
                    + "Access-Control-Allow-Origin: *\r\n"
                    + "Access-Control-Allow-Methods: GET, PUT, OPTIONS\r\n"
                    + "Access-Control-Allow-Headers: Content-Type\r\n"
                    + "Content-Type: application/json; charset=utf-8\r\n"
                    + "Content-Length: " + bytes.length + "\r\nConnection: close\r\n\r\n";
                OutputStream os = s.getOutputStream();
                os.write(head.getBytes(StandardCharsets.UTF_8));
                if (bytes.length > 0) os.write(bytes);
                os.flush();
            } catch (Exception ignored) {}
            try { s.close(); } catch (Exception ignored) {}
        }
    }
}
