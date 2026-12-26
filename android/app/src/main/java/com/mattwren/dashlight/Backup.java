package com.mattwren.dashlight;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Rewrites one file that the user placed with Android's file picker, on Google Drive or anywhere else. */
class Backup {
    interface Emitter {
        void emit(String type, String json);
    }

    private static final int ACCESS = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
    private static final int MAX_BYTES = 64 * 1024 * 1024;
    private static final String KEY = "backup";

    private final Context context;
    private final Emitter emitter;
    private final SharedPreferences prefs;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private Uri opened;

    Backup(Context context, Emitter emitter) {
        this.context = context.getApplicationContext();
        this.emitter = emitter;
        prefs = this.context.getSharedPreferences("dashlight", Context.MODE_PRIVATE);
    }

    void use(Uri uri) {
        try {
            context.getContentResolver().takePersistableUriPermission(uri, ACCESS);
        } catch (SecurityException e) {
            send("backupPlace", "error", true);
            return;
        }
        String old = prefs.getString(KEY, null);
        prefs.edit().putString(KEY, uri.toString()).apply();
        if (old != null && !old.equals(uri.toString())) release(Uri.parse(old));
        send("backupPlace", "place", placeName(uri));
    }

    /** Keeps using the file that was just restored. Silent if its app doesn't allow that. */
    void adopt() {
        if (opened == null) return;
        try {
            context.getContentResolver().takePersistableUriPermission(opened, ACCESS);
            use(opened);
        } catch (SecurityException e) {
            // read-only: the user can still choose a folder themselves
        }
    }

    void stop() {
        String old = prefs.getString(KEY, null);
        prefs.edit().remove(KEY).apply();
        if (old != null) release(Uri.parse(old));
    }

    private void release(Uri uri) {
        try {
            context.getContentResolver().releasePersistableUriPermission(uri, ACCESS);
        } catch (SecurityException e) {
            // already gone
        }
    }

    private static String placeName(Uri uri) {
        String authority = String.valueOf(uri.getAuthority());
        if (authority.startsWith("com.google.android.apps.docs")) return "Google Drive";
        return authority.startsWith("com.android.") ? "this phone" : "your chosen folder";
    }

    void write(String text) {
        worker.execute(() -> {
            String target = prefs.getString(KEY, null);
            boolean ok = false;
            if (target != null) {
                try (OutputStream out = open(Uri.parse(target))) {
                    out.write(text.getBytes(StandardCharsets.UTF_8));
                    ok = true;
                } catch (IOException | RuntimeException e) {
                    // reported below; the file may have been deleted or its app signed out
                }
            }
            send("backupDone", "ok", ok);
        });
    }

    /** "wt" clears the old contents first. Apps that don't know it get plain "w". */
    private OutputStream open(Uri uri) throws IOException {
        OutputStream out;
        try {
            out = context.getContentResolver().openOutputStream(uri, "wt");
        } catch (FileNotFoundException | RuntimeException e) {
            out = context.getContentResolver().openOutputStream(uri, "w");
        }
        if (out == null) throw new IOException("no stream");
        return out;
    }

    void read(Uri uri) {
        opened = uri;
        worker.execute(() -> {
            String text = "";
            try (InputStream in = context.getContentResolver().openInputStream(uri)) {
                ByteArrayOutputStream all = new ByteArrayOutputStream();
                byte[] buffer = new byte[65536];
                int count;
                while (in != null && (count = in.read(buffer)) >= 0) {
                    all.write(buffer, 0, count);
                    if (all.size() > MAX_BYTES) throw new IOException("too big");
                }
                text = new String(all.toByteArray(), StandardCharsets.UTF_8);
            } catch (IOException | RuntimeException e) {
                text = "";
            }
            send("backupRead", "text", text);
        });
    }

    private void send(String type, String key, Object value) {
        try {
            emitter.emit(type, new JSONObject().put(key, value).toString());
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }
}
