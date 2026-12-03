package com.minifront.game;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;

/**
 * 0.27.3: уведомления «как в других приложениях» — «боец готов к бою», ежедневная награда,
 * заявки в друзья и приглашения в рейд. Отложенные напоминания ставятся через AlarmManager
 * (неточный будильник — особого разрешения не нужно), срабатывают, даже если игра закрыта.
 */
public class Notifier extends BroadcastReceiver {
    static final String CH = "mf_alerts"; // высокая важность: всплывает сверху, со звуком — как СМС

    static void channel(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null || nm.getNotificationChannel(CH) != null) return;
        NotificationChannel ch = new NotificationChannel(CH, "Мини-Фронт", NotificationManager.IMPORTANCE_HIGH);
        ch.enableVibration(true);
        ch.setDescription("Бой, друзья, награды и обновления");
        nm.createNotificationChannel(ch);
    }

    static boolean allowed(Context c) {
        if (Build.VERSION.SDK_INT >= 33
                && c.checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) return false;
        return true;
    }

    static void show(Context c, int id, String title, String body) {
        if (!allowed(c)) return;
        channel(c);
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        Intent open = new Intent(c, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(c, id, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, CH) : new Notification.Builder(c);
        String t = title == null ? "" : title, x = body == null ? "" : body;
        b.setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(t)
                .setContentText(x)
                .setStyle(new Notification.BigTextStyle().bigText(x))
                .setAutoCancel(true)
                .setDefaults(Notification.DEFAULT_SOUND | Notification.DEFAULT_LIGHTS)
                .setPriority(Notification.PRIORITY_HIGH)
                .setContentIntent(pi);
        nm.notify(id, b.build());
    }

    private static PendingIntent alarm(Context c, int id, String title, String body) {
        Intent i = new Intent(c, Notifier.class);
        i.putExtra("id", id);
        i.putExtra("t", title == null ? "" : title);
        i.putExtra("b", body == null ? "" : body);
        return PendingIntent.getBroadcast(c, id, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** то же id заменяет прежнее напоминание */
    static void schedule(Context c, int id, long at, String title, String body) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        am.set(AlarmManager.RTC_WAKEUP, Math.max(at, System.currentTimeMillis() + 1000), alarm(c, id, title, body));
    }

    static void cancel(Context c, int id) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am != null) am.cancel(alarm(c, id, "", ""));
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(id);
    }

    @Override
    public void onReceive(Context c, Intent i) {
        show(c, i.getIntExtra("id", 1), i.getStringExtra("t"), i.getStringExtra("b"));
    }
}
