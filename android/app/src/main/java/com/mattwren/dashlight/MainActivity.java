package com.mattwren.dashlight;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** Shows the bundled interface and gives it Bluetooth, files and screen control. */
@SuppressLint("MissingPermission") // hasBluetoothPermission() guards every use
public class MainActivity extends Activity {
    private static final String ORIGIN = "https://dashlight.local/";
    private static final int REQUEST_PERMISSION = 1;
    private static final int REQUEST_ENABLE = 2;
    private static final int REQUEST_SAVE = 3;
    private static final int REQUEST_BACKUP_PLACE = 4;
    private static final int REQUEST_BACKUP_OPEN = 5;
    private static final int REQUEST_NOTIFY = 6;
    private static final Map<String, String> TYPES = Map.of(
            "html", "text/html", "js", "text/javascript", "css", "text/css",
            "svg", "image/svg+xml", "png", "image/png", "woff2", "font/woff2",
            "webmanifest", "application/manifest+json");

    private WebView web;
    private FrameLayout root;
    private BluetoothLink link;
    private Backup backup;
    private String pendingFile;
    private volatile boolean night;
    private volatile String insets = "{\"top\":0,\"bottom\":0}";

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        night = isNight(getResources().getConfiguration());
        backup = new Backup(this, this::emit);
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.ground));
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
        web.setWebViewClient(new Client());
        web.addJavascriptInterface(new Bridge(), "DashlightNative");

        root = new FrameLayout(this);
        root.addView(web);
        root.setOnApplyWindowInsetsListener((v, all) -> applyInsets(all));
        setContentView(root);
        web.loadUrl(ORIGIN + "index.html");
    }

    @SuppressWarnings("deprecation") // the replacements need Android 11
    private WindowInsets applyInsets(WindowInsets all) {
        float density = getResources().getDisplayMetrics().density;
        int bottom = all.getSystemWindowInsetBottom();
        boolean keyboard = bottom > 120 * density; // taller than any navigation bar
        root.setPadding(all.getSystemWindowInsetLeft(), 0, all.getSystemWindowInsetRight(), keyboard ? bottom : 0);
        insets = "{\"top\":" + all.getSystemWindowInsetTop() / density
                + ",\"bottom\":" + (keyboard ? 0 : bottom) / density + "}";
        emit("insets", insets);
        return all.consumeSystemWindowInsets();
    }

    private static boolean isNight(Configuration config) {
        return (config.uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }

    @Override
    public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);
        night = isNight(config);
        emit("night", String.valueOf(night));
    }

    /** payload must already be valid JSON. */
    private void emit(String type, String payload) {
        runOnUiThread(() -> {
            if (web != null) {
                web.evaluateJavascript("window.onNative&&window.onNative('" + type + "'," + payload + ")", null);
            }
        });
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        web.evaluateJavascript("!!(window.onNativeBack&&window.onNativeBack())", handled -> {
            if (!"true".equals(handled)) moveTaskToBack(true); // keep any connection alive
        });
    }

    @Override
    protected void onDestroy() {
        closeLink();
        web.destroy();
        web = null;
        super.onDestroy();
    }

    private void closeLink() {
        if (link != null) link.close();
        link = null;
        stopService(new Intent(this, KeepAliveService.class));
    }

    // Bluetooth access: permission first, then the radio, then the list of paired devices.

    private boolean hasBluetoothPermission() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.S
                || checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED;
    }

    private BluetoothAdapter adapter() {
        return getSystemService(BluetoothManager.class).getAdapter();
    }

    @SuppressWarnings("deprecation")
    private void findDevices() {
        if (adapter() == null) {
            sendDevices("missing");
        } else if (!hasBluetoothPermission()) {
            List<String> wanted = new ArrayList<>();
            wanted.add(Manifest.permission.BLUETOOTH_CONNECT);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) wanted.add(Manifest.permission.POST_NOTIFICATIONS);
            requestPermissions(wanted.toArray(new String[0]), REQUEST_PERMISSION);
        } else if (!adapter().isEnabled()) {
            startActivityForResult(new Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE), REQUEST_ENABLE);
        } else {
            sendDevices("ok");
        }
    }

    private void sendDevices(String state) {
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

    @Override
    public void onRequestPermissionsResult(int request, String[] permissions, int[] results) {
        if (request != REQUEST_PERMISSION) return;
        if (hasBluetoothPermission()) findDevices();
        else sendDevices("denied");
    }

    @Override
    @SuppressWarnings("deprecation")
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == REQUEST_ENABLE) {
            sendDevices(result == RESULT_OK ? "ok" : "off");
        } else if (request == REQUEST_BACKUP_PLACE && result == RESULT_OK && data != null) {
            backup.use(data.getData());
        } else if (request == REQUEST_BACKUP_OPEN && result == RESULT_OK && data != null) {
            backup.read(data.getData());
        } else if (request == REQUEST_SAVE) {
            String text = pendingFile;
            pendingFile = null;
            if (result == RESULT_OK && data != null && data.getData() != null && text != null) save(data.getData(), text);
        }
    }

    private void save(Uri uri, String text) {
        try (OutputStream out = getContentResolver().openOutputStream(uri)) {
            out.write(text.getBytes(StandardCharsets.UTF_8));
            Toast.makeText(this, "Saved", Toast.LENGTH_SHORT).show();
        } catch (IOException | RuntimeException e) {
            Toast.makeText(this, "Couldn’t save the file", Toast.LENGTH_LONG).show();
        }
    }

    private void open(Intent intent) {
        try {
            startActivity(intent);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "No app can open that", Toast.LENGTH_LONG).show();
        }
    }

    private void connect(int id, String address) {
        closeLink();
        if (!hasBluetoothPermission() || adapter() == null) {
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
            runOnUiThread(MainActivity.this::findDevices);
        }

        @JavascriptInterface
        public void connect(int id, String address) {
            runOnUiThread(() -> MainActivity.this.connect(id, address));
        }

        @JavascriptInterface
        public void write(String text) {
            runOnUiThread(() -> {
                if (link != null) link.write(text);
            });
        }

        @JavascriptInterface
        public void close() {
            runOnUiThread(MainActivity.this::closeLink);
        }

        @JavascriptInterface
        public void setActive(boolean active) {
            runOnUiThread(() -> {
                if (active) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                if (active && link != null) {
                    try {
                        startService(new Intent(MainActivity.this, KeepAliveService.class));
                    } catch (IllegalStateException e) {
                        // Connected while in the background; it still works while the app is open.
                    }
                }
            });
        }

        @JavascriptInterface
        public void copy(String text) {
            runOnUiThread(() -> getSystemService(ClipboardManager.class)
                    .setPrimaryClip(ClipData.newPlainText("Dashlight log", text)));
        }

        @JavascriptInterface
        public void allowNotifications() {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                        && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, REQUEST_NOTIFY);
                }
            });
        }

        @JavascriptInterface
        public void setReminders(String json) {
            runOnUiThread(() -> ReminderReceiver.update(MainActivity.this, json));
        }

        @JavascriptInterface
        @SuppressWarnings("deprecation")
        public void chooseBackup(String name) {
            runOnUiThread(() -> startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("application/json")
                    .putExtra(Intent.EXTRA_TITLE, name), REQUEST_BACKUP_PLACE));
        }

        @JavascriptInterface
        @SuppressWarnings("deprecation")
        public void openBackup() {
            // Any type: cloud apps don't all label the file as JSON.
            runOnUiThread(() -> startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("*/*"), REQUEST_BACKUP_OPEN));
        }

        @JavascriptInterface
        public void writeBackup(String text) {
            backup.write(text);
        }

        @JavascriptInterface
        public void adoptBackup() {
            runOnUiThread(() -> backup.adopt());
        }

        @JavascriptInterface
        public void stopBackup() {
            runOnUiThread(() -> backup.stop());
        }

        @JavascriptInterface
        public void bluetoothSettings() {
            runOnUiThread(() -> open(new Intent(Settings.ACTION_BLUETOOTH_SETTINGS)));
        }

        @JavascriptInterface
        @SuppressWarnings("deprecation")
        public void saveFile(String name, String text) {
            runOnUiThread(() -> {
                pendingFile = text;
                startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("text/csv")
                        .putExtra(Intent.EXTRA_TITLE, name), REQUEST_SAVE);
            });
        }

        @JavascriptInterface
        @SuppressWarnings("deprecation")
        public void setNight(boolean dark, boolean lightStatusIcons) {
            runOnUiThread(() -> {
                int color = dark ? 0xff101917 : 0xffe8ede7;
                root.setBackgroundColor(color);
                web.setBackgroundColor(color);
                getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | (lightStatusIcons ? 0 : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR)
                        | (dark ? 0 : View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR));
            });
        }
    }

    /** Serves the interface from inside the app and sends web links to the browser. */
    private class Client extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            String path = uri.getPath();
            if (uri.toString().startsWith(ORIGIN) && path != null) {
                String type = TYPES.get(path.substring(path.lastIndexOf('.') + 1));
                try {
                    return new WebResourceResponse(type, type != null && type.startsWith("text/") ? "utf-8" : null,
                            getAssets().open("www" + path));
                } catch (IOException e) {
                    // falls through to not found
                }
            }
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, null);
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (request.getUrl().toString().startsWith(ORIGIN)) return false;
            open(new Intent(Intent.ACTION_VIEW, request.getUrl()));
            return true;
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            closeLink();
            root.removeAllViews();
            recreate(); // Android reclaimed the page; saved history is unaffected
            return true;
        }
    }
}
