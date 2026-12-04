package com.minifront.game;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

import org.json.JSONObject;

import java.util.Map;

/**
 * 0.27.3 / 0.28.9: системные уведомления «как в других приложениях» — «Твой боец тебя дождался»,
 * ежедневная награда, чёрный рынок, сбросы снабжения, заявки в друзья и приглашения в рейд.
 * Использует setAndAllowWhileIdle (работает даже в Doze без спецразрешения SCHEDULE_EXACT_ALARM)
 * и сохраняет расписание в SharedPreferences для восстановления после перезагрузки.
 */
public class Notifier extends BroadcastReceiver {
    static final String CH = "mf_alerts"; // высокая важность: всплывает сверху, со звуком и вибрацией — как СМС
    private static final String PREF = "mf_alarms";

    static void channel(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null || nm.getNotificationChannel(CH) != null) return;
        NotificationChannel ch = new NotificationChannel(CH, "Мини-Фронт", NotificationManager.IMPORTANCE_HIGH);
        ch.enableVibration(true);
        ch.setVibrationPattern(new long[]{0L, 180L, 90L, 180L});
        ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        ch.setDescription("СМС от бойца, награды, друзья и события рейда");
        nm.createNotificationChannel(ch);
    }

    static boolean allowed(Context c) {
        if (Build.VERSION.SDK_INT >= 33
                && c.checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) {
            return false;
        }
        if (Build.VERSION.SDK_INT >= 24) {
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null && !nm.areNotificationsEnabled()) return false;
        }
        return true;
    }

    static void show(Context c, int id, String title, String body) {
        if (!allowed(c)) return;
        channel(c);
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        Intent open = new Intent(c, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(c, id, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, CH) : new Notification.Builder(c);
        String t = title == null ? "" : title, x = body == null ? "" : body;
        b.setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(t)
                .setContentText(x)
                .setStyle(new Notification.BigTextStyle().bigText(x))
                .setAutoCancel(true)
                .setDefaults(Notification.DEFAULT_ALL)
                .setPriority(Notification.PRIORITY_HIGH)
                .setContentIntent(pi);
        if (Build.VERSION.SDK_INT >= 21) {
            b.setVisibility(Notification.VISIBILITY_PUBLIC);
            b.setCategory(Notification.CATEGORY_MESSAGE);
        }
        nm.notify(id, b.build());
    }

    private static PendingIntent alarm(Context c, int id, String title, String body) {
        Intent i = new Intent(c, Notifier.class);
        i.putExtra("id", id);
        i.putExtra("t", title == null ? "" : title);
        i.putExtra("b", body == null ? "" : body);
        return PendingIntent.getBroadcast(c, id, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void arm(Context c, int id, long at, String title, String body) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        long when = Math.max(at, System.currentTimeMillis() + 1000L);
        PendingIntent pi = alarm(c, id, title, body);
        if (Build.VERSION.SDK_INT >= 23) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, pi);
        } else {
            am.set(AlarmManager.RTC_WAKEUP, when, pi);
        }
    }

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREF, Context.MODE_PRIVATE);
    }

    /** то же id заменяет прежнее напоминание и сохраняется на случай перезагрузки */
    static void schedule(Context c, int id, long at, String title, String body) {
        long when = Math.max(at, System.currentTimeMillis() + 1000L);
        String t = title == null ? "" : title;
        String b = body == null ? "" : body;
        try {
            JSONObject o = new JSONObject();
            o.put("at", when);
            o.put("t", t);
            o.put("b", b);
            prefs(c).edit().putString(String.valueOf(id), o.toString()).apply();
        } catch (Exception ignored) { }
        arm(c, id, when, t, b);
    }

    static void cancel(Context c, int id) {
        try { prefs(c).edit().remove(String.valueOf(id)).apply(); } catch (Exception ignored) { }
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am != null) am.cancel(alarm(c, id, "", ""));
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(id);
    }

    private static void restoreAll(Context c) {
        SharedPreferences sp = prefs(c);
        Map<String, ?> all = sp.getAll();
        if (all == null || all.isEmpty()) return;
        long now = System.currentTimeMillis();
        SharedPreferences.Editor ed = sp.edit();
        boolean dirty = false;
        for (Map.Entry<String, ?> e : all.entrySet()) {
            try {
                int id = Integer.parseInt(e.getKey());
                JSONObject o = new JSONObject(String.valueOf(e.getValue()));
                long at = o.optLong("at", 0L);
                if (at <= now - 300000L) {
                    ed.remove(e.getKey());
                    dirty = true;
                    continue;
                }
                arm(c, id, Math.max(at, now + 2000L), o.optString("t", ""), o.optString("b", ""));
            } catch (Exception ex) {
                ed.remove(e.getKey());
                dirty = true;
            }
        }
        if (dirty) ed.apply();
    }

    @Override
    public void onReceive(Context c, Intent i) {
        if (i == null) return;
        String act = i.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(act) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(act)) {
            restoreAll(c);
            return;
        }
        int id = i.getIntExtra("id", 1);
        try { prefs(c).edit().remove(String.valueOf(id)).apply(); } catch (Exception ignored) { }
        show(c, id, i.getStringExtra("t"), i.getStringExtra("b"));
    }
}
