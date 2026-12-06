package com.quigg.local;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Build;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;

public class OfflineWebChromeClient extends WebChromeClient {
    private final MainActivity activity;

    public OfflineWebChromeClient(MainActivity activity) {
        this.activity = activity;
    }

    @Override
    public void onPermissionRequest(final PermissionRequest request) {
        activity.handleWebPermissionRequest(request);
    }
}
