package com.mattwren.dashlight;

import android.Manifest;
import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.MutableContextWrapper;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.util.Map;

/**
 * Runs the bundled interface and the adapter connection. It outlives the screen,
 * so a trip can start and finish without MainActivity ever opening. Main thread only.
 */
@SuppressLint({"MissingPermission", "StaticFieldLeak"}) // guarded by hasBluetoothPermission(); holds the app context
class Engine {
    private static final String ORIGIN = "https://dashlight.local/";
    private static final long GRACE = 20000; // lets the page save and back up before stopping
    private static final Map<String, String> TYPES = Map.of(
            "html", "text/html", "js", "text/javascript", "css", "text/css",
            "svg", "image/svg+xml", "png", "image/png", "woff2", "font/woff2",
            "webmanifest", "application/manifest+json");

    private static Engine current;

    private final Context app;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final MutableContextWrapper context;
    private final Runnable finish = this::finishNow;
    final WebView web;
    final Backup backup;
    private MainActivity activity;
    private BluetoothLink link;
    private boolean ready;
    private boolean destroyed;
    private boolean active; // the page is connected to a car, or the demo
    private boolean waiting; // trying to connect by itself
    private boolean autoPending;
    private boolean dark;
    private int ground;
    private boolean lightStatusIcons;
    private volatile boolean night;
    private volatile String insets = "{\"top\":0,\"bottom\":0}";

    static Engine get(Context context) {
        if (current == null) current = new Engine(context.getApplicationContext());
        return current;
    }

    /** null when nothing is running. */
    static Engine peek() {
        return current;
    }

    @SuppressLint("SetJavaScriptEnabled")
    private Engine(Context app) {
        this.app = app;
        night = isNight(app.getResources().getConfiguration());
        backup = new Backup(app, this::emit);
        // Pickers inside the page need the activity, which comes and goes.
        context = new MutableContextWrapper(app);
        web = new WebView(context);
        web.setBackgroundColor(app.getColor(R.color.ground));
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
        web.setWebViewClient(new Client());
        web.addJavascriptInterface(new Bridge(), "DashlightNative");
        web.loadUrl(ORIGIN + "index.html");
    }

    void attach(MainActivity next) {
        activity = next;
        context.setBaseContext(next);
        main.removeCallbacks(finish);
        ViewGroup parent = (ViewGroup) web.getParent();
        if (parent != null) parent.removeView(web);
        setNight(next.getResources().getConfiguration());
        next.keepScreenOn(active);
        if (ready) next.paintBars(ground, dark, lightStatusIcons);
    }

    /** The screen is gone. Carries on only for an automatic connection. */
    void detach(MainActivity old) {
        if (activity != old) return;
        activity = null;
        ViewGroup parent = (ViewGroup) web.getParent();
        if (parent != null) parent.removeView(web);
        context.setBaseContext(app);
        if (!keepsGoing()) destroy();
    }

    boolean keepsGoing() {
        return (link != null || waiting) && CarReceiver.isOn(app);
    }

    void destroy() {
        if (destroyed) return;
        destroyed = true;
        if (current == this) current = null;
        main.removeCallbacks(finish);
        if (link != null) link.close();
        link = null;
        app.stopService(new Intent(app, KeepAliveService.class));
        ViewGroup parent = (ViewGroup) web.getParent();
        if (parent != null) parent.removeView(web);
        web.destroy();
    }

    void autoConnect() {
        waiting = true;
        main.removeCallbacks(finish);
        if (ready) emit("auto", "null");
        else autoPending = true;
    }

    void opened() {
        if (ready) emit("opened", "null");
    }

    boolean isConnected() {
        return active;
    }

    void setInsets(String json) {
        insets = json;
        emit("insets", json);
    }

    void setNight(Configuration config) {
        night = isNight(config);
        emit("night", String.valueOf(night));
    }

    private static boolean isNight(Configuration config) {
        return (config.uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }

    /** payload must already be valid JSON. */
    void emit(String type, String payload) {
        main.post(() -> {
            if (destroyed) return;
            web.evaluateJavascript("window.onNative&&window.onNative('" + type + "'," + payload + ")", null);
        });
    }

    private void startKeepAlive() {
        try {
            app.startService(new Intent(app, KeepAliveService.class));
        } catch (IllegalStateException e) {
            // Connected while in the background; it still works while the app is open.
        }
    }

    private void closeLink() {
        if (link != null) link.close();
        link = null;
        if (!waiting) finishSoon();
    }

    private void finishSoon() {
        main.removeCallbacks(finish);
        if (activity != null) finishNow();
        else main.postDelayed(finish, GRACE);
    }

    private void finishNow() {
        if (link != null || waiting || (active && activity == null)) return;
        if (activity == null) destroy();
        else app.stopService(new Intent(app, KeepAliveService.class));
    }

    // Bluetooth access: permission first, then the radio, then the list of paired devices.

    static boolean hasBluetoothPermission(Context context) {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.S
                || context.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED;
    }

    private BluetoothAdapter adapter() {
        return app.getSystemService(BluetoothManager.class).getAdapter();
    }

    void findDevices() {
        if (adapter() == null) {
            sendDevices("missing");
        } else if (!hasBluetoothPermission(app)) {
            if (activity != null) activity.askForBluetooth();
            else sendDevices("denied");
        } else if (!adapter().isEnabled()) {
            if (activity != null) activity.askToTurnOnBluetooth();
            else sendDevices("off");
        } else {
            sendDevices("ok");
        }
    }

    void sendDevices(String state) {
        try {
            JSONArray devices = new JSONArray();
            if (state.equals("ok")) {
                for (BluetoothDevice device : adapter().getBondedDevices()) {
                    String name = device.getName();
                    devices.put(new JSONObject().put("address", device.getAddress())
                            .put("name", name == null ? device.getAddress() : name));
                }
            }
            emit("devices", new JSONObject().put("state", state).put("devices", devices).toString());
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    private void startForResult(Intent intent, int request) {
        if (activity != null) activity.startForResult(intent, request);
    }

    private void openOutside(Intent intent) {
        if (activity != null) activity.openOutside(intent);
    }

    private void connect(int id, String address) {
        if (link != null) link.close();
        link = null;
        main.removeCallbacks(finish);
        if (!hasBluetoothPermission(app) || adapter() == null) {
            emit("closed", String.valueOf(id));
            return;
        }
        link = new BluetoothLink(adapter().getRemoteDevice(address), new BluetoothLink.Listener() {
            @Override
            public void onOpen() {
                emit("open", String.valueOf(id));
            }

            @Override
            public void onNote(String text) {
                emit("note", JSONObject.quote(text));
            }

            @Override
            public void onData(String text) {
                emit("data", "[" + id + "," + JSONObject.quote(text) + "]");
            }

            @Override
            public void onLost() {
                emit("closed", String.valueOf(id));
            }
        });
    }

    /** Called from the page on a background thread. */
    private class Bridge {
        @JavascriptInterface
        public boolean isNight() {
            return night;
        }

        @JavascriptInterface
        public String insets() {
            return insets;
        }

        @JavascriptInterface
        public void findDevices() {
            main.post(Engine.this::findDevices);
        }

        @JavascriptInterface
        public void connect(int id, String address) {
            main.post(() -> Engine.this.connect(id, address));
        }

        @JavascriptInterface
        public void write(String text) {
            main.post(() -> {
                if (link != null) link.write(text);
            });
        }

        @JavascriptInterface
        public void close() {
            main.post(Engine.this::closeLink);
        }

        @JavascriptInterface
        public void setActive(boolean on) {
            main.post(() -> {
                active = on;
                if (activity != null) activity.keepScreenOn(on);
                if (on) main.removeCallbacks(finish);
                else if (link == null && !waiting) finishSoon();
                if (on && link != null) startKeepAlive();
            });
        }

        /** The address of the device whose connection means "the car is on", or "" for none. */
        @JavascriptInterface
        public void setAuto(String address) {
            CarReceiver.setDevice(app, address);
        }

        @JavascriptInterface
        public String autoStatus() {
            return CarReceiver.lastJoined(app);
        }

        /** Between automatic tries: keep the service up while there's no connection. */
        @JavascriptInterface
        public void autoHold() {
            main.post(() -> {
                waiting = true;
                main.removeCallbacks(finish);
            });
        }

        @JavascriptInterface
        public void autoDone() {
            main.post(() -> {
                waiting = false;
                if (link == null) finishSoon();
            });
        }

        @JavascriptInterface
        public void copy(String text) {
            main.post(() -> app.getSystemService(ClipboardManager.class)
                    .setPrimaryClip(ClipData.newPlainText("Dashlight log", text)));
        }

        @JavascriptInterface
        public void allowNotifications() {
            main.post(() -> {
                if (activity != null) activity.allowNotifications();
            });
        }

        @JavascriptInterface
        public void setReminders(String json) {
            main.post(() -> ReminderReceiver.update(app, json));
        }

        @JavascriptInterface
        public void chooseBackup(String name) {
            main.post(() -> startForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("application/json")
                    .putExtra(Intent.EXTRA_TITLE, name), MainActivity.REQUEST_BACKUP_PLACE));
        }

        @JavascriptInterface
        public void openBackup() {
            // Any type: cloud apps don't all label the file as JSON.
            main.post(() -> startForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("*/*"), MainActivity.REQUEST_BACKUP_OPEN));
        }

        @JavascriptInterface
        public void writeBackup(String text) {
            backup.write(text);
        }

        @JavascriptInterface
        public void adoptBackup() {
            main.post(() -> backup.adopt());
        }

        @JavascriptInterface
        public void stopBackup() {
            main.post(() -> backup.stop());
        }

        @JavascriptInterface
        public void bluetoothSettings() {
            main.post(() -> openOutside(new Intent(Settings.ACTION_BLUETOOTH_SETTINGS)));
        }

        @JavascriptInterface
        public void saveFile(String name, String text) {
            main.post(() -> {
                if (activity != null) activity.saveFile(name, text);
            });
        }

        @JavascriptInterface
        public void setNight(boolean darkPage, boolean lightIcons, String color) {
            main.post(() -> {
                dark = darkPage;
                lightStatusIcons = lightIcons;
                ground = Color.parseColor(color);
                web.setBackgroundColor(ground);
                if (activity != null) activity.paintBars(ground, dark, lightStatusIcons);
            });
        }
    }

    /** Serves the interface from inside the app and sends web links to the browser. */
    private class Client extends WebViewClient {
        @Override
        public void onPageFinished(WebView view, String url) {
            ready = true;
            if (autoPending) emit("auto", "null");
            autoPending = false;
            if (activity != null) emit("opened", "null");
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            String path = uri.getPath();
            if (uri.toString().startsWith(ORIGIN) && path != null) {
                String type = TYPES.get(path.substring(path.lastIndexOf('.') + 1));
                try {
                    return new WebResourceResponse(type, type != null && type.startsWith("text/") ? "utf-8" : null,
                            app.getAssets().open("www" + path));
                } catch (IOException e) {
                    // falls through to not found
                }
            }
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, null);
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (request.getUrl().toString().startsWith(ORIGIN)) return false;
            openOutside(new Intent(Intent.ACTION_VIEW, request.getUrl()));
            return true;
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            // Android reclaimed the page. Saved history is unaffected.
            MainActivity shown = activity;
            destroy();
            if (shown != null) shown.recreate();
            return true;
        }
    }
}
