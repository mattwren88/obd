package com.mattwren.dashlight;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/** The screen: shows the engine's page and asks the user for permissions and files. */
public class MainActivity extends Activity {
    static final int REQUEST_BACKUP_PLACE = 4;
    static final int REQUEST_BACKUP_OPEN = 5;
    private static final int REQUEST_PERMISSION = 1;
    private static final int REQUEST_ENABLE = 2;
    private static final int REQUEST_SAVE = 3;
    private static final int REQUEST_NOTIFY = 6;
    private static final long AWAY = 60000; // shorter absences are pickers and dialogs

    private Engine engine;
    private FrameLayout root;
    private String pendingFile;
    private long stoppedAt;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        engine = Engine.get(this);
        engine.attach(this);
        root = new FrameLayout(this);
        root.addView(engine.web);
        root.setOnApplyWindowInsetsListener((v, all) -> applyInsets(all));
        setContentView(root);
        engine.opened();
    }

    @Override
    protected void onStart() {
        super.onStart();
        if (stoppedAt != 0 && SystemClock.elapsedRealtime() - stoppedAt > AWAY) engine.opened();
        stoppedAt = 0;
    }

    @Override
    protected void onStop() {
        super.onStop();
        stoppedAt = SystemClock.elapsedRealtime();
    }

    @SuppressWarnings("deprecation") // the replacements need Android 11
    private WindowInsets applyInsets(WindowInsets all) {
        float density = getResources().getDisplayMetrics().density;
        int bottom = all.getSystemWindowInsetBottom();
        boolean keyboard = bottom > 120 * density; // taller than any navigation bar
        root.setPadding(all.getSystemWindowInsetLeft(), 0, all.getSystemWindowInsetRight(), keyboard ? bottom : 0);
        engine.setInsets("{\"top\":" + all.getSystemWindowInsetTop() / density
                + ",\"bottom\":" + (keyboard ? 0 : bottom) / density + "}");
        return all.consumeSystemWindowInsets();
    }

    @Override
    public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);
        engine.setNight(config);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        engine.web.evaluateJavascript("!!(window.onNativeBack&&window.onNativeBack())", handled -> {
            if (!"true".equals(handled)) moveTaskToBack(true); // keep any connection alive
        });
    }

    @Override
    protected void onDestroy() {
        engine.detach(this);
        super.onDestroy();
    }

    void keepScreenOn(boolean on) {
        if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    @SuppressWarnings("deprecation") // the replacements need Android 11
    void paintBars(boolean dark, boolean lightStatusIcons) {
        if (root != null) root.setBackgroundColor(dark ? 0xff101917 : 0xffe8ede7);
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | (lightStatusIcons ? 0 : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR)
                | (dark ? 0 : View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR));
    }

    void askForBluetooth() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return; // granted at install
        List<String> wanted = new ArrayList<>();
        wanted.add(Manifest.permission.BLUETOOTH_CONNECT);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) wanted.add(Manifest.permission.POST_NOTIFICATIONS);
        requestPermissions(wanted.toArray(new String[0]), REQUEST_PERMISSION);
    }

    void allowNotifications() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, REQUEST_NOTIFY);
        }
    }

    @SuppressLint("MissingPermission") // the engine checks first
    void askToTurnOnBluetooth() {
        startForResult(new Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE), REQUEST_ENABLE);
    }

    @SuppressWarnings("deprecation")
    void startForResult(Intent intent, int request) {
        startActivityForResult(intent, request);
    }

    void saveFile(String name, String text) {
        pendingFile = text;
        startForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType("text/csv")
                .putExtra(Intent.EXTRA_TITLE, name), REQUEST_SAVE);
    }

    @Override
    public void onRequestPermissionsResult(int request, String[] permissions, int[] results) {
        if (request != REQUEST_PERMISSION) return;
        if (Engine.hasBluetoothPermission(this)) engine.findDevices();
        else engine.sendDevices("denied");
    }

    @Override
    @SuppressWarnings("deprecation")
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == REQUEST_ENABLE) {
            engine.sendDevices(result == RESULT_OK ? "ok" : "off");
        } else if (request == REQUEST_BACKUP_PLACE && result == RESULT_OK && data != null) {
            engine.backup.use(data.getData());
        } else if (request == REQUEST_BACKUP_OPEN && result == RESULT_OK && data != null) {
            engine.backup.read(data.getData());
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

    void openOutside(Intent intent) {
        try {
            startActivity(intent);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "No app can open that", Toast.LENGTH_LONG).show();
        }
    }
}
