import XCTest

final class PouchyUITests: XCTestCase {
  func testPassportParticleMap() throws {
    continueAfterFailure = false
    executionTimeAllowance = 180
    let app = zLaunch()
    let passport = app.tabBars.buttons["Passport"]
    let skip = app.buttons["Skip to setup"]
    let ready = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in
      passport.exists || skip.exists
    }, object: nil)
    XCTAssertEqual(XCTWaiter.wait(for: [ready], timeout: 60), .completed, app.debugDescription)
    if skip.exists {
      skip.tap()
      let start = app.buttons["Get started"]
      XCTAssertTrue(start.waitForExistence(timeout: 10), app.debugDescription)
      start.tap()
      let later = app.buttons["Not now"]
      if later.waitForExistence(timeout: 3) { later.tap() }
    }
    XCTAssertTrue(passport.waitForExistence(timeout: 15), app.debugDescription)
    passport.tap()
    let map = app.buttons["passport-map-open"]
    XCTAssertTrue(map.waitForExistence(timeout: 15), "Run Metro with EXPO_PUBLIC_DEV_PRO=1.\n\(app.debugDescription)")
    shot("passport-particle-card", app)
    map.tap()
    let close = app.buttons["passport-map-close"]
    XCTAssertTrue(close.waitForExistence(timeout: 10), app.debugDescription)
    XCTAssertFalse(passport.isHittable)
    shot("passport-particle-fullscreen", app)
    let full = app.otherElements["passport-map-fullscreen"]
    full.pinch(withScale: 2, velocity: 1)
    let centre = full.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.45))
    centre.press(forDuration: 0.1, thenDragTo: full.coordinate(withNormalizedOffset: CGVector(dx: 0.65, dy: 0.48)))
    shot("passport-particle-zoomed", app)
    close.tap()
    XCTAssertTrue(map.waitForExistence(timeout: 10))
    let restored = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in map.isEnabled && map.isHittable }, object: nil)
    XCTAssertEqual(XCTWaiter.wait(for: [restored], timeout: 10), .completed)
    map.tap()
    let find = app.buttons["Find a country"]
    XCTAssertTrue(find.waitForExistence(timeout: 10))
    find.tap()
    let search = app.textFields["Search countries"]
    XCTAssertTrue(search.waitForExistence(timeout: 5))
    search.tap()
    search.typeText("Japan")
    let japan = app.buttons["Select Japan"]
    XCTAssertTrue(japan.waitForExistence(timeout: 5))
    japan.tap()
    let newTrip = app.buttons["Start a trip to Japan"]
    XCTAssertTrue(newTrip.waitForExistence(timeout: 5), app.debugDescription)
    shot("passport-country-details", app)
    newTrip.tap()
    let name = app.textFields["Trip name"]
    XCTAssertTrue(name.waitForExistence(timeout: 10), app.debugDescription)
    XCTAssertTrue(app.buttons["Remove Japan"].exists, app.debugDescription)
    let tripName = "Map check \(UUID().uuidString.prefix(6))"
    name.tap()
    name.typeText("\(tripName)\n")
    let save = app.buttons["Save trip"]
    reveal(save, app: app)
    save.tap()
    XCTAssertTrue(passport.waitForExistence(timeout: 10))
    passport.tap()
    reveal(map, app: app)
    // Saving may leave Passport scrolled; return to its map without altering any trip.
    for _ in 0..<8 {
      if map.isHittable { break }
      app.swipeDown()
    }
    XCTAssertTrue(map.isHittable, app.debugDescription)
    map.tap()
    XCTAssertTrue(find.waitForExistence(timeout: 10))
    find.tap()
    XCTAssertTrue(search.waitForExistence(timeout: 5))
    search.tap()
    search.typeText("Japan")
    XCTAssertTrue(japan.waitForExistence(timeout: 5))
    japan.tap()
    let existing = app.buttons["Open \(tripName)"]
    XCTAssertTrue(existing.waitForExistence(timeout: 5), app.debugDescription)
    existing.tap()
    XCTAssertTrue(app.buttons["Edit trip"].waitForExistence(timeout: 10), app.debugDescription)
    XCTAssertFalse(close.exists)
    XCTAssertTrue(app.staticTexts[tripName].exists, app.debugDescription)
  }

  func testRateAccessoryMinimizesWithContentScroll() throws {
    continueAfterFailure = false
    executionTimeAllowance = 120
    let app = zLaunch()
    for tabName in ["Settings", "Trip", "Passport"] {
      let tab = app.tabBars.buttons[tabName]
      XCTAssertTrue(tab.waitForExistence(timeout: 60), app.debugDescription)
      tab.tap()
      let expanded = app.buttons["rate-pill-expanded"]
      let inline = app.buttons["rate-pill-inline"]
      let expandedVisible = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in expanded.isHittable }, object: nil)
      XCTAssertEqual(XCTWaiter.wait(for: [expandedVisible], timeout: 10), .completed, app.debugDescription)
      let scroll = app.scrollViews.firstMatch
      let content = scroll.children(matching: .other).firstMatch
      let initialY = content.frame.minY
      scroll.swipeUp()
      shot("rate-accessory-\(tabName)-after-scroll", app)
      // Trip and Passport can be short with the simulator's existing local data.
      if tabName == "Settings" || content.frame.minY < initialY - 40 {
        let inlineVisible = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in inline.isHittable && !expanded.isHittable }, object: nil)
        XCTAssertEqual(XCTWaiter.wait(for: [inlineVisible], timeout: 10), .completed, app.debugDescription)
        shot("rate-accessory-\(tabName)-inline", app)
        scroll.swipeDown()
        let restored = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in expanded.isHittable && !inline.isHittable }, object: nil)
        XCTAssertEqual(XCTWaiter.wait(for: [restored], timeout: 10), .completed, app.debugDescription)
        shot("rate-accessory-\(tabName)-expanded", app)
      } else {
        XCTAssertTrue(expanded.isHittable, app.debugDescription)
      }
      expanded.tap()
      let converter = app.textFields["foreign-amount"]
      XCTAssertTrue(converter.waitForExistence(timeout: 10), app.debugDescription)
      XCTAssertFalse(expanded.exists)
      XCTAssertFalse(inline.exists)
    }
  }

  private func reveal(_ element: XCUIElement, app: XCUIApplication) {
    for _ in 0..<8 {
      if element.isHittable { return }
      app.swipeUp()
    }
  }

  func testConfirmedExpensePersistsAcrossProcessRelaunch() throws {
    continueAfterFailure = false
    executionTimeAllowance = 180
    let app = XCUIApplication(bundleIdentifier: "com.jwgconsulting.pouchy.app")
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
    let trip = app.tabBars.buttons["Trip"]
    XCTAssertTrue(trip.waitForExistence(timeout: 20), app.debugDescription)
    trip.tap()
    let entry = app.buttons["Edit \(purchaseName)"].firstMatch
    reveal(entry, app: app)
    XCTAssertTrue(entry.waitForExistence(timeout: 5))
    let screenshot = XCTAttachment(screenshot: app.screenshot())
    screenshot.name = "Persisted Pouchy expense"
    screenshot.lifetime = .keepAlways
    add(screenshot)
  }

  private func zLaunch() -> XCUIApplication {
    let app = XCUIApplication(bundleIdentifier: "com.jwgconsulting.pouchy.app")
    app.launchArguments = ["--initialUrl", "http://localhost:8082", "-EXDevMenuIsOnboardingFinished", "YES", "-EXDevMenuShowsAtLaunch", "NO", "-EXDevMenuShowFloatingActionButton", "NO"]
    app.launch(); return app
  }
  private func shot(_ name: String, _ app: XCUIApplication) {
    let a = XCTAttachment(screenshot: app.screenshot()); a.name = name; a.lifetime = .keepAlways; add(a)
  }
  func testZIntro() throws {
    let app = zLaunch()
    let skip = app.buttons["Skip to setup"]
    XCTAssertTrue(skip.waitForExistence(timeout: 60), app.debugDescription)
    sleep(2); skip.tap(); sleep(2); shot("intro-home", app)
    app.buttons["Get started"].tap(); sleep(3); shot("intro-account", app)
  }
  func testZSheets() throws {
    let app = zLaunch()
    let you = app.buttons["Convert from: USD"]
    XCTAssertTrue(you.waitForExistence(timeout: 60), app.debugDescription)
    you.tap(); sleep(2); shot("sheet", app)
    app.swipeDown(velocity: .fast); sleep(1)
    app.buttons.matching(NSPredicate(format: "label ENDSWITH %@", "Details")).firstMatch.tap(); sleep(2); shot("details", app)
    app.swipeDown(velocity: .fast); sleep(1)
    XCUIDevice.shared.system.open(URL(string: "pouchy://everyday")!); sleep(4); shot("everyday", app)
    app.swipeUp(); sleep(1); shot("everyday-2", app)
  }

  func testZTrip() throws {
    let app = zLaunch()
    let trip = app.buttons["Trip"].firstMatch
    XCTAssertTrue(trip.waitForExistence(timeout: 60)); trip.tap(); sleep(2)
    let seg = app.buttons.matching(NSPredicate(format: "label == %@", "Trip")).element(boundBy: 1)
    if seg.exists { seg.tap(); sleep(2) }
    shot("trip-1", app)
    app.swipeUp(); sleep(1); shot("trip-2", app)
    app.swipeUp(); sleep(1); shot("trip-3", app)
  }
  func testZWidget() throws {
    let sb = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    XCUIDevice.shared.press(.home); sleep(1)
    sb.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.6)).press(forDuration: 1.5); sleep(1)
    shot("sb-1", sb)
    let edit = sb.buttons["Edit"]; if edit.waitForExistence(timeout: 3) { edit.tap(); sleep(1) }
    shot("sb-2", sb)
    let add = sb.buttons.matching(NSPredicate(format: "label CONTAINS[c] %@", "Widget")).firstMatch
    if add.waitForExistence(timeout: 3) { add.tap(); sleep(2) }
    shot("sb-3", sb)
    let search = sb.searchFields.firstMatch
    if search.waitForExistence(timeout: 3) { search.tap(); search.typeText("Pouchy"); sleep(2) }
    shot("sb-4", sb)
    print(sb.debugDescription)
  }
}
