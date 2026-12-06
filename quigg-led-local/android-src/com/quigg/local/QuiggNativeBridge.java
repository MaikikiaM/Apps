package com.quigg.local;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.webkit.JavascriptInterface;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

public class QuiggNativeBridge {
    private final Context appContext;

    public QuiggNativeBridge(Context context) {
        this.appContext = context.getApplicationContext();
    }

    @JavascriptInterface
    public boolean isAvailable() {
        return true;
    }

    @JavascriptInterface
    public String sendTuyaCommand(
            String ip,
            int port,
            String deviceId,
            String localSecret,
            String version,
            String dpsJson
    ) {
        return TuyaLanEngine.sendDps(ip, port, deviceId, localSecret, version, dpsJson);
    }

    @JavascriptInterface
    public String queryTuyaStatus(
            String ip,
            int port,
            String deviceId,
            String localSecret,
            String version
    ) {
        return TuyaLanEngine.queryStatus(ip, port, deviceId, localSecret, version);
    }

    @JavascriptInterface
    public String sendLocalHttp(String method, String url, String body) {
        return LanHttpClient.request(method, url, body);
    }

    @JavascriptInterface
    public String scanLanDevices(int timeoutMs) {
        JSONObject out = new JSONObject();
        JSONArray all = new JSONArray();
        try {
            JSONArray tuya = TuyaLanEngine.discoverUdp(Math.max(1000, timeoutMs));
            for (int i = 0; i < tuya.length(); i++) all.put(tuya.get(i));
            JSONArray wled = LanHttpClient.scanWledAndOpenBeken();
            for (int i = 0; i < wled.length(); i++) all.put(wled.get(i));
            out.put("devices", all);
        } catch (Exception e) {
            try {
                out.put("devices", all);
                out.put("note", e.getMessage());
            } catch (Exception ignored) {}
        }
        return out.toString();
    }

    @JavascriptInterface
    public boolean saveDurableBackup(String json) {
        return NativeBackupStore.saveDurableState(appContext, json);
    }

    @JavascriptInterface
    public String loadDurableBackup() {
        return NativeBackupStore.loadDurableState(appContext);
    }

    @JavascriptInterface
    public String exportBackupToDownloads(String filename, String jsonContent) {
        if (jsonContent == null || jsonContent.trim().isEmpty()) return "";
        String safeName = (filename == null || filename.trim().isEmpty())
                ? "quigg_local_audit.json"
                : filename.replaceAll("[^a-zA-Z0-9._-]", "_");
        byte[] data = jsonContent.getBytes(StandardCharsets.UTF_8);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            try {
                ContentResolver resolver = appContext.getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                values.put(MediaStore.Downloads.MIME_TYPE, "application/json");
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/QuiggLocal");
                Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri != null) {
                    try (OutputStream os = resolver.openOutputStream(uri)) {
                        if (os != null) {
                            os.write(data);
                            os.flush();
                            return "Descargas/QuiggLocal/" + safeName;
                        }
                    }
                }
            } catch (Exception ignored) {}
        }
        try {
            File extDir = appContext.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
            if (extDir == null) extDir = appContext.getFilesDir();
            if (!extDir.exists()) extDir.mkdirs();
            File outFile = new File(extDir, safeName);
            try (FileOutputStream fos = new FileOutputStream(outFile, false)) {
                fos.write(data);
                fos.flush();
                fos.getFD().sync();
            }
            return outFile.getAbsolutePath();
        } catch (Exception e) {
            return "";
        }
    }
}
