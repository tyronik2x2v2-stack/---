package com.minifront.game;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.net.HttpURLConnection;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import org.json.JSONArray;
import org.json.JSONObject;

public class MainActivity extends Activity {
    private WebView web;
    private Updater updater;
    private String devIdCache = null;
    private final ExecutorService httpPool = Executors.newCachedThreadPool();
    // 0.15.1: ответ на «fetch» приходит из фонового потока — мост в JS зовём в главном
    private final android.os.Handler ui = new android.os.Handler(android.os.Looper.getMainLooper());

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON | WindowManager.LayoutParams.FLAG_FULLSCREEN);
        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        web.setWebViewClient(new WebViewClient());
        web.setWebChromeClient(new WebChromeClient());
        // мост для сетевой игры: window.MFNative.call(cmd, json) -> json
        web.addJavascriptInterface(new Bridge(), "MFNative");
        // обновление игры: скачать APK и сразу открыть системную установку
        updater = new Updater(this, web);
        web.addJavascriptInterface(updater, "MFUpdate");
        setContentView(web);
        hideSystemUi();
        web.loadUrl("file:///android_asset/index.html");
    }

    private void hideSystemUi() {
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) {
                c.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemUi();
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (web != null) {
            try { web.evaluateJavascript("try{if(typeof ntfPlan==='function')ntfPlan()}catch(e){}", null); } catch (Exception ignored) { }
            // 0.56.2: пока игра свёрнута, рассылку владельца ловит будильник Bcast и шлёт как СМС
            try { Bcast.set(this, Bcast.wasOn(this), true); } catch (Exception ignored) { }
            web.onPause();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) {
            web.onResume();
            try { Bcast.set(this, Bcast.wasOn(this), false); } catch (Exception ignored) { }
            try { web.evaluateJavascript("try{if(typeof ntfClearForeground==='function')ntfClearForeground()}catch(e){}", null); } catch (Exception ignored) { }
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == 77) {
            boolean ok = Notifier.allowed(this);
            if (!ok && grantResults != null && grantResults.length > 0) {
                ok = grantResults[0] == android.content.pm.PackageManager.PERMISSION_GRANTED;
            }
            if (ok) Notifier.channel(this);
            final boolean granted = ok;
            ui.post(new Runnable() {
                public void run() {
                    if (web != null) {
                        web.evaluateJavascript("try{if(window.__mfNtfPermResult)window.__mfNtfPermResult(" + (granted ? "true" : "false") + ")}catch(e){}", null);
                    }
                }
            });
        }
    }

    @Override
    public void onBackPressed() {
        // «Назад» = пауза в игре (Esc), а не выход из приложения
        if (web != null) web.evaluateJavascript("dispatchEvent(new KeyboardEvent('keydown',{code:'Escape'}))", null);
    }

    @Override
    protected void onDestroy() {
        Relay.stopServer();
        httpPool.shutdownNow();
        if (web != null) {
            android.view.ViewParent p = web.getParent();
            if (p instanceof android.view.ViewGroup) ((android.view.ViewGroup) p).removeView(web);
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    private class Bridge {
        @JavascriptInterface
        public String call(String cmd, String json) {
            JSONObject r = new JSONObject();
            try {
                JSONObject a = new JSONObject(json == null || json.isEmpty() ? "{}" : json);
                switch (cmd) {
                    case "info":
                        r.put("ips", ips());
                        r.put("running", Relay.isRunning());
                        r.put("port", Relay.port());
                        r.put("devId", getDevId());
                        r.put("devBan", getDevBan());
                        break;
                    case "devinfo":
                        r.put("ok", true);
                        r.put("id", getDevId());
                        r.put("ban", getDevBan());
                        break;
                    case "devban":
                        setDevBan(a.optString("v", ""), a.optBoolean("clear", false));
                        r.put("ok", true);
                        r.put("id", getDevId());
                        r.put("ban", getDevBan());
                        break;
                    case "start": {
                        int port = a.optInt("port", 47615);
                        String err = Relay.startServer(port, a.optString("hello", "{}"));
                        r.put("ok", err == null);
                        r.put("err", err == null ? "" : err);
                        r.put("ips", ips());
                        r.put("port", port);
                        break;
                    }
                    case "stop":
                        Relay.stopServer();
                        r.put("ok", true);
                        break;
                    case "pub":
                        // игра сообщает, как сервер выглядит в списке; другие игроки увидят это при поиске по Wi‑Fi
                        Relay.setPub(a.optString("r", ""));
                        r.put("ok", true);
                        break;
                    case "poke":
                        r.put("ok", true);
                        break;
                    case "fetch": {
                        // проверка обновлений: у WebView с file:// нет CORS, запрос делает нативный слой
                        // (как Updater.fetch на iOS) — иначе на Android баннер «вышло обновление» не появлялся
                        final String url = a.optString("url", "");
                        final String cbid = a.optString("cbid", "");
                        httpPool.execute(new Runnable() {
                            public void run() { httpGet(url, cbid); }
                        });
                        r.put("ok", true);
                        r.put("async", true);
                        break;
                    }
                    case "open": {
                        // внешняя ссылка (Telegram-бот магазина и т.п.) — открываем в системе, а не внутри игры
                        final String url = a.optString("url", "");
                        ui.post(new Runnable() {
                            public void run() {
                                try {
                                    android.content.Intent i = new android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(url));
                                    i.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
                                    startActivity(i);
                                } catch (Exception ignored) { }
                            }
                        });
                        r.put("ok", true);
                        break;
                    }
                    case "http": {
                        // 0.17: общий HTTP-запрос (GET/PUT/POST с заголовками) — для панели владельца
                        // и списка модерации на GitHub; ответ придёт асинхронно в window.__httpDone
                        final String url = a.optString("url", "");
                        final String method = a.optString("method", "GET");
                        final JSONObject hd = a.optJSONObject("headers");
                        final String body = a.has("body") ? a.optString("body", null) : null;
                        final String cbid = a.optString("cbid", "");
                        httpPool.execute(new Runnable() {
                            public void run() { httpAny(url, method, hd, body, cbid); }
                        });
                        r.put("ok", true);
                        r.put("async", true);
                        break;
                    }
                    case "nperm": {
                        // 0.27.3 / 0.28.9: разрешение на уведомления (Android 13+ спрашивает систему, также проверяет системный тумблер)
                        boolean ok = Notifier.allowed(MainActivity.this);
                        boolean pending = false;
                        if (ok) Notifier.channel(MainActivity.this);
                        if (!ok && Build.VERSION.SDK_INT >= 33 && a.optBoolean("ask", true)) {
                            pending = true;
                            ui.post(new Runnable() {
                                public void run() {
                                    try { requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 77); } catch (Exception ignored) { }
                                }
                            });
                        }
                        r.put("ok", ok);
                        r.put("pending", pending);
                        break;
                    }
                    case "notify": {
                        boolean ok = Notifier.allowed(MainActivity.this);
                        if (ok) Notifier.show(MainActivity.this, a.optInt("id", 1), a.optString("title", ""), a.optString("body", ""));
                        r.put("ok", ok);
                        break;
                    }
                    case "bwatch": {
                        // 0.56.1: следить за рассылкой владельца, пока игра свёрнута
                        boolean on = a.optInt("on", 1) != 0;
                        Bcast.set(MainActivity.this, on, a.optInt("hidden", 0) != 0);
                        r.put("ok", true);
                        break;
                    }
                    case "nsched":
                        Notifier.schedule(MainActivity.this, a.optInt("id", 1), a.optLong("at", 0L), a.optString("title", ""), a.optString("body", ""));
                        r.put("ok", true);
                        break;
                    case "ncancel":
                        Notifier.cancel(MainActivity.this, a.optInt("id", 1));
                        r.put("ok", true);
                        break;
                    default:
                        r.put("ok", false);
                        r.put("err", "unknown command");
                }
            } catch (Exception e) {
                try { r.put("ok", false); r.put("err", String.valueOf(e.getMessage())); } catch (Exception ignored) { }
            }
            return r.toString();
        }
    }

    /** GET с GitHub для проверки обновлений; ответ отдаём в JS через window.__updFetchDone(cbid, ok, status, text) */
    private void httpGet(String url, String cbid) {
        int status = 0;
        String text = "", err = "";
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new java.net.URL(url).openConnection();
            c.setInstanceFollowRedirects(true);
            c.setConnectTimeout(10000);
            c.setReadTimeout(10000);
            c.setUseCaches(false);
            c.setRequestProperty("Cache-Control", "no-cache");
            c.setRequestProperty("User-Agent", "MiniFront-Android");
            c.setRequestProperty("Accept", "application/vnd.github+json");
            status = c.getResponseCode();
            java.io.InputStream in = status >= 400 ? c.getErrorStream() : c.getInputStream();
            if (in != null) {
                java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream();
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
                in.close();
                text = bo.toString("UTF-8");
            }
        } catch (Exception e) {
            err = String.valueOf(e.getMessage());
        } finally {
            if (c != null) try { c.disconnect(); } catch (Exception ignored) { }
        }
        final boolean ok = err.isEmpty() && status >= 200 && status < 300;
        final String js = "(function(){try{if(window.__updFetchDone)window.__updFetchDone(" + q(cbid) + "," + (ok ? "true" : "false") + "," + status + "," + q(text) + "," + q(err) + ")}catch(e){}})()";
        ui.post(new Runnable() {
            public void run() { if (web != null) web.evaluateJavascript(js, null); }
        });
    }

    /** 0.17: любой HTTP-запрос; ответ — window.__httpDone(cbid, status, text, err) */
    private void httpAny(String url, String method, JSONObject hd, String body, String cbid) {
        int status = 0;
        String text = "", err = "";
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new java.net.URL(url).openConnection();
            c.setInstanceFollowRedirects(true);
            c.setConnectTimeout(12000);
            c.setReadTimeout(15000);
            c.setUseCaches(false);
            c.setRequestMethod(method == null || method.isEmpty() ? "GET" : method.toUpperCase());
            c.setRequestProperty("User-Agent", "MiniFront-Android");
            if (url != null && url.contains("github.com")) c.setRequestProperty("Accept", "application/vnd.github+json");
            if (body != null) c.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            if (hd != null) {
                java.util.Iterator<String> it = hd.keys();
                while (it.hasNext()) {
                    String k = it.next();
                    c.setRequestProperty(k, hd.optString(k, ""));
                }
            }
            if (body != null) {
                byte[] b = body.getBytes("UTF-8");
                c.setDoOutput(true);
                c.setFixedLengthStreamingMode(b.length);
                java.io.OutputStream os = c.getOutputStream();
                os.write(b);
                os.close();
            }
            status = c.getResponseCode();
            java.io.InputStream in = status >= 400 ? c.getErrorStream() : c.getInputStream();
            if (in != null) {
                java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream();
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
                in.close();
                text = bo.toString("UTF-8");
            }
        } catch (Exception e) {
            err = String.valueOf(e.getMessage());
        } finally {
            if (c != null) try { c.disconnect(); } catch (Exception ignored) { }
        }
        final String js = "(function(){try{if(window.__httpDone)window.__httpDone(" + q(cbid) + "," + status + "," + q(text) + "," + q(err) + ")}catch(e){}})()";
        ui.post(new Runnable() {
            public void run() { if (web != null) web.evaluateJavascript(js, null); }
        });
    }

    private SharedPreferences devPrefs() {
        return getSharedPreferences("mf_dev", MODE_PRIVATE);
    }

    private String getDevId() {
        if (devIdCache != null && !devIdCache.isEmpty()) return devIdCache;
        String id = "";
        try {
            String aid = Settings.Secure.getString(getContentResolver(), Settings.Secure.ANDROID_ID);
            if (aid != null && !aid.isEmpty() && !"9774d56d682e549c".equals(aid)) {
                MessageDigest md = MessageDigest.getInstance("SHA-256");
                byte[] d = md.digest(("mf-and-" + aid).getBytes("UTF-8"));
                StringBuilder sb = new StringBuilder("and-");
                for (int i = 0; i < 10 && i < d.length; i++) {
                    sb.append(String.format(Locale.ROOT, "%02x", d[i] & 0xff));
                }
                id = sb.toString();
            }
        } catch (Exception ignored) { }
        if (id.isEmpty()) {
            SharedPreferences p = devPrefs();
            id = p.getString("id", "");
            if (id == null || id.isEmpty()) {
                id = "and-" + UUID.randomUUID().toString().replace("-", "").substring(0, 20);
                p.edit().putString("id", id).apply();
            }
        }
        devIdCache = id;
        return id;
    }

    private String getDevBan() {
        try {
            String s = devPrefs().getString("ban", "");
            return s == null ? "" : s;
        } catch (Exception e) {
            return "";
        }
    }

    private void setDevBan(String val, boolean clear) {
        try {
            SharedPreferences.Editor e = devPrefs().edit();
            if (clear || val == null || val.isEmpty()) e.remove("ban");
            else e.putString("ban", val);
            e.apply();
        } catch (Exception ignored) { }
    }

    /** строка в JS-литерал */
    private static String q(String s) {
        if (s == null) return "''";
        StringBuilder b = new StringBuilder("'");
        for (int i = 0; i < s.length(); i++) {
            char ch = s.charAt(i);
            switch (ch) {
                case '\\': b.append("\\\\"); break;
                case '\'': b.append("\\'"); break;
                case '\n': b.append("\\n"); break;
                case '\r': b.append("\\r"); break;
                case '<': b.append("\\u003c"); break;
                default:
                    if (ch < 0x20) b.append(String.format("\\u%04x", (int) ch));
                    else b.append(ch);
            }
        }
        return b.append("'").toString();
    }

    /** прогресс скачивания обновления -> экран игры */
    public void updPct(int p) {
        if (web != null) web.evaluateJavascript("(function(){try{if(window.mfUpdProgress)window.mfUpdProgress(" + p + ")}catch(e){}})()", null);
    }

    static JSONArray ips() {
        JSONArray out = new JSONArray();
        for (String ip : Relay.localIps()) out.put(ip);
        return out;
    }
}
