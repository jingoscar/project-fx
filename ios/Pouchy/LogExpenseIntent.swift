import AppIntents
import Foundation
import UserNotifications

// Runs from a Wallet automation without opening Pouchy; the app imports the inbox on its next launch.
struct LogExpenseIntent: AppIntent {
  static let title: LocalizedStringResource = "Log Expense"
  static let description = IntentDescription("Adds a purchase to Pouchy. Use it in a Wallet transaction automation, passing the Amount and Merchant.")
  static let openAppWhenRun = false

  @Parameter(title: "Amount", description: "The amount with its currency, such as S$12.50.")
  var amount: String

  @Parameter(title: "Merchant")
  var merchant: String?

  static var parameterSummary: some ParameterSummary {
    Summary("Log \(\.$amount) at \(\.$merchant) in Pouchy")
  }

  func perform() async throws -> some IntentResult & ProvidesDialog {
    guard let group = Bundle.main.object(forInfoDictionaryKey: "PouchyAppGroup") as? String,
          let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) else {
      throw NSError(domain: "PouchyAutoLog", code: 1, userInfo: [NSLocalizedDescriptionKey: "Pouchy can't reach its shared storage."])
    }
    guard UserDefaults(suiteName: group)?.bool(forKey: "autoLog") == true else {
      return .result(dialog: "Turn on Auto-log in Pouchy Settings first.")
    }
    let id = UUID().uuidString.lowercased()
    let entry: [String: String] = [
      "id": id, "amount": String(amount.prefix(60)), "merchant": String((merchant ?? "").prefix(200)),
      "at": ISO8601DateFormatter().string(from: Date()), "timezone": TimeZone.current.identifier,
    ]
    let inbox = container.appendingPathComponent("inbox", isDirectory: true)
    try FileManager.default.createDirectory(at: inbox, withIntermediateDirectories: true)
    try JSONSerialization.data(withJSONObject: entry)
      .write(to: inbox.appendingPathComponent("\(id).json"), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    let content = UNMutableNotificationContent()
    content.title = "Logged in Pouchy"
    content.body = [amount, merchant].compactMap { $0?.isEmpty == false ? $0 : nil }.joined(separator: " · ") + ". Tap to review."
    content.userInfo = ["url": "pouchy://logged?expense=\(id)"]
    try? await UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: id, content: content, trigger: nil))
    return .result(dialog: "Logged \(amount).")
  }
}

struct PouchyShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(intent: LogExpenseIntent(), phrases: ["Log an expense in \(.applicationName)"], shortTitle: "Log Expense", systemImageName: "creditcard")
  }
}
