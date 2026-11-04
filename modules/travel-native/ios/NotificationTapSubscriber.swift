import ExpoModulesCore
import UserNotifications

// Catches taps on Pouchy notifications. It is set as the delegate during launch, so cold-launch taps are delivered too.
// The link waits here until JS takes it; JS may not be running yet when the tap arrives.
public class NotificationTapSubscriber: ExpoAppDelegateSubscriber, UNUserNotificationCenterDelegate {
  static let tapped = Notification.Name("PouchyNotificationTapped")
  private static let lock = NSLock()
  private static var pending: String?
  private static var tokenWaiters: [CheckedContinuation<String, Error>] = []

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
}
