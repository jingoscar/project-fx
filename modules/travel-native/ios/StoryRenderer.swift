import AVFoundation
import UIKit
import os

struct StoryScene: Decodable, Sendable {
  enum Kind: String, Decodable, Sendable { case intro, cast, day, receipt, budget, verdict }
  struct Item: Decodable, Sendable {
    let label: String
    let value: String
    let weight: Double
    let highlight: Bool
  }
  let version: Int
  let index: Int
  let kind: Kind
  let durationMs: Int
  let seed: UInt32
  let trip: String
  let kicker: String
  let hook: String
  let reveal: String
  let payoff: String
  let detail: String
  let footnote: String
  let items: [Item]
  let background: String
  let ink: String
  var duration: Double { Double(durationMs) / 1000 }
  var posterTime: Double { duration - 0.25 }

  static func decode(_ json: String) throws -> StoryScene {
    guard json.utf8.count <= 16_384 else { throw StoryFailure.invalidScene }
    let scene = try JSONDecoder().decode(StoryScene.self, from: Data(json.utf8))
    let count: ClosedRange<Int> = switch scene.kind {
      case .intro: 1...1
      case .cast: 2...3
      case .day: 2...7
      case .receipt, .budget: 2...2
      case .verdict: 3...3
    }
    guard scene.version == 2, (0...5).contains(scene.index),
      (6000...8000).contains(scene.durationMs), scene.durationMs % 1000 == 0,
      count.contains(scene.items.count),
      scene.items.allSatisfy({ !$0.label.isEmpty && $0.label.count <= 80 && !$0.value.isEmpty && $0.value.count <= 80 &&
        $0.weight.isFinite && (0...1).contains($0.weight) }),
      [scene.trip, scene.kicker, scene.hook, scene.reveal, scene.payoff, scene.detail, scene.footnote].allSatisfy({ !$0.isEmpty && $0.count <= 400 }),
      [scene.background, scene.ink].allSatisfy({ $0.range(of: "^#[0-9A-Fa-f]{6}$", options: .regularExpression) != nil })
    else { throw StoryFailure.invalidScene }
    return scene
  }
}

enum StoryFailure: LocalizedError {
  case invalidScene, busy, frame, encoding, timeout
  var errorDescription: String? {
    switch self {
    case .invalidScene: "This story could not be prepared. Please reopen the trip."
    case .busy: "Another story is exporting. Please wait for it to finish."
    case .frame: "The story image could not be drawn. Please try again."
    case .encoding: "The story video could not be created. Please try again."
    case .timeout: "The story export took too long. Please try again."
    }
  }
}

// Playback and both export formats use the same deterministic, 1080 x 1920 composition.
struct StoryDrawing {
  let scene: StoryScene
  private let background: UIColor
  private let ink: UIColor
  private let particles: [(CGFloat, CGFloat, CGFloat)]

  init(scene: StoryScene) {
    self.scene = scene
    func color(_ hex: String) -> UIColor {
      let value = UInt32(hex.dropFirst(), radix: 16)!
      return UIColor(red: CGFloat((value >> 16) & 255) / 255, green: CGFloat((value >> 8) & 255) / 255,
        blue: CGFloat(value & 255) / 255, alpha: 1)
    }
    background = color(scene.background)
    ink = color(scene.ink)
    var seed = scene.seed
    func random() -> CGFloat {
      seed = 1664525 &* seed &+ 1013904223
      return CGFloat(seed) / CGFloat(UInt32.max)
    }
    particles = (0..<160).map { _ in (random(), random(), random()) }
  }

  func draw(in context: CGContext, size: CGSize, time: Double, reduced: Bool = false) {
    context.saveGState()
    defer { context.restoreGState() }
    context.setFillColor(background.cgColor)
    context.fill(CGRect(origin: .zero, size: size))
    let scale = min(size.width / 1080, size.height / 1920)
    context.translateBy(x: (size.width - 1080 * scale) / 2, y: (size.height - 1920 * scale) / 2)
    context.scaleBy(x: scale, y: scale)
    let t = reduced ? scene.posterTime : max(0, min(time, scene.duration))
    let inkColor = ink.cgColor
    context.setFillColor(ink.withAlphaComponent(0.10).cgColor)
    context.saveGState()
    context.translateBy(x: 540, y: 980)
    context.rotate(by: CGFloat(-0.15 + (reduced ? 0 : sin(t * 0.6) * 0.035)))
    if scene.index % 2 == 0 {
      context.fillEllipse(in: CGRect(x: -520, y: -490, width: 1040, height: 980))
    } else {
      context.fill(CGRect(x: -700, y: -330, width: 1400, height: 660))
    }
    context.restoreGState()
    for (i, particle) in particles.enumerated() {
      let (a, b, c) = particle
      let angle = a * .pi * 2 + CGFloat(t) * (scene.kind == .verdict ? 0.18 : 0.08)
      let spread = CGFloat(1 - exp(-t * 4))
      let radius = (170 + b * 430) * spread
      let x = 540 + cos(angle) * radius
      let y = 1040 + sin(angle) * radius * 1.35 + sin(CGFloat(t) * 1.4 + a * 16) * 18
      context.setFillColor(ink.withAlphaComponent(0.18 + c * 0.45).cgColor)
      let dot = 3 + c * 7
      if i % 4 == 0 {
        context.fill(CGRect(x: x, y: y, width: dot * 2.5, height: dot))
      } else {
        context.fillEllipse(in: CGRect(x: x, y: y, width: dot, height: dot))
      }
    }
    func text(_ value: String, rect: CGRect, fontSize: CGFloat, minimum: CGFloat, weight: UIFont.Weight,
      alpha: CGFloat = 1, alignment: NSTextAlignment = .left) {
      let paragraph = NSMutableParagraphStyle()
      paragraph.lineBreakMode = .byWordWrapping
      paragraph.lineSpacing = 0
      paragraph.alignment = alignment
      var pointSize = fontSize
      var attributes: [NSAttributedString.Key: Any] = [:]
      repeat {
        attributes = [.font: UIFont.systemFont(ofSize: pointSize, weight: weight),
          .foregroundColor: ink.withAlphaComponent(alpha), .paragraphStyle: paragraph, .kern: -pointSize * 0.025]
        let measured = (value as NSString).boundingRect(with: CGSize(width: rect.width, height: .greatestFiniteMagnitude),
          options: [.usesLineFragmentOrigin, .usesFontLeading], attributes: attributes, context: nil)
        if measured.height <= rect.height && measured.width <= rect.width { break }
        pointSize -= 2
      } while pointSize >= minimum
      (value as NSString).draw(with: rect, options: [.usesLineFragmentOrigin, .usesFontLeading, .truncatesLastVisibleLine],
        attributes: attributes, context: nil)
    }
    func entrance(_ delay: Double, duration: Double = 0.4) -> CGFloat {
      let p = max(0, min((t - delay) / duration, 1))
      return CGFloat(1 - pow(1 - p, 4))
    }
    func beat(_ delay: Double, draw: () -> Void) {
      let p = entrance(delay)
      guard p > 0 else { return }
      context.saveGState()
      context.setAlpha(p)
      context.translateBy(x: 0, y: (1 - p) * 55)
      draw()
      context.restoreGState()
    }
    func paper(_ rect: CGRect) {
      context.setFillColor(ink.withAlphaComponent(0.08).cgColor)
      context.fill(rect)
      context.setStrokeColor(ink.withAlphaComponent(0.5).cgColor)
      context.setLineWidth(3)
      context.stroke(rect)
    }
    UIGraphicsPushContext(context)
    defer { UIGraphicsPopContext() }
    text("POUCHY / \(String(format: "%02d", scene.index + 1))", rect: CGRect(x: 80, y: 200, width: 920, height: 60),
      fontSize: 34, minimum: 34, weight: .bold, alpha: 0.7)
    text(scene.trip, rect: CGRect(x: 80, y: 250, width: 920, height: 44), fontSize: 30, minimum: 26, weight: .medium, alpha: 0.7)
    text(scene.kicker, rect: CGRect(x: 80, y: 310, width: 920, height: 90), fontSize: 38, minimum: 30, weight: .semibold)
    let fold = entrance(1.15)
    context.saveGState()
    context.setAlpha(entrance(0.06))
    context.translateBy(x: 80, y: 460 - fold * 40 + (1 - entrance(0.06)) * 55)
    context.scaleBy(x: 1 - fold * 0.48, y: 1 - fold * 0.48)
    text(scene.hook, rect: CGRect(x: 0, y: 0, width: 920, height: 420), fontSize: 136, minimum: 78, weight: .black)
    context.restoreGState()

    switch scene.kind {
    case .intro:
      beat(1.5) {
        context.translateBy(x: 540, y: 930)
        context.rotate(by: -0.025)
        context.translateBy(x: -540, y: -930)
        paper(CGRect(x: 80, y: 650, width: 920, height: 570))
        text("ADMIT ONE / YOUR TRIP", rect: CGRect(x: 120, y: 690, width: 840, height: 55),
          fontSize: 32, minimum: 30, weight: .bold)
        text(scene.reveal, rect: CGRect(x: 120, y: 765, width: 840, height: 295),
          fontSize: 142, minimum: 58, weight: .black)
        context.setStrokeColor(ink.withAlphaComponent(0.5).cgColor)
        context.setLineDash(phase: 0, lengths: [12, 12])
        context.move(to: CGPoint(x: 80, y: 1080)); context.addLine(to: CGPoint(x: 1000, y: 1080)); context.strokePath()
        text("\(scene.items[0].value) / \(scene.items[0].label)", rect: CGRect(x: 120, y: 1120, width: 840, height: 65),
          fontSize: 42, minimum: 30, weight: .bold)
      }
    case .cast:
      beat(1.5) {
        text(scene.reveal, rect: CGRect(x: 80, y: 630, width: 920, height: 190), fontSize: 92, minimum: 60, weight: .black)
      }
      for (index, item) in scene.items.enumerated() {
        beat(1.8 + Double(index) * 0.35) {
          let y = 850 + CGFloat(index) * 120
          text(item.label.uppercased(), rect: CGRect(x: 80, y: y, width: 660, height: 55), fontSize: 40, minimum: 32, weight: .bold)
          text(item.value, rect: CGRect(x: 760, y: y, width: 240, height: 55), fontSize: 44, minimum: 32, weight: .black, alignment: .right)
          context.setFillColor(ink.withAlphaComponent(item.highlight ? 0.85 : 0.35).cgColor)
          context.fill(CGRect(x: 80, y: y + 65, width: 920 * item.weight * entrance(1.8 + Double(index) * 0.35), height: 24))
        }
      }
    case .day:
      beat(1.5) {
        text(scene.reveal, rect: CGRect(x: 80, y: 620, width: 920, height: 220), fontSize: 184, minimum: 100, weight: .black)
      }
      let width = (920 - CGFloat(scene.items.count - 1) * 16) / CGFloat(scene.items.count)
      for (index, item) in scene.items.enumerated() {
        beat(1.7 + Double(index) * 0.09) {
          let x = 80 + CGFloat(index) * (width + 16)
          let height = 250 * item.weight * entrance(1.7 + Double(index) * 0.09)
          context.setFillColor(ink.withAlphaComponent(item.highlight ? 0.85 : 0.25).cgColor)
          context.fill(CGRect(x: x, y: 1140 - height, width: width, height: height))
          text(item.value, rect: CGRect(x: x, y: 1085 - height, width: width, height: 50),
            fontSize: 34, minimum: 24, weight: .bold, alignment: .center)
          text(item.label, rect: CGRect(x: x, y: 1160, width: width, height: 70),
            fontSize: 28, minimum: 20, weight: .bold, alignment: .center)
        }
      }
    case .receipt:
      beat(1.5) {
        text(scene.reveal, rect: CGRect(x: 80, y: 630, width: 920, height: 230), fontSize: 110, minimum: 64, weight: .black)
      }
      for (index, item) in scene.items.enumerated() {
        beat(2 + Double(index) * 0.55) {
          let y = 890 + CGFloat(index) * 170
          if index == 1 {
            paper(CGRect(x: 94, y: y + 12, width: 906, height: 140))
            paper(CGRect(x: 87, y: y + 6, width: 906, height: 140))
          }
          paper(CGRect(x: 80, y: y, width: 906, height: 140))
          text(item.label, rect: CGRect(x: 110, y: y + 14, width: 840, height: 40), fontSize: 28, minimum: 24, weight: .semibold)
          text(item.value, rect: CGRect(x: 110, y: y + 55, width: 840, height: 75),
            fontSize: 66, minimum: 34, weight: item.highlight ? .black : .bold)
        }
      }
    case .budget:
      beat(1.5) {
        text(scene.reveal, rect: CGRect(x: 80, y: 630, width: 920, height: 230), fontSize: 110, minimum: 64, weight: .black)
      }
      for (index, item) in scene.items.enumerated() {
        beat(1.9 + Double(index) * 1.0) {
          let y = 925 + CGFloat(index) * 155
          text(item.label, rect: CGRect(x: 80, y: y, width: 280, height: 50), fontSize: 34, minimum: 28, weight: .bold)
          text(item.value, rect: CGRect(x: 380, y: y, width: 620, height: 50), fontSize: 40, minimum: 26, weight: .black, alignment: .right)
          context.setFillColor(ink.withAlphaComponent(item.highlight ? 0.85 : 0.25).cgColor)
          context.fill(CGRect(x: 80, y: y + 62, width: 920 * item.weight * entrance(1.9 + Double(index)), height: 50))
        }
      }
    case .verdict:
      beat(1.5) {
        context.translateBy(x: 540, y: 850)
        context.rotate(by: -0.04)
        context.translateBy(x: -540, y: -850)
        context.setStrokeColor(inkColor); context.setLineWidth(8)
        context.stroke(CGRect(x: 80, y: 660, width: 920, height: 340))
        text(scene.reveal, rect: CGRect(x: 110, y: 695, width: 860, height: 270),
          fontSize: 130, minimum: 66, weight: .black, alignment: .center)
      }
      for (index, item) in scene.items.enumerated() {
        beat(2.1 + Double(index) * 0.18) {
          let x = 80 + CGFloat(index) * 310
          text(item.label, rect: CGRect(x: x, y: 1060, width: 290, height: 70),
            fontSize: 28, minimum: 24, weight: .semibold)
          text(item.value, rect: CGRect(x: x, y: 1130, width: 290, height: 120),
            fontSize: 64, minimum: 28, weight: .black)
        }
      }
    }
    beat(scene.duration - 2.4) {
      text(scene.payoff, rect: CGRect(x: 80, y: 1280, width: 920, height: 170), fontSize: 74, minimum: 46, weight: .black)
    }
    beat(1.6) {
      text(scene.detail, rect: CGRect(x: 80, y: 1460, width: 920, height: 100), fontSize: 34, minimum: 26, weight: .medium)
    }
    context.setFillColor(inkColor)
    text(scene.footnote, rect: CGRect(x: 80, y: 1580, width: 920, height: 100), fontSize: 26, minimum: 22, weight: .regular, alpha: 0.7)
  }
}

actor StoryExporter {
  static let shared = StoryExporter()
  private static let logger = Logger(subsystem: "com.jwgconsulting.pouchy", category: "StoryExport")
  private var busy = false
  private var cancelled = false
  private var activeWriter: AVAssetWriter?

  func cancel() { cancelled = true; activeWriter?.cancelWriting() }

  func export(json: String, format: String, reduced: Bool) async throws -> String {
    guard !busy else { throw StoryFailure.busy }
    guard format == "mp4" || format == "png" else { throw StoryFailure.invalidScene }
    let drawing = StoryDrawing(scene: try StoryScene.decode(json))
    busy = true
    cancelled = false
    defer { busy = false }
    let url = FileManager.default.temporaryDirectory.appendingPathComponent("pouchy-story-\(UUID().uuidString).\(format)")
    var completed = false
    defer {
      if !completed && FileManager.default.fileExists(atPath: url.path) {
        do { try FileManager.default.removeItem(at: url) }
        catch { Self.logger.error("Could not remove a partial story export: \((error as NSError).code)") }
      }
    }
    if format == "png" {
      let imageFormat = UIGraphicsImageRendererFormat()
      imageFormat.scale = 1
      imageFormat.opaque = true
      let image = UIGraphicsImageRenderer(size: CGSize(width: 1080, height: 1920), format: imageFormat).image { renderer in
        drawing.draw(in: renderer.cgContext, size: CGSize(width: 1080, height: 1920), time: drawing.scene.posterTime, reduced: reduced)
      }
      guard let data = image.pngData() else { throw StoryFailure.frame }
      try data.write(to: url, options: [.atomic, .completeFileProtection])
    } else {
      try await video(drawing, to: url, reduced: reduced)
    }
    try Task.checkCancellation()
    if cancelled { throw CancellationError() }
    try FileManager.default.setAttributes([.protectionKey: FileProtectionType.complete], ofItemAtPath: url.path)
    completed = true
    return url.absoluteString
  }

  private func video(_ drawing: StoryDrawing, to url: URL, reduced: Bool) async throws {
    let writer = try AVAssetWriter(outputURL: url, fileType: .mp4)
    activeWriter = writer
    defer { activeWriter = nil; if writer.status == .writing { writer.cancelWriting() } }
    writer.shouldOptimizeForNetworkUse = true
    let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
      AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: 1080, AVVideoHeightKey: 1920,
      AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: 6_000_000, AVVideoMaxKeyFrameIntervalKey: 30]
    ])
    input.expectsMediaDataInRealTime = false
    let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
      kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
      kCVPixelBufferWidthKey as String: 1080, kCVPixelBufferHeightKey as String: 1920,
      kCVPixelBufferCGImageCompatibilityKey as String: true, kCVPixelBufferCGBitmapContextCompatibilityKey as String: true
    ])
    guard writer.canAdd(input) else { throw StoryFailure.encoding }
    writer.add(input)
    guard writer.startWriting() else { throw writer.error ?? StoryFailure.encoding }
    writer.startSession(atSourceTime: .zero)
    guard let pool = adaptor.pixelBufferPool else { throw StoryFailure.frame }
    let started = Date()
    let frameCount = drawing.scene.durationMs * 30 / 1000
    for frame in 0..<frameCount {
      await Task.yield()
      try Task.checkCancellation()
      if cancelled { throw CancellationError() }
      guard Date().timeIntervalSince(started) < 45 else { throw StoryFailure.timeout }
      while !input.isReadyForMoreMediaData {
        if cancelled { throw CancellationError() }
        guard writer.status == .writing else { throw writer.error ?? StoryFailure.encoding }
        guard Date().timeIntervalSince(started) < 45 else { throw StoryFailure.timeout }
        try await Task.sleep(nanoseconds: 5_000_000)
      }
      try autoreleasepool {
        var pixelBuffer: CVPixelBuffer?
        guard CVPixelBufferPoolCreatePixelBuffer(kCFAllocatorDefault, pool, &pixelBuffer) == kCVReturnSuccess,
          let buffer = pixelBuffer else { throw StoryFailure.frame }
        CVPixelBufferLockBaseAddress(buffer, [])
        defer { CVPixelBufferUnlockBaseAddress(buffer, []) }
        guard let context = CGContext(data: CVPixelBufferGetBaseAddress(buffer), width: 1080, height: 1920,
          bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(buffer), space: CGColorSpaceCreateDeviceRGB(),
          bitmapInfo: CGBitmapInfo.byteOrder32Little.rawValue | CGImageAlphaInfo.premultipliedFirst.rawValue)
        else { throw StoryFailure.frame }
        context.translateBy(x: 0, y: 1920)
        context.scaleBy(x: 1, y: -1)
        drawing.draw(in: context, size: CGSize(width: 1080, height: 1920), time: Double(frame) / 30, reduced: reduced)
        guard adaptor.append(buffer, withPresentationTime: CMTime(value: Int64(frame), timescale: 30)) else {
          throw writer.error ?? StoryFailure.encoding
        }
      }
    }
    input.markAsFinished()
    writer.endSession(atSourceTime: CMTime(value: Int64(frameCount), timescale: 30))
    await writer.finishWriting()
    if cancelled { throw CancellationError() }
    guard writer.status == .completed else { throw writer.error ?? StoryFailure.encoding }
  }
}
