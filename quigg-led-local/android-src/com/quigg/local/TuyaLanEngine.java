package com.quigg.local;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import java.util.zip.CRC32;

import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * Motor nativo Tuya LAN (TCP 6668 + UDP Discovery 6666/6667) para versiones 3.1, 3.3, 3.4 y 3.5.
 * 100% libre de nube; restringido por LocalNetworkGuard a IPs privadas RFC1918.
 */
public final class TuyaLanEngine {
    private static final int PREFIX_55AA = 0x000055AA;
    private static final int SUFFIX_AA55 = 0x0000AA55;
    private static final int PREFIX_6699 = 0x00006699;
    private static final int SUFFIX_9966 = 0x00009966;

    private static final int CMD_SESS_KEY_NEG_START = 0x03;
    private static final int CMD_SESS_KEY_NEG_FINISH = 0x05;
    private static final int CMD_CONTROL = 0x07;
    private static final int CMD_DP_QUERY = 0x0A;
    private static final int CMD_CONTROL_NEW = 0x0D;
    private static final int CMD_DP_QUERY_NEW = 0x10;

    private static final SecureRandom RANDOM = new SecureRandom();

    private TuyaLanEngine() {}

    public static String sendDps(
            String ip,
            int port,
            String deviceId,
            String localSecret,
            String version,
            String dpsJson
    ) {
        JSONObject result = new JSONObject();
        try {
            if (!LocalNetworkGuard.isAllowedLocalHost(ip)) {
                result.put("ok", false);
                result.put("blocked", true);
                result.put("error", "BLOQUEADO por LocalNetworkGuard: IP no pertenece a LAN privada.");
                return result.toString();
            }
            if (localSecret == null || localSecret.length() < 16) {
                result.put("ok", false);
                result.put("blocked", false);
                result.put("error", "Se requiere Local Key de 16 caracteres.");
                return result.toString();
            }

            byte[] localKey = localSecret.substring(0, 16).getBytes(StandardCharsets.UTF_8);
            String ver = (version == null || version.isEmpty()) ? "3.4" : version;
            boolean needsHandshake = "3.4".equals(ver) || "3.5".equals(ver);

            try (Socket socket = new Socket()) {
                socket.connect(new InetSocketAddress(ip, port > 0 ? port : 6668), 2500);
                socket.setSoTimeout(3000);
                OutputStream out = socket.getOutputStream();
                InputStream in = socket.getInputStream();

                int seqNo = 1;
                byte[] sessionKey = localKey;

                if (needsHandshake) {
                    byte[] localNonce = new byte[16];
                    RANDOM.nextBytes(localNonce);
                    byte[] neg1 = packMessage(seqNo++, CMD_SESS_KEY_NEG_START, localNonce, ver, localKey, true);
                    out.write(neg1);
                    out.flush();

                    byte[] respBuf = readFrame(in);
                    byte[] respPayload = unpackPayload(respBuf, ver, localKey, true);
                    if (respPayload.length < 16) {
                        throw new RuntimeException("Respuesta handshake Tuya incompleta");
                    }
                    byte[] remoteNonce = Arrays.copyOfRange(respPayload, 0, 16);
                    byte[] finishHmac = hmacSha256(localKey, remoteNonce);
                    byte[] neg3 = packMessage(seqNo++, CMD_SESS_KEY_NEG_FINISH, finishHmac, ver, localKey, true);
                    out.write(neg3);
                    out.flush();

                    sessionKey = "3.5".equals(ver)
                            ? deriveSessionKey35(localKey, localNonce, remoteNonce)
                            : deriveSessionKey34(localKey, localNonce, remoteNonce);
                }

                long ts = System.currentTimeMillis() / 1000L;
                JSONObject payloadObj = new JSONObject();
                JSONObject dpsObj = new JSONObject(dpsJson);
                if (needsHandshake) {
                    payloadObj.put("protocol", 5);
                    payloadObj.put("t", ts);
                    JSONObject dataObj = new JSONObject();
                    dataObj.put("dps", dpsObj);
                    payloadObj.put("data", dataObj);
                } else {
                    payloadObj.put("gwId", deviceId);
                    payloadObj.put("devId", deviceId);
                    payloadObj.put("uid", deviceId);
                    payloadObj.put("t", String.valueOf(ts));
                    payloadObj.put("dps", dpsObj);
                }

                int cmd = needsHandshake ? CMD_CONTROL_NEW : CMD_CONTROL;
                byte[] pkt = packMessage(
                        seqNo,
                        cmd,
                        payloadObj.toString().getBytes(StandardCharsets.UTF_8),
                        ver,
                        sessionKey,
                        false
                );
                result.put("txHex", bytesToHex(pkt));
                out.write(pkt);
                out.flush();

                byte[] ack = readFrame(in);
                result.put("rxHex", bytesToHex(ack));
                result.put("ok", true);
                result.put("blocked", false);
                return result.toString();
            }
        } catch (Exception e) {
            try {
                result.put("ok", false);
                result.put("blocked", false);
                result.put("error", e.getMessage() == null ? e.toString() : e.getMessage());
            } catch (Exception ignored) {}
            return result.toString();
        }
    }

    public static String queryStatus(
            String ip,
            int port,
            String deviceId,
            String localSecret,
            String version
    ) {
        JSONObject result = new JSONObject();
        try {
            if (!LocalNetworkGuard.isAllowedLocalHost(ip)) {
                result.put("ok", false);
                result.put("blocked", true);
                result.put("error", "BLOQUEADO por LocalNetworkGuard.");
                return result.toString();
            }
            if (localSecret == null || localSecret.length() < 16) {
                result.put("ok", false);
                result.put("error", "Falta Local Key de 16 caracteres.");
                return result.toString();
            }
            byte[] localKey = localSecret.substring(0, 16).getBytes(StandardCharsets.UTF_8);
            String ver = (version == null || version.isEmpty()) ? "3.4" : version;
            boolean needsHandshake = "3.4".equals(ver) || "3.5".equals(ver);

            try (Socket socket = new Socket()) {
                socket.connect(new InetSocketAddress(ip, port > 0 ? port : 6668), 2500);
                socket.setSoTimeout(3000);
                OutputStream out = socket.getOutputStream();
                InputStream in = socket.getInputStream();

                int seqNo = 1;
                byte[] sessionKey = localKey;
                if (needsHandshake) {
                    byte[] localNonce = new byte[16];
                    RANDOM.nextBytes(localNonce);
                    out.write(packMessage(seqNo++, CMD_SESS_KEY_NEG_START, localNonce, ver, localKey, true));
                    out.flush();
                    byte[] respBuf = readFrame(in);
                    byte[] respPayload = unpackPayload(respBuf, ver, localKey, true);
                    byte[] remoteNonce = Arrays.copyOfRange(respPayload, 0, 16);
                    out.write(packMessage(seqNo++, CMD_SESS_KEY_NEG_FINISH, hmacSha256(localKey, remoteNonce), ver, localKey, true));
                    out.flush();
                    sessionKey = "3.5".equals(ver)
                            ? deriveSessionKey35(localKey, localNonce, remoteNonce)
                            : deriveSessionKey34(localKey, localNonce, remoteNonce);
                }

                JSONObject reqObj = new JSONObject();
                reqObj.put("gwId", deviceId);
                reqObj.put("devId", deviceId);
                int cmd = needsHandshake ? CMD_DP_QUERY_NEW : CMD_DP_QUERY;
                byte[] pkt = packMessage(seqNo, cmd, reqObj.toString().getBytes(StandardCharsets.UTF_8), ver, sessionKey, false);
                out.write(pkt);
                out.flush();

                byte[] rx = readFrame(in);
                byte[] plain = unpackPayload(rx, ver, sessionKey, false);
                result.put("ok", true);
                result.put("rxHex", bytesToHex(rx));
                result.put("decoded", new String(plain, StandardCharsets.UTF_8));
                return result.toString();
            }
        } catch (Exception e) {
            try {
                result.put("ok", false);
                result.put("error", e.getMessage());
            } catch (Exception ignored) {}
            return result.toString();
        }
    }

    public static JSONArray discoverUdp(int timeoutMs) {
        JSONArray found = new JSONArray();
        Set<String> seenIds = new HashSet<>();
        int[] ports = new int[]{6667, 6666};
        int perPortTimeout = Math.max(500, timeoutMs / ports.length);

        try {
            byte[] udpKey = MessageDigest.getInstance("MD5")
                    .digest("yGAdlopoPVldABfn".getBytes(StandardCharsets.UTF_8));

            for (int port : ports) {
                try (DatagramSocket sock = new DatagramSocket(null)) {
                    sock.setReuseAddress(true);
                    sock.bind(new InetSocketAddress(port));
                    sock.setSoTimeout(perPortTimeout);
                    long end = System.currentTimeMillis() + perPortTimeout;
                    byte[] buf = new byte[2048];
                    while (System.currentTimeMillis() < end) {
                        try {
                            DatagramPacket pkt = new DatagramPacket(buf, buf.length);
                            sock.receive(pkt);
                            byte[] data = Arrays.copyOf(pkt.getData(), pkt.getLength());
                            JSONObject parsed = parseUdpPacket(data, udpKey);
                            if (parsed != null && parsed.has("ip")) {
                                String gwId = parsed.optString("gwId", pkt.getAddress().getHostAddress());
                                if (!seenIds.contains(gwId)) {
                                    seenIds.add(gwId);
                                    JSONObject item = new JSONObject();
                                    item.put("ip", parsed.optString("ip", pkt.getAddress().getHostAddress()));
                                    item.put("port", 6668);
                                    item.put("driverHint", "tuya-lan");
                                    item.put("deviceId", gwId);
                                    item.put("version", parsed.optString("version", "3.4"));
                                    item.put("productKey", parsed.optString("productKey", ""));
                                    item.put("rawSummary", "Broadcast UDP:" + port);
                                    found.put(item);
                                }
                            }
                        } catch (Exception timeoutOrParse) {
                            break;
                        }
                    }
                } catch (Exception ignored) {}
            }
        } catch (Exception ignored) {}
        return found;
    }

    private static JSONObject parseUdpPacket(byte[] data, byte[] udpKey) {
        try {
            if (data.length < 28) return null;
            int prefix = ByteBuffer.wrap(data, 0, 4).order(ByteOrder.BIG_ENDIAN).getInt();
            if (prefix == PREFIX_55AA) {
                int len = ByteBuffer.wrap(data, 12, 4).order(ByteOrder.BIG_ENDIAN).getInt();
                byte[] enc = Arrays.copyOfRange(data, 20, Math.min(data.length, 16 + len - 8));
                if (enc.length > 0 && enc[0] == '{') {
                    return new JSONObject(new String(enc, StandardCharsets.UTF_8));
                }
                byte[] dec = aesEcbDecrypt(udpKey, enc);
                return new JSONObject(new String(dec, StandardCharsets.UTF_8));
            } else if (prefix == PREFIX_6699 && data.length > 48) {
                byte[] aad = Arrays.copyOfRange(data, 4, 18);
                int len = ByteBuffer.wrap(aad, 10, 4).order(ByteOrder.BIG_ENDIAN).getInt();
                byte[] body = Arrays.copyOfRange(data, 18, Math.min(data.length, 18 + len));
                byte[] iv = Arrays.copyOfRange(body, 0, 12);
                byte[] tag = Arrays.copyOfRange(body, body.length - 16, body.length);
                byte[] ct = Arrays.copyOfRange(body, 12, body.length - 16);
                byte[] dec = aesGcmDecrypt(udpKey, iv, ct, tag, aad);
                String s = new String(dec, StandardCharsets.UTF_8);
                int idx = s.indexOf('{');
                if (idx >= 0) return new JSONObject(s.substring(idx));
            }
        } catch (Exception ignored) {}
        return null;
    }

    private static byte[] packMessage(
            int seqNo,
            int cmd,
            byte[] payload,
            String version,
            byte[] key,
            boolean isHandshake
    ) throws Exception {
        if ("3.5".equals(version)) {
            byte[] inner = payload;
            if (!isHandshake && cmd != CMD_DP_QUERY && cmd != CMD_DP_QUERY_NEW) {
                byte[] hdr = new byte[15];
                System.arraycopy("3.4".getBytes(StandardCharsets.US_ASCII), 0, hdr, 0, 3);
                inner = concat(hdr, payload);
            }
            byte[] iv = new byte[12];
            RANDOM.nextBytes(iv);
            int totalLen = iv.length + inner.length + 16;
            ByteBuffer aadBuf = ByteBuffer.allocate(14).order(ByteOrder.BIG_ENDIAN);
            aadBuf.putShort((short) 0);
            aadBuf.putInt(seqNo);
            aadBuf.putInt(cmd);
            aadBuf.putInt(totalLen);
            byte[] aad = aadBuf.array();

            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, iv));
            cipher.updateAAD(aad);
            byte[] encWithTag = cipher.doFinal(inner);

            ByteBuffer out = ByteBuffer.allocate(4 + 14 + encWithTag.length + 4).order(ByteOrder.BIG_ENDIAN);
            out.putInt(PREFIX_6699);
            out.put(aad);
            out.put(iv);
            out.put(encWithTag);
            out.putInt(SUFFIX_9966);
            return out.array();
        }

        byte[] body = payload;
        if ("3.4".equals(version)) {
            byte[] toEnc = payload;
            if (!isHandshake && cmd != CMD_DP_QUERY && cmd != CMD_DP_QUERY_NEW) {
                byte[] hdr = new byte[15];
                System.arraycopy("3.4".getBytes(StandardCharsets.US_ASCII), 0, hdr, 0, 3);
                toEnc = concat(hdr, payload);
            }
            body = aesEcbEncrypt(key, toEnc);
        } else if ("3.3".equals(version)) {
            byte[] enc = aesEcbEncrypt(key, payload);
            if (cmd == CMD_CONTROL || cmd == CMD_CONTROL_NEW) {
                byte[] hdr = new byte[15];
                System.arraycopy("3.3".getBytes(StandardCharsets.US_ASCII), 0, hdr, 0, 3);
                body = concat(hdr, enc);
            } else {
                body = enc;
            }
        }

        int tailSize = "3.4".equals(version) ? 36 : 8;
        ByteBuffer hdr = ByteBuffer.allocate(16).order(ByteOrder.BIG_ENDIAN);
        hdr.putInt(PREFIX_55AA);
        hdr.putInt(seqNo);
        hdr.putInt(cmd);
        hdr.putInt(body.length + tailSize);

        byte[] preTail = concat(hdr.array(), body);
        byte[] check;
        if ("3.4".equals(version)) {
            check = hmacSha256(key, preTail);
        } else {
            CRC32 crc = new CRC32();
            crc.update(preTail);
            check = ByteBuffer.allocate(4).order(ByteOrder.BIG_ENDIAN).putInt((int) crc.getValue()).array();
        }
        byte[] suffix = ByteBuffer.allocate(4).order(ByteOrder.BIG_ENDIAN).putInt(SUFFIX_AA55).array();
        return concat(concat(preTail, check), suffix);
    }

    private static byte[] unpackPayload(
            byte[] buf,
            String version,
            byte[] key,
            boolean isHandshake
    ) throws Exception {
        if (buf.length < 20) return new byte[0];
        int prefix = ByteBuffer.wrap(buf, 0, 4).order(ByteOrder.BIG_ENDIAN).getInt();
        if (prefix == PREFIX_6699) {
            byte[] aad = Arrays.copyOfRange(buf, 4, 18);
            int len = ByteBuffer.wrap(aad, 10, 4).order(ByteOrder.BIG_ENDIAN).getInt();
            byte[] body = Arrays.copyOfRange(buf, 18, Math.min(buf.length, 18 + len));
            byte[] iv = Arrays.copyOfRange(body, 0, 12);
            byte[] ct = Arrays.copyOfRange(body, 12, body.length - 16);
            byte[] tag = Arrays.copyOfRange(body, body.length - 16, body.length);
            byte[] dec = aesGcmDecrypt(key, iv, ct, tag, aad);
            byte[] payload = dec.length >= 4 ? Arrays.copyOfRange(dec, 4, dec.length) : dec;
            if (!isHandshake && payload.length >= 15 && payload[0] == '3' && payload[1] == '.' && payload[2] == '4') {
                return Arrays.copyOfRange(payload, 15, payload.length);
            }
            return payload;
        }
        int len = ByteBuffer.wrap(buf, 12, 4).order(ByteOrder.BIG_ENDIAN).getInt();
        int tailSize = "3.4".equals(version) ? 36 : 8;
        int end = Math.min(buf.length, 16 + len - tailSize);
        if (end <= 20) return new byte[0];
        byte[] raw = Arrays.copyOfRange(buf, 20, end);
        if ("3.4".equals(version)) {
            byte[] dec = aesEcbDecrypt(key, raw);
            if (!isHandshake && dec.length >= 15 && dec[0] == '3' && dec[1] == '.' && dec[2] == '4') {
                return Arrays.copyOfRange(dec, 15, dec.length);
            }
            return dec;
        }
        if ("3.3".equals(version)) {
            if (raw.length >= 15 && raw[0] == '3' && raw[1] == '.' && raw[2] == '3') {
                raw = Arrays.copyOfRange(raw, 15, raw.length);
            }
            return aesEcbDecrypt(key, raw);
        }
        return raw;
    }

    private static byte[] readFrame(InputStream in) throws Exception {
        byte[] tmp = new byte[4096];
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        int r = in.read(tmp);
        if (r > 0) {
            bos.write(tmp, 0, r);
        }
        return bos.toByteArray();
    }

    private static byte[] deriveSessionKey34(byte[] localKey, byte[] localNonce, byte[] remoteNonce) throws Exception {
        byte[] xored = new byte[16];
        for (int i = 0; i < 16; i++) xored[i] = (byte) (localNonce[i] ^ remoteNonce[i]);
        Cipher cipher = Cipher.getInstance("AES/ECB/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(localKey, "AES"));
        return Arrays.copyOfRange(cipher.doFinal(xored), 0, 16);
    }

    private static byte[] deriveSessionKey35(byte[] localKey, byte[] localNonce, byte[] remoteNonce) throws Exception {
        byte[] xored = new byte[16];
        for (int i = 0; i < 16; i++) xored[i] = (byte) (localNonce[i] ^ remoteNonce[i]);
        byte[] iv = Arrays.copyOfRange(localNonce, 0, 12);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(localKey, "AES"), new GCMParameterSpec(128, iv));
        return Arrays.copyOfRange(cipher.doFinal(xored), 0, 16);
    }

    private static byte[] aesEcbEncrypt(byte[] key, byte[] plain) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/ECB/PKCS5Padding");
        cipher.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(key, "AES"));
        return cipher.doFinal(plain);
    }

    private static byte[] aesEcbDecrypt(byte[] key, byte[] cipherBytes) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/ECB/PKCS5Padding");
        cipher.init(Cipher.DECRYPT_MODE, new SecretKeySpec(key, "AES"));
        return cipher.doFinal(cipherBytes);
    }

    private static byte[] aesGcmDecrypt(byte[] key, byte[] iv, byte[] ct, byte[] tag, byte[] aad) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, iv));
        if (aad != null && aad.length > 0) cipher.updateAAD(aad);
        return cipher.doFinal(concat(ct, tag));
    }

    private static byte[] hmacSha256(byte[] key, byte[] data) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(key, "HmacSHA256"));
        return mac.doFinal(data);
    }

    private static byte[] concat(byte[] a, byte[] b) {
        byte[] out = new byte[a.length + b.length];
        System.arraycopy(a, 0, out, 0, a.length);
        System.arraycopy(b, 0, out, a.length, b.length);
        return out;
    }

    private static String bytesToHex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) {
            sb.append(String.format("%02x", b & 0xff));
        }
        return sb.toString();
    }
}
