import ExpoModulesCore
import StoreKit
import UserNotifications
import WidgetKit

public class TravelNativeModule: Module {
  private var updates: Task<Void, Never>?
  private var tapObserver: NSObjectProtocol?
  private var receivedObserver: NSObjectProtocol?
  private var diagnosticsAllowed: Bool {
#if DEBUG
    return true
#else
    // TestFlight uses a sandbox receipt. A production or missing receipt fails closed.
    return Bundle.main.appStoreReceiptURL?.lastPathComponent == "sandboxReceipt"
#endif
  }
  private var productID: String {
    Bundle.main.object(forInfoDictionaryKey: "PouchyProProduct") as? String ?? ""
  }
  private var group: String? {
    Bundle.main.object(forInfoDictionaryKey: "PouchyAppGroup") as? String
  }
  private func container() throws -> URL {
    guard let group, let directory = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) else {
      throw NSError(domain: "PouchyWidget", code: 1, userInfo: [NSLocalizedDescriptionKey: "The App Group is not available. Check iOS signing and entitlements."])
    }
    return directory
  }

  public func definition() -> ModuleDefinition {
    Name("TravelNative")
    Constants(["diagnosticsAllowed": self.diagnosticsAllowed, "storyVersion": 2, "globeVersion": 1])
    View(StoryCanvasView.self) {
      Events("onError")
      Prop("scene") { (view: StoryCanvasView, value: String) in view.setScene(value) }
      Prop("playing") { (view: StoryCanvasView, value: Bool) in view.playing = value }
      Prop("poster") { (view: StoryCanvasView, value: Bool) in view.poster = value }
      Prop("reducedMotion") { (view: StoryCanvasView, value: Bool) in view.reducedMotion = value }
      OnViewDidUpdateProps { (view: StoryCanvasView) in view.updatePlayback() }
    }
    View(GlobeCanvasView.self) {
      ViewName("Globe")
      Events("onCountry", "onError")
      Prop("state") { (view: GlobeCanvasView, value: String) in view.globe.setState(value) }
      Prop("focus") { (view: GlobeCanvasView, value: String) in view.globe.setFocus(value) }
      Prop("interactive") { (view: GlobeCanvasView, value: Bool) in view.globe.interactive = value }
      Prop("paused") { (view: GlobeCanvasView, value: Bool) in view.globe.paused = value }
      Prop("reducedMotion") { (view: GlobeCanvasView, value: Bool) in view.globe.reducedMotion = value }
    }
    AsyncFunction("exportStory") { (json: String, format: String, reduced: Bool) async throws -> String in
      do { return try await StoryExporter.shared.export(json: json, format: format, reduced: reduced) }
      catch is CancellationError { throw StoryCancelledError() }
    }
    AsyncFunction("cancelStoryExport") { () async in await StoryExporter.shared.cancel() }
    AsyncFunction("scheduleReminders") { (json: String) async throws in try await PiggyReminders.replace(with: json) }
    Events("entitlementChanged", "notificationOpened", "notificationReceived")
    OnCreate {
      self.tapObserver = NotificationCenter.default.addObserver(forName: NotificationTapSubscriber.tapped, object: nil, queue: nil) { [weak self] _ in
        self?.sendEvent("notificationOpened")
      }
      self.receivedObserver = NotificationCenter.default.addObserver(forName: NotificationTapSubscriber.received, object: nil, queue: nil) { [weak self] _ in
        self?.sendEvent("notificationReceived")
      }
      self.updates = Task { [weak self] in
        for await verification in Transaction.updates {
          guard let self else { return }
          guard case .verified(let transaction) = verification,
                transaction.productID == self.productID else { continue }
          self.sendEvent("entitlementChanged", ["active": await self.hasEntitlement()])
          await transaction.finish()
        }
      }
    }
    OnDestroy {
      self.updates?.cancel()
      if let tapObserver = self.tapObserver { NotificationCenter.default.removeObserver(tapObserver) }
      if let receivedObserver = self.receivedObserver { NotificationCenter.default.removeObserver(receivedObserver) }
    }
    Function("takeNotificationLink") { () -> String? in NotificationTapSubscriber.take() }
    AsyncFunction("readNotificationHistory") { () async -> [[String: String]] in await NotificationTapSubscriber.history() }
    AsyncFunction("entitled") { () async -> Bool in await self.hasEntitlement() }
    AsyncFunction("product") { () async throws -> [String: String] in
      guard let product = try await Product.products(for: [self.productID]).first else {
        throw NSError(domain: "PouchyStore", code: 1, userInfo: [NSLocalizedDescriptionKey: "Pro is not available from the App Store yet."])
      }
      return ["id": product.id, "price": product.displayPrice, "name": product.displayName]
    }
    AsyncFunction("purchase") { () async throws -> String in
      guard let product = try await Product.products(for: [self.productID]).first else {
        throw NSError(domain: "PouchyStore", code: 2, userInfo: [NSLocalizedDescriptionKey: "Pro is unavailable. Please try again later."])
      }
      switch try await product.purchase() {
      case .success(let result):
        guard case .verified(let transaction) = result else {
          throw NSError(domain: "PouchyStore", code: 3, userInfo: [NSLocalizedDescriptionKey: "Apple could not verify this purchase."])
        }
        let active = await self.hasEntitlement()
        self.sendEvent("entitlementChanged", ["active": active])
        await transaction.finish()
        return active ? "purchased" : "unavailable"
      case .pending: return "pending"
      case .userCancelled: return "cancelled"
      @unknown default: return "unavailable"
      }
    }
    AsyncFunction("restore") { () async throws -> Bool in
      try await AppStore.sync()
      let active = await self.hasEntitlement()
      self.sendEvent("entitlementChanged", ["active": active])
      return active
    }
    AsyncFunction("writeWidget") { (json: String) throws in
      let data = Data(json.utf8)
      _ = try JSONSerialization.jsonObject(with: data)
      try data.write(to: self.container().appendingPathComponent("widget.json"), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
      WidgetCenter.shared.reloadAllTimelines()
    }
    AsyncFunction("readInbox") { () throws -> [[String: String]] in
      let inbox = try self.container().appendingPathComponent("inbox", isDirectory: true)
      let files = (try? FileManager.default.contentsOfDirectory(at: inbox, includingPropertiesForKeys: nil)) ?? []
      return files.filter { $0.pathExtension == "json" }.map {
        ["id": $0.deletingPathExtension().lastPathComponent, "json": (try? String(contentsOf: $0, encoding: .utf8)) ?? ""]
      }
    }
    AsyncFunction("clearInbox") { (ids: [String]) throws in
      let inbox = try self.container().appendingPathComponent("inbox", isDirectory: true)
      for id in ids where id.range(of: "^[0-9a-f-]{36}$", options: .regularExpression) != nil {
        try? FileManager.default.removeItem(at: inbox.appendingPathComponent("\(id).json"))
      }
    }
    AsyncFunction("setAutoLog") { (on: Bool) in
      if let group = self.group { UserDefaults(suiteName: group)?.set(on, forKey: "autoLog") }
    }
    AsyncFunction("requestNotifications") { () async throws -> Bool in
      try await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])
    }
    AsyncFunction("pushToken") { () async throws -> String in try await NotificationTapSubscriber.pushToken() }
  }
  private func hasEntitlement() async -> Bool {
    for await result in Transaction.currentEntitlements {
      if case .verified(let transaction) = result,
         transaction.productID == productID, transaction.revocationDate == nil {
        return true
      }
    }
    return false
  }
}
