import ExpoModulesCore
import StoreKit
import WidgetKit

public class TravelNativeModule: Module {
  private var updates: Task<Void, Never>?
  private var productID: String {
    Bundle.main.object(forInfoDictionaryKey: "PocketFXProProduct") as? String ?? ""
  }

  public func definition() -> ModuleDefinition {
    Name("TravelNative")
    Events("entitlementChanged")
    OnCreate {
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
    OnDestroy { self.updates?.cancel() }
    AsyncFunction("entitled") { () async -> Bool in await self.hasEntitlement() }
    AsyncFunction("product") { () async throws -> [String: String] in
      guard let product = try await Product.products(for: [self.productID]).first else {
        throw NSError(domain: "PocketFXStore", code: 1, userInfo: [NSLocalizedDescriptionKey: "Pro is not available from the App Store yet."])
      }
      return ["id": product.id, "price": product.displayPrice, "name": product.displayName]
    }
    AsyncFunction("purchase") { () async throws -> String in
      guard let product = try await Product.products(for: [self.productID]).first else {
        throw NSError(domain: "PocketFXStore", code: 2, userInfo: [NSLocalizedDescriptionKey: "Pro is unavailable. Please try again later."])
      }
      switch try await product.purchase() {
      case .success(let result):
        guard case .verified(let transaction) = result else {
          throw NSError(domain: "PocketFXStore", code: 3, userInfo: [NSLocalizedDescriptionKey: "Apple could not verify this purchase."])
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
      guard let group = Bundle.main.object(forInfoDictionaryKey: "PocketFXAppGroup") as? String,
            let directory = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) else {
        throw NSError(domain: "PocketFXWidget", code: 1, userInfo: [NSLocalizedDescriptionKey: "The App Group is not available. Check iOS signing and entitlements."])
      }
      let data = Data(json.utf8)
      _ = try JSONSerialization.jsonObject(with: data)
      try data.write(to: directory.appendingPathComponent("widget.json"), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
      WidgetCenter.shared.reloadAllTimelines()
    }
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
