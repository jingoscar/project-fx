import XCTest

final class PocketFXUITests: XCTestCase {
  private func reveal(_ element: XCUIElement, app: XCUIApplication) {
    for _ in 0..<8 {
      if element.isHittable { return }
      app.swipeUp()
    }
  }

  func testConfirmedExpensePersistsAcrossProcessRelaunch() throws {
    continueAfterFailure = false
    executionTimeAllowance = 180
    let app = XCUIApplication(bundleIdentifier: "com.pocketfx.app")
    app.launchArguments = [
      "--initialUrl", "http://127.0.0.1:8082",
      "-EXDevMenuIsOnboardingFinished", "YES",
      "-EXDevMenuShowsAtLaunch", "NO",
      "-EXDevMenuShowFloatingActionButton", "NO"
    ]
    app.launch()
    let welcome = app.buttons["Get started"]
    let priceCurrency = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "You see:")).firstMatch
    let ready = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in
      welcome.exists || priceCurrency.exists
    }, object: nil)
    XCTAssertEqual(XCTWaiter.wait(for: [ready], timeout: 45), .completed, app.debugDescription)
    if welcome.exists { welcome.tap() }
    XCTAssertTrue(priceCurrency.waitForExistence(timeout: 15), app.debugDescription)
    priceCurrency.tap()
    let selectSGD = app.buttons["Select SGD"]
    XCTAssertTrue(selectSGD.waitForExistence(timeout: 5))
    selectSGD.tap()
    for digit in ["2", "4", "0", "0"] { app.buttons[digit].tap() }
    let save = app.buttons["Save expense"]
    reveal(save, app: app)
    save.tap()
    let create = app.buttons["Create a trip"]
    if create.waitForExistence(timeout: 3) {
      create.tap()
      let name = app.textFields["Trip name"]
      XCTAssertTrue(name.waitForExistence(timeout: 5))
      name.tap()
      name.typeText("Native persistence check\n")
      let saveTrip = app.buttons["Save trip"]
      reveal(saveTrip, app: app)
      saveTrip.tap()
    }
    let food = app.buttons["Food"]
    XCTAssertTrue(food.waitForExistence(timeout: 8))
    food.tap()
    let purchaseName = "Native \(UUID().uuidString.prefix(8))"
    let merchant = app.textFields["Name or merchant (optional)"]
    reveal(merchant, app: app)
    merchant.tap()
    for character in purchaseName { merchant.typeText(String(character)) }
    XCTAssertEqual(merchant.value as? String, purchaseName)
    merchant.typeText("\n")
    let confirm = app.buttons["Confirm expense"]
    reveal(confirm, app: app)
    XCTAssertTrue(confirm.isEnabled)
    confirm.tap()
    XCTAssertTrue(app.staticTexts["Expense saved on this device."].waitForExistence(timeout: 8))
    app.terminate()
    app.launch()
    let trip = app.descendants(matching: .any).matching(identifier: "tab-Trip").firstMatch
    XCTAssertTrue(trip.waitForExistence(timeout: 20), app.debugDescription)
    trip.tap()
    let entry = app.buttons["Edit \(purchaseName)"].firstMatch
    reveal(entry, app: app)
    XCTAssertTrue(entry.waitForExistence(timeout: 5))
    let screenshot = XCTAttachment(screenshot: app.screenshot())
    screenshot.name = "Persisted PocketFX expense"
    screenshot.lifetime = .keepAlways
    add(screenshot)
  }
}
