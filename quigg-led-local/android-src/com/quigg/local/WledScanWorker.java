package com.quigg.local;

import org.json.JSONArray;
import org.json.JSONObject;

public class WledScanWorker implements Runnable {
    private final String prefix;
    private final int startHost;
    private final int step;
    private final JSONArray out;

    public WledScanWorker(String prefix, int startHost, int step, JSONArray out) {
        this.prefix = prefix;
        this.startHost = startHost;
        this.step = step;
        this.out = out;
    }

    @Override
    public void run() {
        for (int h = startHost; h <= 254; h += step) {
            JSONObject item = LanHttpClient.probeHost(prefix + h);
            if (item != null) {
                synchronized (out) {
                    out.put(item);
                }
            }
        }
    }
}
