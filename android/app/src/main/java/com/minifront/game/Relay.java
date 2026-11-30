package com.minifront.game;

import org.java_websocket.WebSocket;
import org.java_websocket.handshake.ClientHandshake;
import org.java_websocket.server.WebSocketServer;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Ретранслятор WebSocket для игры по сети.
 * Каждое текстовое сообщение пересылается всем остальным подключённым.
 * При входе клиент получает {"t":"_hi","cid":N,"h":hello}, при выходе остальные получают {"t":"_bye","cid":N}.
 */
public final class Relay extends WebSocketServer {
    private static Relay server;
    private static int serverPort = 47615;

    private volatile String hello;
    /** описание сервера для поиска по Wi‑Fi: отдаётся клиенту сразу в рукопожатии */
    private volatile String pub = "";
    private final AtomicInteger seq = new AtomicInteger();
    private final Map<WebSocket, Integer> ids = new ConcurrentHashMap<>();
    private final CountDownLatch started = new CountDownLatch(1);
    private volatile String startError;

    private Relay(int port, String hello) {
        super(new InetSocketAddress(port));
        this.hello = hello == null || hello.isEmpty() ? "{}" : hello;
        setReuseAddr(true);
        setTcpNoDelay(true);
        setConnectionLostTimeout(15);
    }

    public static synchronized String startServer(int port, String hello) {
        if (server != null && serverPort == port) return null; // уже работает (например, после перезагрузки страницы)
        stopServer();
        Relay r = new Relay(port, hello);
        r.start();
        try {
            if (!r.started.await(4, TimeUnit.SECONDS)) return "сервер не ответил";
        } catch (InterruptedException e) {
            return "прервано";
        }
        if (r.startError != null) {
            try { r.stop(200); } catch (Exception ignored) { }
            return r.startError;
        }
        server = r;
        serverPort = port;
        return null;
    }

    public static synchronized void stopServer() {
        final Relay r = server;
        server = null;
        if (r == null) return;
        new Thread(() -> {
            try { r.stop(500); } catch (Exception ignored) { }
        }).start();
    }

    public static synchronized boolean isRunning() { return server != null; }

    public static int port() { return serverPort; }

    @Override
    public void onStart() { started.countDown(); }

    @Override
    public void onOpen(WebSocket conn, ClientHandshake handshake) {
        int id = seq.incrementAndGet();
        ids.put(conn, id);
        String extra = pub == null || pub.isEmpty() ? "" : ",\"p\":" + pub;
        conn.send("{\"t\":\"_hi\",\"cid\":" + id + ",\"h\":" + hello + extra + "}");
    }

    /** обновить описание сервера (то же, что игра рассылает в сообщении t:"_pub") */
    public static synchronized void setPub(String json) {
        if (server != null) server.pub = json == null ? "" : json;
    }

    @Override
    public void onClose(WebSocket conn, int code, String reason, boolean remote) {
        Integer id = ids.remove(conn);
        if (id == null) return;
        String msg = "{\"t\":\"_bye\",\"cid\":" + id + "}";
        for (WebSocket c : getConnections()) {
            if (c != conn && c.isOpen()) {
                try { c.send(msg); } catch (Exception ignored) { }
            }
        }
    }

    @Override
    public void onMessage(WebSocket conn, String message) {
        for (WebSocket c : getConnections()) {
            if (c != conn && c.isOpen()) {
                try { c.send(message); } catch (Exception ignored) { }
            }
        }
    }

    @Override
    public void onError(WebSocket conn, Exception ex) {
        if (conn == null) { // ошибка самого сервера (например, порт занят)
            startError = String.valueOf(ex.getMessage());
            started.countDown();
        }
    }

    static List<String> localIps() {
        List<String> out = new ArrayList<>();
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp() || ni.isLoopback()) continue;
                for (InetAddress a : Collections.list(ni.getInetAddresses())) {
                    if (!(a instanceof Inet4Address) || a.isLoopbackAddress() || a.isLinkLocalAddress()) continue;
                    String ip = a.getHostAddress();
                    if (ip == null || out.contains(ip)) continue;
                    String n = ni.getName();
                    if (n.startsWith("wlan") || n.startsWith("ap") || n.startsWith("swlan")) out.add(0, ip);
                    else if (a.isSiteLocalAddress()) out.add(ip);
                }
            }
        } catch (Exception ignored) { }
        return out;
    }
}
