import ExpoModulesCore
import UIKit
import os

private final class StoryDisplayTarget {
  weak var view: StoryCanvasView?
  init(_ view: StoryCanvasView) { self.view = view }
  @objc func tick(_ link: CADisplayLink) { view?.tick(link) }
}

final class StoryCanvasView: ExpoView {
  let onError = EventDispatcher()
  var playing = false
  var poster = false
  var reducedMotion = false
  private var json = ""
  private var drawing: StoryDrawing?
  private var displayLink: CADisplayLink?
  private var elapsed = 0.0
  private var previous: CFTimeInterval?
  private var observers: [NSObjectProtocol] = []
  private var invalid = false
  private static let logger = Logger(subsystem: "com.jwgconsulting.pouchy", category: "StoryCanvas")

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    isOpaque = true
    clipsToBounds = true
    contentMode = .redraw
    for name in [UIApplication.didBecomeActiveNotification, UIApplication.willResignActiveNotification] {
      observers.append(NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
        if name == UIApplication.willResignActiveNotification { self?.stopDisplayLink() }
        else { self?.updatePlayback() }
      })
    }
  }

  func setScene(_ value: String) {
    guard value != json else { return }
    json = value
    do {
      drawing = StoryDrawing(scene: try StoryScene.decode(value))
      invalid = false
    } catch {
      drawing = nil
      invalid = true
      Self.logger.error("Rejected an invalid story composition.")
    }
    elapsed = 0
    previous = nil
    setNeedsDisplay()
  }

  func updatePlayback() {
    if invalid {
      onError(["message": "This story could not be drawn. Please reopen the trip."])
      invalid = false
    }
    let active = playing && !poster && !reducedMotion && drawing != nil && elapsed < (drawing?.scene.duration ?? 0) &&
      window != nil && UIApplication.shared.applicationState == .active
    if active && displayLink == nil {
      let link = CADisplayLink(target: StoryDisplayTarget(self), selector: #selector(StoryDisplayTarget.tick(_:)))
      link.preferredFrameRateRange = CAFrameRateRange(minimum: 30, maximum: 60, preferred: 60)
      link.add(to: .main, forMode: .common)
      displayLink = link
    } else if !active {
      stopDisplayLink()
    }
    setNeedsDisplay()
  }

  private func stopDisplayLink() {
    displayLink?.invalidate()
    displayLink = nil
    previous = nil
  }

  fileprivate func tick(_ link: CADisplayLink) {
    guard let drawing else { stopDisplayLink(); return }
    if let previous { elapsed = min(drawing.scene.duration, elapsed + max(0, link.timestamp - previous)) }
    previous = link.timestamp
    setNeedsDisplay()
    if elapsed >= drawing.scene.duration { updatePlayback() }
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    updatePlayback()
  }

  override func draw(_ rect: CGRect) {
    guard let context = UIGraphicsGetCurrentContext(), let drawing else { return }
    drawing.draw(in: context, size: bounds.size, time: poster ? drawing.scene.posterTime : elapsed, reduced: reducedMotion)
  }

  deinit {
    displayLink?.invalidate()
    observers.forEach(NotificationCenter.default.removeObserver)
  }
}

struct StoryCancelledError: CodedError {
  let code = "ERR_CANCELED"
  let description = "Story export cancelled."
}
