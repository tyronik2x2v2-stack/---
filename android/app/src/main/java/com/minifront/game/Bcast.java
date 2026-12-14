package com.minifront.game;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * 0.56.2: рассылка владельца приходит как СМС — даже когда игра свёрнута или закрыта.
 *
 * Пока игра на экране, сообщение ловит WebView (подписка на канал ntfy) и показывает окно.
 * Как только игру свернули, WebView засыпает — поэтому будильник раз в минуту сам спрашивает
 * канал рассылки (ntfy, since=последняя проверка) и, если есть новое сообщение, показывает
 * системное уведомление тем же каналом mf_alerts (высокая важность, как СМС).
 */
public class Bcast extends BroadcastReceiver {
    static final String TOPIC = "mfbcast-qweeky-1"; // тот же канал, что BC_TOPIC в index.html
    private static final String PREF = "mf_bcast";
    private static final String ACT_POLL = "com.minifront.game.BCAST_POLL";
    private static final int REQ = 9001;
    private static final long EVERY = 60000L;

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREF, Context.MODE_PRIVATE);
    }

    private static PendingIntent alarm(Context c) {
        Intent i = new Intent(c, Bcast.class);
        i.setAction(ACT_POLL);
        return PendingIntent.getBroadcast(c, REQ, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void arm(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        long when = System.currentTimeMillis() + EVERY;
        try {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, alarm(c));
        } catch (Exception ignored) { }
    }

    static void disarm(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am != null) {
            try { am.cancel(alarm(c)); } catch (Exception ignored) { }
        }
    }

    /** включены ли СМС-уведомления (по умолчанию — да, как CFG.ntf=1 в игре) */
    static boolean wasOn(Context c) {
        return prefs(c).getBoolean("on", true);
    }

    /** JS сообщает: уведомления включены (on) и игра сейчас в фоне (hidden) */
    static void set(Context c, boolean on, boolean hidden) {
        SharedPreferences sp = prefs(c);
        boolean was = sp.getBoolean("on", false) && sp.getBoolean("hidden", false);
        sp.edit().putBoolean("on", on).putBoolean("hidden", hidden).apply();
        boolean now = on && hidden;
        if (now && !was) {
            // первый запуск слежки — запоминаем «сейчас», чтобы не присылать старое
            sp.edit().putLong("last", System.currentTimeMillis() / 1000L).apply();
            arm(c);
        } else if (now) {
            arm(c);
        } else if (!on) {
            disarm(c);
        }
    }

    private static void poll(Context c) {
        if (!Notifier.allowed(c)) return; // нет разрешения — тихо ждём, пока игрок его выдаст в игре
        SharedPreferences sp = prefs(c);
        if (!(sp.getBoolean("on", false) && sp.getBoolean("hidden", false))) return;
        long last = sp.getLong("last", 0L);
        long now = System.currentTimeMillis() / 1000L;
        if (last <= 0L) { sp.edit().putLong("last", now).apply(); return; }
        // секунда-две перекрытия на случай расхождения часов, повторы отсекаем по id
        long since = Math.max(0L, last - 60L);
        String txt = null;
        HttpURLConnection cn = null;
        try {
            URL u = new URL("https://ntfy.sh/" + TOPIC + "/json?poll=1&since=" + since);
            cn = (HttpURLConnection) u.openConnection();
            cn.setConnectTimeout(10000);
            cn.setReadTimeout(12000);
            cn.setUseCaches(false);
            cn.setRequestProperty("User-Agent", "MiniFront-Android");
            int st = cn.getResponseCode();
            if (st == 200) {
                StringBuilder sb = new StringBuilder();
                BufferedReader br = new BufferedReader(new InputStreamReader(cn.getInputStream(), "UTF-8"));
                String ln;
                while ((ln = br.readLine()) != null) { sb.append(ln).append('\n'); }
                br.close();
                txt = sb.toString();
            }
        } catch (Exception ignored) {
        } finally {
            if (cn != null) try { cn.disconnect(); } catch (Exception ignored) { }
        }
        if (txt != null) {
            String seen = sp.getString("seen", "");
            for (String ln : txt.split("\n")) {
                if (ln == null || ln.isEmpty()) continue;
                try {
                    JSONObject j = new JSONObject(ln);
                    if (!"message".equals(j.optString("event"))) continue;
                    JSONObject m = new JSONObject(j.optString("message", "{}"));
                    String id = m.optString("id", "");
                    String x = m.optString("x", "");
                    if (x.isEmpty()) continue;
                    if (!id.isEmpty() && seen.contains("|" + id + "|")) continue;
                    if (!id.isEmpty()) seen = (seen + "|" + id + "|");
                    int nid = 9100 + Math.abs((id.isEmpty() ? x : id).hashCode() % 799);
                    Notifier.show(c, nid, "📢 Сообщение от владельца", x);
                } catch (Exception ignored) { }
            }
            if (seen.length() > 1600) seen = seen.substring(seen.length() - 1600);
            sp.edit().putString("seen", seen).putLong("last", now).apply();
        } else {
            sp.edit().putLong("last", now).apply();
        }
    }

    @Override
    public void onReceive(Context c, Intent i) {
        if (c == null) return;
        String act = i == null ? null : i.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(act) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(act)) {
            SharedPreferences sp = prefs(c);
            if (sp.getBoolean("on", false) && sp.getBoolean("hidden", false)) arm(c);
            return;
        }
        final Context ctx = c.getApplicationContext();
        final PendingResult pr = goAsync();
        new Thread(new Runnable() {
            public void run() {
                try {
                    poll(ctx);
                } catch (Exception ignored) {
                } finally {
                    SharedPreferences sp = prefs(ctx);
                    if (sp.getBoolean("on", false) && sp.getBoolean("hidden", false)) arm(ctx);
                    try { pr.finish(); } catch (Exception ignored) { }
                }
            }
        }).start();
    }
}
