package com.quigg.local;

import android.content.Context;
import android.os.Build;
import android.util.Log;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;

/**
 * Almacén nativo atómico fuera de WebView para proteger perfiles de tiras y rutinas locales.
 */
public final class NativeBackupStore {
    private static final String TAG = "QuiggBackupStore";
    private static final String DIR_NAME = "quigg_backups";
    private static final String FILE_MAIN = "quigg_state.json";
    private static final String FILE_BAK = "quigg_state.json.bak";
    private static final String FILE_TMP = "quigg_state.json.tmp";

    private NativeBackupStore() {}

    public static synchronized boolean saveDurableState(Context context, String jsonState) {
        if (context == null || jsonState == null) return false;
        String trimmed = jsonState.trim();
        if (trimmed.length() < 2 || !trimmed.startsWith("{") || !trimmed.endsWith("}")) {
            return false;
        }
        try {
            File dir = new File(context.getFilesDir(), DIR_NAME);
            if (!dir.exists()) dir.mkdirs();
            File mainFile = new File(dir, FILE_MAIN);
            File bakFile = new File(dir, FILE_BAK);
            File tmpFile = new File(dir, FILE_TMP);

            byte[] bytes = trimmed.getBytes(StandardCharsets.UTF_8);
            writeRaw(tmpFile, bytes);

            if (mainFile.exists() && mainFile.length() > 2) {
                try {
                    writeRaw(bakFile, readBytes(mainFile));
                } catch (Exception ignored) {}
            }
            atomicReplace(tmpFile, mainFile);
            return true;
        } catch (Exception e) {
            Log.e(TAG, "Error guardando backup: " + e.getMessage());
            return false;
        }
    }

    public static synchronized String loadDurableState(Context context) {
        if (context == null) return "";
        File dir = new File(context.getFilesDir(), DIR_NAME);
        File mainFile = new File(dir, FILE_MAIN);
        File bakFile = new File(dir, FILE_BAK);
        String primary = readValid(mainFile);
        if (!primary.isEmpty()) return primary;
        return readValid(bakFile);
    }

    private static String readValid(File f) {
        if (!f.exists() || !f.isFile() || f.length() < 2) return "";
        try {
            String s = new String(readBytes(f), StandardCharsets.UTF_8).trim();
            return (s.startsWith("{") && s.endsWith("}")) ? s : "";
        } catch (Exception e) {
            return "";
        }
    }

    private static void writeRaw(File f, byte[] data) throws Exception {
        try (FileOutputStream fos = new FileOutputStream(f, false)) {
            fos.write(data);
            fos.flush();
            fos.getFD().sync();
        }
    }

    private static byte[] readBytes(File f) throws Exception {
        try (FileInputStream fis = new FileInputStream(f);
             ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int r;
            while ((r = fis.read(buf)) != -1) bos.write(buf, 0, r);
            return bos.toByteArray();
        }
    }

    private static void atomicReplace(File src, File dst) throws Exception {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                Files.move(src.toPath(), dst.toPath(),
                        StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
                return;
            } catch (Exception ignored) {
                Files.move(src.toPath(), dst.toPath(), StandardCopyOption.REPLACE_EXISTING);
                return;
            }
        }
        if (dst.exists()) dst.delete();
        if (!src.renameTo(dst)) throw new RuntimeException("Rename failed");
    }
}
