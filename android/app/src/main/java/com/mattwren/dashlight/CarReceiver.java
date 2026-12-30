package com.mattwren.dashlight;

import android.bluetooth.BluetoothDevice;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

/** The phone connected to the car's stereo, so the car is on: find the adapter. */
public class CarReceiver extends BroadcastReceiver {
    private static final String KEY = "autoDevice";
    private static final String LAST = "autoLast"; // when it last joined, and whether we could start

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("dashlight", Context.MODE_PRIVATE);
    }

    static void setDevice(Context context, String address) {
        if (address.equals(prefs(context).getString(KEY, ""))) return;
        prefs(context).edit().putString(KEY, address).remove(LAST).apply();
    }

    /** JSON, or "null" if the stereo hasn't joined since it was picked. */
    static String lastJoined(Context context) {
        return prefs(context).getString(LAST, "null");
    }

    static boolean isOn(Context context) {
        return !prefs(context).getString(KEY, "").isEmpty();
    }

    @Override
    @SuppressWarnings("deprecation") // the replacement needs Android 13
    public void onReceive(Context context, Intent intent) {
        if (!BluetoothDevice.ACTION_ACL_CONNECTED.equals(intent.getAction())) return;
        BluetoothDevice device = intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE);
        if (device == null || !device.getAddress().equals(prefs(context).getString(KEY, ""))) return;
        boolean started = false;
        if (Engine.hasBluetoothPermission(context)) {
            try {
                // Android lets an app start this from the background after a Bluetooth event.
                context.startForegroundService(new Intent(context, KeepAliveService.class).setAction(KeepAliveService.AUTO));
                started = true;
            } catch (IllegalStateException | SecurityException e) {
                // Refused. Settings says so, and opening the app still connects.
            }
        }
        prefs(context).edit().putString(LAST, "{\"t\":" + System.currentTimeMillis() + ",\"started\":" + started + "}").apply();
    }
}
