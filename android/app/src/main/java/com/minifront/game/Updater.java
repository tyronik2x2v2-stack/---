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
        new Thread(new Runnable() {
            public void run() {
                try {
                    File dir = act.getExternalFilesDir(null);
                    if (dir == null) dir = act.getFilesDir();
                    File apk = new File(dir, "MiniFront-update.apk");
                    if (apk.exists() && !apk.delete()) throw new Exception("не смог перезаписать файл");
                    HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                    c.setInstanceFollowRedirects(true);
                    c.setConnectTimeout(15000);
                    c.setReadTimeout(30000);
                    c.setRequestProperty("User-Agent", "MiniFront-Android");
                    c.connect();
                    int code = c.getResponseCode();
                    if (code != 200) throw new Exception("сервер ответил " + code);
                    int total = c.getContentLength();
                    InputStream in = c.getInputStream();
                    FileOutputStream out = new FileOutputStream(apk);
                    byte[] buf = new byte[16384];
                    int n, done = 0, last = -1;
                    while ((n = in.read(buf)) > 0) {
                        out.write(buf, 0, n);
                        done += n;
                        if (total > 0) {
                            int p = (int) (done * 100L / total);
                            if (p != last) { last = p; pct(p); }
                        }
                    }
                    out.flush(); out.close(); in.close();
                    c.disconnect();
                    if (apk.length() < 100000) throw new Exception("файл слишком маленький");
                    pct(100);
                    Uri uri;
                    try {
                        uri = androidx.core.content.FileProvider.getUriForFile(act, act.getPackageName() + ".files", apk);
                    } catch (Throwable t) {
                        uri = Uri.fromFile(apk);
                    }
                    openInstaller(uri);
                } catch (Exception e) {
                    js("(function(){try{alert('Не удалось скачать обновление: " + esc(String.valueOf(e.getMessage())) + "')}catch(x){}})()");
                }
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

    private static String esc(String s) {
        return s == null ? "" : s.replace("\\", "\\\\").replace("'", "\\'").replace("\n", " ");
    }
}
