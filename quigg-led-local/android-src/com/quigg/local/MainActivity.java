package com.quigg.local;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.Window;
import android.webkit.PermissionRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;

public class MainActivity extends Activity implements Runnable {
    private static final int REQ_AUDIO = 3001;
    private WebView webView;
    private PermissionRequest pendingAudioPerm;
    private PermissionRequest incomingRequest;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        requestWindowFeature(Window.FEATURE_NO_TITLE);

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#070b14"));
        setContentView(webView);

        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setDatabaseEnabled(true);
        ws.setAllowFileAccess(true);
        ws.setAllowContentAccess(true);
        ws.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        ws.setCacheMode(WebSettings.LOAD_NO_CACHE);

        webView.addJavascriptInterface(new QuiggNativeBridge(this), "QuiggNative");
        webView.setWebViewClient(new OfflineWebViewClient(this));
        webView.setWebChromeClient(new OfflineWebChromeClient(this));
        webView.loadUrl("https://localhost/index.html");
    }

    public void handleWebPermissionRequest(PermissionRequest request) {
        this.incomingRequest = request;
        runOnUiThread(this);
    }

    @Override
    public void run() {
        PermissionRequest req = this.incomingRequest;
        this.incomingRequest = null;
        if (req == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
                checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            pendingAudioPerm = req;
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_AUDIO);
        } else {
            req.grant(req.getResources());
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        if (requestCode == REQ_AUDIO && pendingAudioPerm != null) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                pendingAudioPerm.grant(pendingAudioPerm.getResources());
            } else {
                pendingAudioPerm.deny();
            }
            pendingAudioPerm = null;
            return;
        }
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }
}
