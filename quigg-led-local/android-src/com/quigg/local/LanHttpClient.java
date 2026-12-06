package com.quigg.local;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

/**
 * Cliente HTTP estrictamente restringido a LAN privada para WLED / OpenBeken / ESPHome.
 */
public final class LanHttpClient {
    private LanHttpClient() {}

    public static String request(String method, String urlString, String body) {
        JSONObject out = new JSONObject();
        try {
            if (!LocalNetworkGuard.isAllowedLocalHost(urlString)) {
                out.put("ok", false);
                out.put("blocked", true);
                out.put("error", "BLOQUEADO por LocalNetworkGuard: destino fuera de tu LAN.");
                return out.toString();
            }

            URL url = new URL(urlString);
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(2500);
            conn.setReadTimeout(3000);
            conn.setRequestMethod(method == null ? "GET" : method);

            if (body != null && !body.isEmpty() && !"GET".equalsIgnoreCase(method)) {
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(body.getBytes(StandardCharsets.UTF_8));
                    os.flush();
                }
            }

            int status = conn.getResponseCode();
            InputStream is = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
            String respBody = is != null ? readAll(is) : "";
            out.put("ok", status >= 200 && status < 300);
            out.put("blocked", false);
            out.put("status", status);
            out.put("body", respBody);
            return out.toString();
        } catch (Exception e) {
            try {
                out.put("ok", false);
                out.put("blocked", false);
                out.put("error", e.getMessage() == null ? e.toString() : e.getMessage());
            } catch (Exception ignored) {}
            return out.toString();
        }
    }

    public static JSONArray scanWledAndOpenBeken() {
        final JSONArray found = new JSONArray();
        final String prefix = detectLocalSubnetPrefix();
        if (prefix == null) return found;

        final int threads = 24;
        Thread[] workers = new Thread[threads];
        for (int t = 0; t < threads; t++) {
            final int startHost = 1 + t;
            workers[t] = new Thread(new WledScanWorker(prefix, startHost, threads, found));
            workers[t].start();
        }
        for (Thread w : workers) {
            try {
                w.join(4000);
            } catch (InterruptedException ignored) {}
        }
        return found;
    }

    public static JSONObject probeHost(String ip) {
        try {
            URL url = new URL("http://" + ip + "/json/info");
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(220);
            conn.setReadTimeout(350);
            if (conn.getResponseCode() == 200) {
                String txt = readAll(conn.getInputStream());
                JSONObject info = new JSONObject(txt);
                if (info.has("leds") || info.has("ver")) {
                    JSONObject item = new JSONObject();
                    item.put("ip", ip);
                    item.put("port", 80);
                    item.put("driverHint", "wled");
                    item.put("name", info.optString("name", "WLED"));
                    item.put("version", info.optString("ver", ""));
                    item.put("rawSummary", "WLED HTTP /json/info");
                    return item;
                }
            }
        } catch (Exception ignored) {}
        return null;
    }

    private static String detectLocalSubnetPrefix() {
        try {
            for (NetworkInterface nif : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!nif.isUp() || nif.isLoopback()) continue;
                for (InetAddress addr : Collections.list(nif.getInetAddresses())) {
                    if (addr instanceof Inet4Address) {
                        String ip = addr.getHostAddress();
                        if (LocalNetworkGuard.isAllowedLocalHost(ip)) {
                            int lastDot = ip.lastIndexOf('.');
                            if (lastDot > 0) return ip.substring(0, lastDot + 1);
                        }
                    }
                }
            }
        } catch (Exception ignored) {}
        return null;
    }

    private static String readAll(InputStream is) throws Exception {
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        byte[] buf = new byte[4096];
        int r;
        while ((r = is.read(buf)) != -1) {
            bos.write(buf, 0, r);
        }
        return new String(bos.toByteArray(), StandardCharsets.UTF_8);
    }
}
