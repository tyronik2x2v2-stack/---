package com.minifront.game;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Обновление игры из приложения: скачивает APK с GitHub и сразу открывает системную установку.
 * Прогресс отдаётся в игру через window.__updPct(p) / window.mfUpdProgress(p).
 */
public class Updater {
    private final Activity act;
    private final WebView web;

    Updater(Activity a, WebView w) { act = a; web = w; }

    private void js(final String code) {
        new Handler(Looper.getMainLooper()).post(new Runnable() {
            public void run() { if (web != null) web.evaluateJavascript(code, null); }
        });
    }

    private void pct(int p) { js("(function(){try{if(window.mfUpdProgress)window.mfUpdProgress(" + p + ")}catch(e){}})()"); }

    @JavascriptInterface
    public void install(final String url, final String cbId) {
        installMany(url, cbId);
    }

    /**
     * 0.22.2: пробуем несколько адресов по очереди (прямая ссылка релиза, тот же файл с другим именем,
     * страница релиза). Раньше при первой неудаче игрок видел только «сервер ответил 404».
     */
    @JavascriptInterface
    public void installMany(final String urls, final String cbId) {
        // На Android 8+ система сама не даёт ставить APK из чужого источника:
        // отправляем игрока включить «Установка неизвестных приложений» для нашего приложения.
        if (Build.VERSION.SDK_INT >= 26 && !act.getPackageManager().canRequestPackageInstalls()) {
            js("(function(){try{alert('Разреши установку: Настройки → Приложения → Мини-Фронт → Установка неизвестных приложений. Потом нажми «Обновить» ещё раз.')}catch(e){}})()");
            try {
                Intent i = new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + act.getPackageName()));
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                act.startActivity(i);
            } catch (Exception ignored) { }
            return;
        }
        final String[] list = splitUrls(urls);
        new Thread(new Runnable() {
            public void run() {
                File dir = act.getExternalFilesDir(null);
                if (dir == null) dir = act.getFilesDir();
                File apk = new File(dir, "MiniFront-update.apk");
                String last = "нет адреса для скачивания";
                for (int i = 0; i < list.length; i++) {
                    String u = list[i];
                    HttpURLConnection c = null;
                    InputStream in = null;
                    FileOutputStream out = null;
                    try {
                        if (apk.exists() && !apk.delete()) throw new Exception("не смог перезаписать файл");
                        c = (HttpURLConnection) new URL(u).openConnection();
                        c.setInstanceFollowRedirects(true);
                        c.setConnectTimeout(15000);
                        c.setReadTimeout(30000);
                        c.setRequestProperty("User-Agent", "MiniFront-Android");
                        c.setRequestProperty("Accept", "*/*");
                        c.connect();
                        int code = c.getResponseCode();
                        if (code != 200) throw new Exception("сервер ответил " + code);
                        long total = c.getContentLengthLong();
                        in = c.getInputStream();
                        out = new FileOutputStream(apk);
                        byte[] buf = new byte[16384];
                        int n, done = 0, lastP = -1;
                        while ((n = in.read(buf)) > 0) {
                            out.write(buf, 0, n);
                            done += n;
                            if (total > 0) {
                                int p = (int) (done * 100L / total);
                                if (p != lastP) { lastP = p; pct(p); }
                            }
                        }
                        out.flush();
                        long size = apk.length();
                        if (size < 100000) throw new Exception("файл слишком маленький (" + size + " байт)");
                        // 0.22.2: обрезанная загрузка раньше проходила проверку и установка падала непонятно
                        if (total > 0 && size != total) throw new Exception("загрузка оборвалась на " + size + " из " + total + " байт");
                        pct(100);
                        Uri uri;
                        try {
                            uri = androidx.core.content.FileProvider.getUriForFile(act, act.getPackageName() + ".files", apk);
                        } catch (Throwable t) {
                            uri = Uri.fromFile(apk);
                        }
                        openInstaller(uri);
                        return;
                    } catch (Exception e) {
                        last = String.valueOf(e.getMessage());
                        if (i == list.length - 1) break;
                    } finally {
                        if (out != null) try { out.close(); } catch (Exception ignored) { }
                        if (in != null) try { in.close(); } catch (Exception ignored) { }
                        if (c != null) try { c.disconnect(); } catch (Exception ignored) { }
                    }
                }
                js("(function(){try{alert('Не удалось скачать обновление: " + esc(last) + "')}catch(x){}})()");
            }
        }).start();
    }

    private void openInstaller(final Uri uri) {
        new Handler(Looper.getMainLooper()).post(new Runnable() {
            public void run() {
                try {
                    Intent i = new Intent(Intent.ACTION_VIEW);
                    i.setDataAndType(uri, "application/vnd.android.package-archive");
                    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    act.startActivity(i);
                } catch (Exception e) {
                    js("(function(){try{alert('Не смог открыть установку: " + esc(String.valueOf(e.getMessage())) + ". Файл лежит в Android/data/" + act.getPackageName() + "/files')}catch(x){}})()");
                }
            }
        });
    }

    /** "'адрес1\nадрес2'" -> массив адресов (пустые и повторы выкидываем) */
    private static String[] splitUrls(String raw) {
        java.util.ArrayList<String> out = new java.util.ArrayList<>();
        if (raw != null) {
            for (String p : raw.split("[\n\r]+")) {
                String u = p.trim();
                if (u.length() > 8 && !out.contains(u)) out.add(u);
            }
        }
        return out.toArray(new String[0]);
    }

    private static String esc(String s) {
        return s == null ? "" : s.replace("\\", "\\\\").replace("'", "\\'").replace("\n", " ");
    }
}
