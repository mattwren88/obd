package com.mattwren.dashlight;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.HashSet;
import java.util.Set;

/** Posts maintenance reminders when they fall due, with the app closed or after a restart. */
public class ReminderReceiver extends BroadcastReceiver {
    private static final String CHANNEL = "reminders";
    private static final String LIST = "reminders";
    private static final String SHOWN = "remindersShown";

    /** json: [{ key, title, at }]. Each key is shown once. */
    static void update(Context context, String json) {
        prefs(context).edit().putString(LIST, json).apply();
        run(context);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        run(context);
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("dashlight", Context.MODE_PRIVATE);
    }

    private static void run(Context context) {
        SharedPreferences prefs = prefs(context);
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        Set<String> before = prefs.getStringSet(SHOWN, new HashSet<>());
        Set<String> shown = new HashSet<>();
        long now = System.currentTimeMillis();
        long next = Long.MAX_VALUE;
        try {
            JSONArray list = new JSONArray(prefs.getString(LIST, "[]"));
            for (int i = 0; i < list.length(); i++) {
                JSONObject item = list.getJSONObject(i);
                String key = item.getString("key");
                long at = item.getLong("at");
                if (before.contains(key)) {
                    shown.add(key);
                } else if (at > now) {
                    next = Math.min(next, at);
                } else if (manager.areNotificationsEnabled()) {
                    show(context, manager, key, item.getString("title"));
                    shown.add(key);
                }
            }
        } catch (JSONException e) {
            return;
        }
        // A job that was marked done or deleted takes its notification with it.
        for (String key : before) {
            if (!shown.contains(key)) manager.cancel(key, 2);
        }
        prefs.edit().putStringSet(SHOWN, shown).apply();

        PendingIntent alarm = PendingIntent.getBroadcast(context, 0,
                new Intent(context, ReminderReceiver.class), PendingIntent.FLAG_IMMUTABLE);
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        alarms.cancel(alarm);
        if (next != Long.MAX_VALUE) alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, alarm);
    }

    private static void show(Context context, NotificationManager manager, String key, String title) {
        manager.createNotificationChannel(
                new NotificationChannel(CHANNEL, "Maintenance reminders", NotificationManager.IMPORTANCE_DEFAULT));
        PendingIntent open = PendingIntent.getActivity(context, 0,
                new Intent(context, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        manager.notify(key, 2, new Notification.Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.ic_status)
                .setContentTitle(title)
                .setContentText("Open Upkeep in Dashlight to see it or mark it done.")
                .setContentIntent(open)
                .setAutoCancel(true)
                .build());
    }
}
