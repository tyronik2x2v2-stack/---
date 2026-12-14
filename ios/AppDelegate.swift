import UIKit
import WebKit
import AVFoundation
import Network
import Darwin
import UserNotifications
import Security

@main
class AppDelegate: UIResponder, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    var window: UIWindow?
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default, options: [.mixWithOthers])
        try? AVAudioSession.sharedInstance().setActive(true)
        window = UIWindow(frame: UIScreen.main.bounds)
        window?.rootViewController = GameViewController()
        window?.makeKeyAndVisible()
        UIApplication.shared.isIdleTimerDisabled = true
        UNUserNotificationCenter.current().delegate = self
        return true
    }
    // 0.27.3: уведомление видно и когда игра открыта (баннер сверху)
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification, withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        if #available(iOS 14.0, *) { completionHandler([.banner, .sound]) } else { completionHandler([.alert, .sound]) }
    }
    func applicationDidEnterBackground(_ application: UIApplication) {
        // 0.56.2: игра свёрнута — следим за рассылкой владельца в фоне (СМС)
        let on = UserDefaults.standard.object(forKey: "mfBcastOn") == nil ? true : UserDefaults.standard.bool(forKey: "mfBcastOn")
        BcastBG.shared.set(on: on, hidden: true)
    }
    func applicationWillEnterForeground(_ application: UIApplication) {
        BcastBG.shared.set(on: true, hidden: false)
    }
    func application(_ application: UIApplication, supportedInterfaceOrientationsFor window: UIWindow?) -> UIInterfaceOrientationMask { return .landscape }
}

class GameViewController: UIViewController, WKScriptMessageHandlerWithReply, WKUIDelegate {
    var web: WKWebView!
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { return .landscape }
    override var preferredInterfaceOrientationForPresentation: UIInterfaceOrientation { return .landscapeRight }
    override var shouldAutorotate: Bool { return true }
    override func loadView() {
        let c = WKWebViewConfiguration()
        c.allowsInlineMediaPlayback = true
        c.mediaTypesRequiringUserActionForPlayback = []
        // мост для сетевой игры: window.webkit.messageHandlers.mfnet.postMessage({cmd:...}) -> Promise
        c.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "mfnet")
        web = WKWebView(frame: .zero, configuration: c)
        web.uiDelegate = self   // 0.24.1: без этого alert()/confirm()/prompt() в игре молча не показывались
        web.isOpaque = false
        web.backgroundColor = .black
        web.scrollView.isScrollEnabled = false
        web.scrollView.bounces = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        view = web
    }
    override func viewDidLoad() {
        super.viewDidLoad()
        Updater.shared.vc = self
        if let url = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "Web") {
            web.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
        }
    }
    // 0.24.1: системные окна JavaScript (alert / confirm / prompt) — показываем как обычные окна iOS
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        present(a, animated: true)
    }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "Отмена", style: .cancel) { _ in completionHandler(false) })
        a.addAction(UIAlertAction(title: "Да", style: .default) { _ in completionHandler(true) })
        present(a, animated: true)
    }
    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        let a = UIAlertController(title: nil, message: prompt, preferredStyle: .alert)
        a.addTextField { $0.text = defaultText }
        a.addAction(UIAlertAction(title: "Отмена", style: .cancel) { _ in completionHandler(nil) })
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(a.textFields?.first?.text) })
        present(a, animated: true)
    }
    override var prefersStatusBarHidden: Bool { true }
    override var prefersHomeIndicatorAutoHidden: Bool { true }
    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { .all }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        let b = message.body as? [String: Any] ?? [:]
        let cmd = b["cmd"] as? String ?? ""
        switch cmd {
        case "info":
            let s = Relay.shared.status()
            replyHandler(["ips": NetUtil.ips(), "running": s.running, "port": Int(s.port), "devId": DevUtil.deviceId(), "devBan": DevUtil.getBan()], nil)
        case "devinfo":
            replyHandler(["ok": true, "id": DevUtil.deviceId(), "ban": DevUtil.getBan()], nil)
        case "devban":
            let clr = (b["clear"] as? Bool) ?? false
            DevUtil.setBan(b["v"] as? String, clear: clr)
            replyHandler(["ok": true, "id": DevUtil.deviceId(), "ban": DevUtil.getBan()], nil)
        case "start":
            let port = UInt16(truncatingIfNeeded: (b["port"] as? NSNumber)?.intValue ?? 47615)
            let hello = b["hello"] as? String ?? "{}"
            Relay.shared.start(port: port, hello: hello) { err in
                DispatchQueue.main.async {
                    replyHandler(["ok": err == nil, "err": err ?? "", "ips": NetUtil.ips(), "port": Int(port)], nil)
                }
            }
        case "stop":
            Relay.shared.stop()
            replyHandler(["ok": true], nil)
        case "pub":
            // описание сервера для списка серверов в Wi‑Fi сети
            Relay.shared.setPub(b["r"] as? String ?? "")
            replyHandler(["ok": true], nil)
        case "poke":
            Relay.shared.poke()
            replyHandler(["ok": true], nil)
        case "fetch":
            // запрос к GitHub API из нативного слоя (у локального файла в WKWebView нет CORS)
            Updater.shared.fetch(b["url"] as? String ?? "") { r in replyHandler(r, nil) }
        case "open":
            // внешняя ссылка (Telegram-бот магазина) — открывается в Telegram или Safari
            if let u = URL(string: b["url"] as? String ?? "") {
                DispatchQueue.main.async { UIApplication.shared.open(u, options: [:], completionHandler: nil) }
                replyHandler(["ok": true], nil)
            } else {
                replyHandler(["ok": false], nil)
            }
        case "http":
            // 0.17: общий HTTP-запрос (GET/PUT/POST с заголовками) — панель владельца и модерация
            Updater.shared.http(b["url"] as? String ?? "", method: b["method"] as? String ?? "GET",
                                headers: b["headers"] as? [String: Any] ?? [:], body: b["body"] as? String) { r in replyHandler(r, nil) }
        case "saveFile":
            // 0.22.2: адресов может быть несколько (прямая ссылка, то же с .zip) — пробуем по очереди
            let list = (b["url"] as? String ?? "").split(separator: "\n").map { $0.trimmingCharacters(in: .whitespaces) }.filter { $0.count > 8 }
            Updater.shared.saveAny(list, b["ver"] as? String ?? "new") { r in replyHandler(r, nil) }
        case "nperm":
            // 0.27.3: разрешение на уведомления
            let ask = (b["ask"] as? Bool) ?? true
            let c = UNUserNotificationCenter.current()
            if ask {
                c.requestAuthorization(options: [.alert, .sound, .badge]) { ok, _ in DispatchQueue.main.async { replyHandler(["ok": ok], nil) } }
            } else {
                c.getNotificationSettings { st in DispatchQueue.main.async { replyHandler(["ok": st.authorizationStatus == .authorized], nil) } }
            }
        case "notify", "nsched":
            let id = (b["id"] as? NSNumber)?.intValue ?? 1
            let ct = UNMutableNotificationContent()
            ct.title = b["title"] as? String ?? ""
            ct.body = b["body"] as? String ?? ""
            ct.sound = .default
            var trig: UNNotificationTrigger? = nil
            if cmd == "nsched" {
                let at = (b["at"] as? NSNumber)?.doubleValue ?? 0
                let dt = max(1.0, at / 1000.0 - Date().timeIntervalSince1970)
                trig = UNTimeIntervalNotificationTrigger(timeInterval: dt, repeats: false)
            }
            UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: "mf\(id)", content: ct, trigger: trig)) { err in
                DispatchQueue.main.async { replyHandler(["ok": err == nil], nil) }
            }
        case "bwatch":
            // 0.56.2: пока игра свёрнута, рассылку владельца ловит BcastBG и шлёт как СМС
            let on = (b["on"] as? NSNumber)?.boolValue ?? true
            let hidden = (b["hidden"] as? NSNumber)?.boolValue ?? false
            DispatchQueue.main.async { BcastBG.shared.set(on: on, hidden: hidden) }
            replyHandler(["ok": true], nil)
        case "ncancel":
            let id = (b["id"] as? NSNumber)?.intValue ?? 1
            UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: ["mf\(id)"])
            UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: ["mf\(id)"])
            replyHandler(["ok": true], nil)
        default:
            replyHandler(nil, "unknown command")
        }
    }
}

enum DevUtil {
    private static let svc = "com.minifront.game.dev"
    private static func kcRead(_ key: String) -> String? {
        let q: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: svc,
            kSecAttrAccount as String: key,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]
        var item: CFTypeRef?
        let st = SecItemCopyMatching(q as CFDictionary, &item)
        guard st == errSecSuccess, let d = item as? Data, let s = String(data: d, encoding: .utf8), !s.isEmpty else { return nil }
        return s
    }
    private static func kcWrite(_ key: String, _ val: String?) {
        let q: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: svc,
            kSecAttrAccount as String: key
        ]
        SecItemDelete(q as CFDictionary)
        guard let v = val, !v.isEmpty, let d = v.data(using: .utf8) else { return }
        var a = q
        a[kSecValueData as String] = d
        a[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        SecItemAdd(a as CFDictionary, nil)
    }
    static func deviceId() -> String {
        if let s = kcRead("dev_id") { return s }
        if let s = UserDefaults.standard.string(forKey: "mf_dev_id"), !s.isEmpty {
            kcWrite("dev_id", s)
            return s
        }
        let raw = (UIDevice.current.identifierForVendor?.uuidString ?? UUID().uuidString)
            .replacingOccurrences(of: "-", with: "").lowercased()
        let id = "ios-" + String(raw.prefix(20))
        kcWrite("dev_id", id)
        UserDefaults.standard.set(id, forKey: "mf_dev_id")
        return id
    }
    static func getBan() -> String {
        if let s = kcRead("dev_ban"), !s.isEmpty { return s }
        return UserDefaults.standard.string(forKey: "mf_dev_ban") ?? ""
    }
    static func setBan(_ val: String?, clear: Bool) {
        if clear || val == nil || val!.isEmpty {
            kcWrite("dev_ban", nil)
            UserDefaults.standard.removeObject(forKey: "mf_dev_ban")
        } else {
            kcWrite("dev_ban", val)
            UserDefaults.standard.set(val, forKey: "mf_dev_ban")
        }
    }
}

// IPv4-адреса устройства в локальных сетях (Wi‑Fi, режим модема)
enum NetUtil {
    static func ips() -> [String] {
        var out: [String] = []
        var ifaddr: UnsafeMutablePointer<ifaddrs>?
        guard getifaddrs(&ifaddr) == 0, let first = ifaddr else { return out }
        defer { freeifaddrs(ifaddr) }
        var ptr: UnsafeMutablePointer<ifaddrs>? = first
        while let cur = ptr {
            let ifa = cur.pointee
            let flags = Int32(ifa.ifa_flags)
            if let sa = ifa.ifa_addr, sa.pointee.sa_family == UInt8(AF_INET), (flags & IFF_UP) != 0, (flags & IFF_LOOPBACK) == 0 {
                let name = String(cString: ifa.ifa_name)
                if name.hasPrefix("en") || name.hasPrefix("bridge") || name.hasPrefix("ap") {
                    var host = [CChar](repeating: 0, count: Int(NI_MAXHOST))
                    if getnameinfo(sa, socklen_t(sa.pointee.sa_len), &host, socklen_t(host.count), nil, 0, NI_NUMERICHOST) == 0 {
                        let s = String(cString: host)
                        if !s.hasPrefix("169.254.") && !out.contains(s) {
                            if name == "en0" { out.insert(s, at: 0) } else { out.append(s) }
                        }
                    }
                }
            }
            ptr = ifa.ifa_next
        }
        return out
    }
}

// Ретранслятор WebSocket: каждое текстовое сообщение пересылается всем остальным подключённым.
// При входе клиент получает {"t":"_hi","cid":N,"h":<hello>}, при выходе остальные получают {"t":"_bye","cid":N}.
final class Relay {
    static let shared = Relay()
    private let q = DispatchQueue(label: "minifront.relay")
    private var listener: NWListener?
    private var browser: NWBrowser?
    private var conns: [Int: NWConnection] = [:]
    private var seq = 0
    private var hello = "{}"
    private var pub = ""
    private var running = false
    private var port: UInt16 = 47615

    func status() -> (running: Bool, port: UInt16) { return q.sync { (running, port) } }

    /// описание сервера (JSON), которое получают игроки при поиске в локальной сети
    func setPub(_ json: String) { q.async { self.pub = json } }

    func start(port: UInt16, hello: String, done: @escaping (String?) -> Void) {
        q.async {
            self.hello = hello.isEmpty ? "{}" : hello
            if self.running && self.listener != nil && self.port == port { done(nil); return }
            self.stopLocked()
            self.port = port
            self.listen(withService: true, done: done)
        }
    }

    private func listen(withService: Bool, done: @escaping (String?) -> Void) {
        guard let p = NWEndpoint.Port(rawValue: port) else { done("неверный порт"); return }
        let ws = NWProtocolWebSocket.Options()
        ws.autoReplyPing = true
        ws.maximumMessageSize = 1 << 20
        let params = NWParameters(tls: nil, tcp: NWProtocolTCP.Options())
        params.allowLocalEndpointReuse = true
        params.defaultProtocolStack.applicationProtocols.insert(ws, at: 0)
        let l: NWListener
        do { l = try NWListener(using: params, on: p) } catch { done("\(error)"); return }
        // объявление через Bonjour заодно вызывает системный запрос «Доступ к локальной сети»
        if withService { l.service = NWListener.Service(name: "MiniFront", type: "_minifront._tcp") }
        var reported = false
        l.stateUpdateHandler = { [weak self] st in
            guard let self = self, self.listener === l else { return }
            switch st {
            case .ready, .waiting:
                self.running = true
                if !reported { reported = true; done(nil) }
            case .failed(let e):
                self.running = false
                l.cancel()
                self.listener = nil
                if !reported {
                    reported = true
                    if withService { self.listen(withService: false, done: done) } else { done("\(e)") }
                }
            case .cancelled:
                self.running = false
            default: break
            }
        }
        l.newConnectionHandler = { [weak self] c in self?.accept(c) }
        listener = l
        l.start(queue: q)
    }

    private func accept(_ c: NWConnection) {
        seq += 1
        let id = seq
        conns[id] = c
        c.stateUpdateHandler = { [weak self] st in
            guard let self = self else { return }
            switch st {
            case .ready:
                let extra = self.pub.isEmpty ? "" : ",\"p\":\(self.pub)"
                self.sendText(c, "{\"t\":\"_hi\",\"cid\":\(id),\"h\":\(self.hello)\(extra)}")
            case .failed, .cancelled: self.drop(id)
            default: break
            }
        }
        c.start(queue: q)
        receive(c, id)
    }

    private func receive(_ c: NWConnection, _ id: Int) {
        c.receiveMessage { [weak self] data, ctx, _, err in
            guard let self = self else { return }
            if err != nil { self.drop(id); return }
            var closing = false
            if let meta = ctx?.protocolMetadata(definition: NWProtocolWebSocket.definition) as? NWProtocolWebSocket.Metadata {
                if meta.opcode == .close {
                    closing = true
                } else if meta.opcode == .text, let d = data, !d.isEmpty {
                    for (k, o) in self.conns where k != id { self.send(o, d) }
                }
            }
            if closing || (ctx?.isFinal ?? false) { self.drop(id); return }
            if self.conns[id] != nil { self.receive(c, id) }
        }
    }

    private func drop(_ id: Int) {
        guard let c = conns.removeValue(forKey: id) else { return }
        c.stateUpdateHandler = nil
        c.cancel()
        let msg = "{\"t\":\"_bye\",\"cid\":\(id)}"
        for (_, o) in conns { sendText(o, msg) }
    }

    private func sendText(_ c: NWConnection, _ s: String) { send(c, Data(s.utf8)) }

    private func send(_ c: NWConnection, _ d: Data) {
        let meta = NWProtocolWebSocket.Metadata(opcode: .text)
        let ctx = NWConnection.ContentContext(identifier: "mf", metadata: [meta])
        c.send(content: d, contentContext: ctx, isComplete: true, completion: .contentProcessed { _ in })
    }

    // короткий поиск Bonjour — чтобы iOS сразу спросил разрешение на локальную сеть у игрока-клиента
    func poke() {
        q.async {
            if self.browser != nil { return }
            let b = NWBrowser(for: .bonjour(type: "_minifront._tcp", domain: nil), using: NWParameters())
            b.stateUpdateHandler = { _ in }
            b.browseResultsChangedHandler = { _, _ in }
            self.browser = b
            b.start(queue: self.q)
            self.q.asyncAfter(deadline: .now() + 4) {
                self.browser?.cancel()
                self.browser = nil
            }
        }
    }

    func stop() { q.async { self.stopLocked() } }

    private func stopLocked() {
        if let l = listener {
            l.stateUpdateHandler = nil
            l.newConnectionHandler = nil
            l.cancel()
        }
        listener = nil
        for (_, c) in conns { c.stateUpdateHandler = nil; c.cancel() }
        conns.removeAll()
        running = false
    }
}

// ================= 0.13: ОБНОВЛЕНИЕ — скачать IPA в «Файлы» и запросы к GitHub =================
// В приложении WKWebView грузит локальный файл, поэтому обычный fetch к api.github.com
// блокируется CORS. Запрос делает нативный слой, а скачанный IPA попадает в «Файлы»
// (On My iPhone → Мини-Фронт) через UIDocumentPickerViewController.
final class Updater: NSObject {
    static let shared = Updater()
    weak var vc: UIViewController?
    private var dlObs: NSKeyValueObservation?
    private var lastPct = -1

    private func js(_ code: String) {
        DispatchQueue.main.async { [weak self] in
            guard let web = (self?.vc?.view as? WKWebView) else { return }
            web.evaluateJavaScript(code, completionHandler: nil)
        }
    }

    private func pct(_ p: Int) {
        if p == lastPct { return }
        lastPct = p
        js("(function(){try{if(window.mfUpdProgress)window.mfUpdProgress(\(p))}catch(e){}})()")
    }

    // GET-запрос к GitHub API: {"ok":true,"status":200,"text":"..."}
    func fetch(_ url: String, reply: @escaping (Any?) -> Void) {
        guard let u = URL(string: url) else {
            DispatchQueue.main.async { reply(["ok": false, "status": 0, "text": "", "err": "плохой адрес"]) }
            return
        }
        var req = URLRequest(url: u, cachePolicy: .reloadIgnoringLocalAndRemoteCacheData, timeoutInterval: 12)
        req.setValue("no-cache", forHTTPHeaderField: "Cache-Control")
        req.setValue("MiniFront-iOS", forHTTPHeaderField: "User-Agent")
        req.setValue("application/vnd.github+json", forHTTPHeaderField: "Accept")
        URLSession.shared.dataTask(with: req) { data, resp, err in
            let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
            let text = data.flatMap { String(data: $0, encoding: .utf8) } ?? ""
            DispatchQueue.main.async {
                if let e = err {
                    reply(["ok": false, "status": code, "text": text, "err": String(describing: e)])
                } else {
                    reply(["ok": code == 200, "status": code, "text": text, "err": ""])
                }
            }
        }.resume()
    }

    // 0.17: любой HTTP-запрос: {"status":200,"text":"...","err":""}
    func http(_ url: String, method: String, headers: [String: Any], body: String?, reply: @escaping (Any?) -> Void) {
        guard let u = URL(string: url) else {
            DispatchQueue.main.async { reply(["status": 0, "text": "", "err": "плохой адрес"]) }
            return
        }
        var req = URLRequest(url: u)
        req.timeoutInterval = 15
        req.cachePolicy = .reloadIgnoringLocalCacheData
        req.httpMethod = method.isEmpty ? "GET" : method.uppercased()
        req.setValue("MiniFront-iOS", forHTTPHeaderField: "User-Agent")
        if url.contains("github.com") { req.setValue("application/vnd.github+json", forHTTPHeaderField: "Accept") }
        if body != nil { req.setValue("application/json; charset=utf-8", forHTTPHeaderField: "Content-Type") }
        for (k, v) in headers { req.setValue("\(v)", forHTTPHeaderField: k) }
        if let b = body {
            req.httpBody = b.data(using: .utf8)
        }
        URLSession.shared.dataTask(with: req) { data, resp, err in
            let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
            let text = data.flatMap { String(data: $0, encoding: .utf8) } ?? ""
            DispatchQueue.main.async {
                reply(["status": code, "text": text, "err": err.map { String(describing: $0) } ?? ""])
            }
        }.resume()
    }

    // 0.22.2: несколько адресов по очереди; в ошибке — что именно ответил сервер
    func saveAny(_ urls: [String], _ ver: String, reply: @escaping (Any?) -> Void) {
        guard !urls.isEmpty else {
            DispatchQueue.main.async { reply(["ok": false, "err": "нет адреса для скачивания"]) }
            return
        }
        var i = 0
        func next(_ lastErr: String) {
            if i >= urls.count {
                DispatchQueue.main.async { reply(["ok": false, "err": lastErr.isEmpty ? "не удалось скачать файл" : lastErr]) }
                return
            }
            let u = urls[i]; i += 1
            saveFile(u, ver) { r in
                if let d = r as? [String: Any], d["ok"] as? Bool == true { reply(r) }
                else { next((r as? [String: Any])?["err"] as? String ?? "") }
            }
        }
        next("")
    }

    // Скачать файл и отдать в «Файлы»
    func saveFile(_ url: String, _ ver: String, reply: @escaping (Any?) -> Void) {
        guard let u = URL(string: url) else {
            DispatchQueue.main.async { reply(["ok": false, "err": "плохой адрес"]) }
            return
        }
        var req = URLRequest(url: u)
        req.timeoutInterval = 60
        req.setValue("MiniFront-iOS", forHTTPHeaderField: "User-Agent")
        lastPct = -1
        pct(1)
        let task = URLSession.shared.downloadTask(with: req) { [weak self] tmp, resp, err in
            DispatchQueue.main.async {
                self?.dlObs?.invalidate()
                self?.dlObs = nil
            }
            guard let self = self else { return }
            if let e = err {
                DispatchQueue.main.async { reply(["ok": false, "err": String(describing: e)]) }
                return
            }
            let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
            guard code == 200 else {
                DispatchQueue.main.async { reply(["ok": false, "err": "сервер ответил \(code == 0 ? "без кода" : String(code))"]) }
                return
            }
            guard let tmp = tmp else {
                DispatchQueue.main.async { reply(["ok": false, "err": "пустой ответ"]) }
                return
            }
            let name = "MiniFront-\(ver).ipa"
            let dest = FileManager.default.temporaryDirectory.appendingPathComponent(name)
            try? FileManager.default.removeItem(at: dest)
            do {
                try FileManager.default.moveItem(at: tmp, to: dest)
            } catch {
                DispatchQueue.main.async { reply(["ok": false, "err": "не смог сохранить: \(error.localizedDescription)"]) }
                return
            }
            self.pct(100)
            DispatchQueue.main.async {
                let picker = UIDocumentPickerViewController(forExporting: [dest], asCopy: true)
                picker.shouldShowFileExtensions = true
                self.vc?.present(picker, animated: true, completion: nil)
                reply(["ok": true, "file": name])
            }
        }
        // прогресс по объёму (держим наблюдение в dlObs, чтобы ARC не снял его сразу)
        dlObs?.invalidate()
        dlObs = task.progress.observe(\.fractionCompleted) { [weak self] pr, _ in
            self?.pct(Int(pr.fractionCompleted * 99))
        }
        task.resume()
    }
}
