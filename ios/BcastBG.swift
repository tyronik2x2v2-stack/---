import Foundation
import UIKit
import UserNotifications

/// 0.56.2: рассылка владельца приходит как СМС, даже когда игра свёрнута.
///
/// Пока игра на экране, сообщение ловит WebView (подписка на канал ntfy) и показывает окно.
/// Как только игру свернули, WebView засыпает — поэтому, пока iOS даёт приложению время
/// поработать в фоне (beginBackgroundTask), мы сами коротко опрашиваем канал рассылки и
/// показываем системное уведомление через UNUserNotificationCenter (канал mf9000+).
final class BcastBG {
    static let shared = BcastBG()
    private let topic = "mfbcast-qweeky-1" // тот же канал, что BC_TOPIC в index.html
    private let key = "mfBcast"
    private var task: UIBackgroundTaskIdentifier = .invalid
    private var timer: Timer?
    private var busy = false
    private var enabled = true

    private var seen: Set<String> {
        get { Set(UserDefaults.standard.stringArray(forKey: key + "Seen") ?? []) }
        set { UserDefaults.standard.set(Array(newValue), forKey: key + "Seen") }
    }

    /// JS сообщает: уведомления включены (on) и игра сейчас в фоне (hidden)
    func set(on: Bool, hidden: Bool) {
        enabled = on
        UserDefaults.standard.set(on, forKey: key + "On")
        if on && hidden { start() } else { stop() }
    }

    func start() {
        guard enabled, timer == nil else { return }
        if task == .invalid {
            task = UIApplication.shared.beginBackgroundTask(withName: "mf-bcast") { [weak self] in self?.stop() }
        }
        // первая проверка — не присылать старое: запоминаем «сейчас»
        if UserDefaults.standard.object(forKey: key + "Last") == nil {
            UserDefaults.standard.set(Int(Date().timeIntervalSince1970), forKey: key + "Last")
        }
        poll()
        timer = Timer.scheduledTimer(withTimeInterval: 15, repeats: true) { [weak self] _ in self?.poll() }
    }

    func stop() {
        timer?.invalidate()
        timer = nil
        if task != .invalid {
            UIApplication.shared.endBackgroundTask(task)
            task = .invalid
        }
    }

    private func poll() {
        guard !busy, enabled else { return }
        let last = UserDefaults.standard.integer(forKey: key + "Last")
        let now = Int(Date().timeIntervalSince1970)
        if last <= 0 { UserDefaults.standard.set(now, forKey: key + "Last"); return }
        let since = max(0, last - 60)
        guard let url = URL(string: "https://ntfy.sh/\(topic)/json?poll=1&since=\(since)") else { return }
        busy = true
        var req = URLRequest(url: url)
        req.timeoutInterval = 12
        req.cachePolicy = .reloadIgnoringLocalAndRemoteCacheData
        URLSession.shared.dataTask(with: req) { [weak self] data, _, _ in
            guard let self = self else { return }
            defer { self.busy = false }
            guard let data = data, let text = String(data: data, encoding: .utf8) else { return }
            var seenNow = self.seen
            var changed = false
            for ln in text.split(separator: "\n") {
                guard let d = ln.data(using: .utf8),
                      let j = try? JSONSerialization.jsonObject(with: d) as? [String: Any],
                      (j["event"] as? String) == "message",
                      let ms = j["message"] as? String,
                      let md = ms.data(using: .utf8),
                      let m = try? JSONSerialization.jsonObject(with: md) as? [String: Any],
                      let x = m["x"] as? String, !x.isEmpty else { continue }
                let id = (m["id"] as? String) ?? x
                if seenNow.contains(id) { continue }
                seenNow.insert(id)
                changed = true
                let nid = 9100 + abs(id.hashValue % 799)
                let ct = UNMutableNotificationContent()
                ct.title = "📢 Сообщение от владельца"
                ct.body = x
                ct.sound = .default
                UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: "mf\(nid)", content: ct, trigger: nil), withCompletionHandler: nil)
            }
            if seenNow.count > 200 { seenNow = Set(seenNow.suffix(150)) }
            if changed { self.seen = seenNow }
            UserDefaults.standard.set(now, forKey: self.key + "Last")
        }.resume()
    }
}
