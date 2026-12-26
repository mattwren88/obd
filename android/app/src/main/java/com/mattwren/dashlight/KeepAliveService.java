package com.mattwren.dashlight;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.os.IBinder;
import android.os.PowerManager;

/** Keeps the connection (and trip recording) going with the screen off or the app closed. */
public class KeepAliveService extends Service {
    static final String AUTO = "auto";
    private static final String STOP = "stop";
    private static final String CHANNEL = "connection";
    private PowerManager.WakeLock wakeLock;

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? null : intent.getAction();
        Engine engine = Engine.peek();
        show(action == null || engine != null && engine.isConnected()); // first: Android allows only seconds
        if (AUTO.equals(action)) engine = Engine.get(this);
        if (engine == null) {
            stopSelf();
        } else if (AUTO.equals(action)) {
            engine.autoConnect();
        } else if (STOP.equals(action)) {
            engine.emit("stop", "null");
        }
        return START_NOT_STICKY;
    }

    private void show(boolean connected) {
        getSystemService(NotificationManager.class).createNotificationChannel(
                new NotificationChannel(CHANNEL, "Car connection", NotificationManager.IMPORTANCE_LOW));
        PendingIntent open = PendingIntent.getActivity(this, 0,
                new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        PendingIntent stop = PendingIntent.getService(this, 0,
                new Intent(this, KeepAliveService.class).setAction(STOP), PendingIntent.FLAG_IMMUTABLE);
        startForeground(1, new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_status)
                .setContentTitle(connected ? "Connected to your car" : "Connecting to your car")
                .setContentText(connected ? "Trips are recorded while the engine runs." : "Looking for the adapter.")
                .setContentIntent(open)
                .addAction(new Notification.Action.Builder(null, "Disconnect", stop).build())
                .setOngoing(true)
                .build());
        if (wakeLock == null) {
            wakeLock = getSystemService(PowerManager.class)
                    .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "dashlight:connection");
            wakeLock.acquire();
        }
    }

    /** Swiped away in the recent apps list. */
    @Override
    public void onTaskRemoved(Intent intent) {
        Engine engine = Engine.peek();
        if (engine == null) stopSelf();
        else if (!engine.keepsGoing()) engine.destroy();
    }

    @Override
    public void onDestroy() {
        if (wakeLock != null) wakeLock.release();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
