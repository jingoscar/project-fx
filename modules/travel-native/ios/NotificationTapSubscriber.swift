import ExpoModulesCore
import UserNotifications

// Catches taps on Pouchy notifications. It is set as the delegate during launch, so cold-launch taps are delivered too.
// The link waits here until JS takes it; JS may not be running yet when the tap arrives.
public class NotificationTapSubscriber: ExpoAppDelegateSubscriber, UNUserNotificationCenterDelegate {
  static let tapped = Notification.Name("PouchyNotificationTapped")
  static let received = Notification.Name("PouchyNotificationReceived")
  private static let historyKey = "PouchyNotificationHistory"
  private static let lock = NSLock()
  private static var pending: String?
  private static var tokenWaiters: [CheckedContinuation<String, Error>] = []

  // Keep the bridge compatible with older JS, but no longer retain routine deliveries.
  static func history() async -> [[String: String]] {
    UserDefaults.standard.removeObject(forKey: historyKey)
    return []
  }

  static func take() -> String? {
    lock.lock(); defer { lock.unlock() }
    let link = pending
    pending = nil
    return link
  }

  // The APNs device token arrives through the app delegate, so callers wait here for it.
  static func pushToken() async throws -> String {
    try await withCheckedThrowingContinuation { continuation in
      lock.lock(); tokenWaiters.append(continuation); lock.unlock()
      DispatchQueue.main.async { UIApplication.shared.registerForRemoteNotifications() }
    }
  }

  private static func finishToken(_ result: Result<String, Error>) {
    lock.lock(); let waiters = tokenWaiters; tokenWaiters = []; lock.unlock()
    waiters.forEach { $0.resume(with: result) }
  }

  public func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
    Self.finishToken(.success(deviceToken.map { String(format: "%02x", $0) }.joined()))
  }

  public func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
    Self.finishToken(.failure(error))
  }

  public func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
    UserDefaults.standard.removeObject(forKey: Self.historyKey)
    UNUserNotificationCenter.current().delegate = self
    return true
  }

  public func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse, withCompletionHandler completionHandler: @escaping () -> Void) {
    if let link = response.notification.request.content.userInfo["url"] as? String {
      Self.lock.lock(); Self.pending = link; Self.lock.unlock()
      NotificationCenter.default.post(name: Self.tapped, object: nil)
    }
    completionHandler()
  }

  public func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
    withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
    NotificationCenter.default.post(name: Self.received, object: nil)
    completionHandler([.banner, .list, .sound])
  }
}

// Piggybank reminders are one-off local notifications, so iOS delivers them even when Pouchy isn't running.
// JS sends the next batch on every open; each call replaces all previously scheduled piggybank reminders.
struct PiggyReminder: Decodable, Sendable {
  let id: String
  let title: String
  let body: String
  let url: String
  let year: Int
  let month: Int
  let day: Int
  let hour: Int
  let minute: Int
}

struct InvalidRemindersError: CodedError {
  let code = "ERR_INVALID_REMINDERS"
  let description = "Reminders could not be scheduled. Please reopen Pouchy."
}

enum PiggyReminders {
  static let prefix = "pouchy-piggy-"

  static func replace(with json: String) async throws {
    guard json.utf8.count <= 65_536,
      let reminders = try? JSONDecoder().decode([PiggyReminder].self, from: Data(json.utf8)),
      reminders.count <= 60,
      reminders.allSatisfy({ reminder in
        reminder.id.hasPrefix(prefix) && reminder.id.count <= 120 && !reminder.title.isEmpty && reminder.title.count <= 120
          && reminder.body.count <= 300 && URL(string: reminder.url)?.scheme == "pouchy"
          && (1...12).contains(reminder.month) && (1...31).contains(reminder.day) && (0...23).contains(reminder.hour) && (0...59).contains(reminder.minute)
      })
    else { throw InvalidRemindersError() }
    let center = UNUserNotificationCenter.current()
    let pending = await center.pendingNotificationRequests().map(\.identifier).filter { $0.hasPrefix(prefix) }
    center.removePendingNotificationRequests(withIdentifiers: pending)
    for reminder in reminders {
      let content = UNMutableNotificationContent()
      content.title = reminder.title
      content.body = reminder.body
      content.sound = .default
      content.userInfo = ["url": reminder.url]
      let when = DateComponents(year: reminder.year, month: reminder.month, day: reminder.day, hour: reminder.hour, minute: reminder.minute)
      try await center.add(UNNotificationRequest(identifier: reminder.id, content: content,
        trigger: UNCalendarNotificationTrigger(dateMatching: when, repeats: false)))
    }
  }
}
