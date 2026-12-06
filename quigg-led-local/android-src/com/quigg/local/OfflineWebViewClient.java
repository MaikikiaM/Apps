package com.quigg.local;

import android.content.Context;
import android.util.Log;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.net.URLConnection;
import java.nio.charset.StandardCharsets;

public class OfflineWebViewClient extends WebViewClient {
    private static final String TAG = "QuiggOfflineClient";
    private final Context context;

    public OfflineWebViewClient(Context ctx) {
        this.context = ctx;
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        String url = request.getUrl().toString();
        if (url.startsWith("https://localhost") || url.startsWith("http://localhost")) {
            String path = request.getUrl().getPath();
            if (path != null && path.startsWith("/")) path = path.substring(1);
            if (path == null || path.isEmpty()) path = "index.html";
            try {
                InputStream is = context.getAssets().open(path);
                return new WebResourceResponse(getMimeType(path), "UTF-8", is);
            } catch (Exception e) {
                if (path.endsWith(".html") || !path.contains(".")) {
                    try {
                        InputStream is = context.getAssets().open("index.html");
                        return new WebResourceResponse("text/html", "UTF-8", is);
                    } catch (Exception ignored) {}
                }
                return null;
            }
        }

        // Bloqueo estricto de cualquier petición WebView fuera de localhost/LAN
        if (!LocalNetworkGuard.isAllowedLocalHost(url)) {
            Log.w(TAG, "BLOQUEADO WebView externo: " + url);
            return new WebResourceResponse(
                    "text/plain",
                    "UTF-8",
                    new ByteArrayInputStream("Blocked by QuiggLocal".getBytes(StandardCharsets.UTF_8))
            );
        }
        return super.shouldInterceptRequest(view, request);
    }

    private String getMimeType(String path) {
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".js") || path.endsWith(".mjs")) return "application/javascript";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".png")) return "image/png";
        if (path.endsWith(".svg")) return "image/svg+xml";
        if (path.endsWith(".json") || path.endsWith(".webmanifest")) return "application/json";
        String mime = URLConnection.guessContentTypeFromName(path);
        return mime != null ? mime : "application/octet-stream";
    }
}
