package com.quigg.local;

import java.net.URL;
import java.util.Locale;

/**
 * Guardia estricto de red local (RFC1918 / Loopback / mDNS .local).
 * Bloquea cualquier intento de salida a IPs públicas o dominios externos.
 */
public final class LocalNetworkGuard {
    private LocalNetworkGuard() {}

    public static boolean isAllowedLocalHost(String rawHostOrUrl) {
        String host = extractHost(rawHostOrUrl);
        if (host.isEmpty()) return false;

        if ("localhost".equals(host) || "::1".equals(host)) {
            return true;
        }
        if (host.endsWith(".local") && host.matches("^[a-z0-9-]+\\.local$")) {
            return true;
        }

        String[] parts = host.split("\\.");
        if (parts.length == 4) {
            try {
                int o0 = Integer.parseInt(parts[0]);
                int o1 = Integer.parseInt(parts[1]);
                int o2 = Integer.parseInt(parts[2]);
                int o3 = Integer.parseInt(parts[3]);
                if (o0 < 0 || o0 > 255 || o1 < 0 || o1 > 255 || o2 < 0 || o2 > 255 || o3 < 0 || o3 > 255) {
                    return false;
                }
                if (o0 == 127) return true;
                if (o0 == 10) return true;
                if (o0 == 172 && o1 >= 16 && o1 <= 31) return true;
                if (o0 == 192 && o1 == 168) return true;
                if (o0 == 169 && o1 == 254) return true;
                return false;
            } catch (NumberFormatException e) {
                return false;
            }
        }
        return false;
    }

    public static String extractHost(String rawHostOrUrl) {
        if (rawHostOrUrl == null) return "";
        String s = rawHostOrUrl.trim();
        if (s.isEmpty()) return "";
        if (s.contains("://")) {
            try {
                URL url = new URL(s);
                String h = url.getHost();
                return h == null ? "" : h.toLowerCase(Locale.US);
            } catch (Exception e) {
                return "";
            }
        }
        int colon = s.indexOf(':');
        if (colon > 0 && !s.contains("]")) {
            return s.substring(0, colon).toLowerCase(Locale.US);
        }
        return s.toLowerCase(Locale.US);
    }
}
