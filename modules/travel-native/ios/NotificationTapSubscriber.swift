import ExpoModulesCore
import UserNotifications

// Catches taps on Pouchy notifications. It is set as the delegate during launch, so cold-launch taps are delivered too.
// The link waits here until JS takes it; JS may not be running yet when the tap arrives.
public class NotificationTapSubscriber: ExpoAppDelegateSubscriber, UNUserNotificationCenterDelegate {
  static let tapped = Notification.Name("PouchyNotificationTapped")
  private static let lock = NSLock()
  private static var pending: String?

  static func take() -> String? {
    lock.lock(); defer { lock.unlock() }
    let link = pending
    pending = nil
    return link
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
