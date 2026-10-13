import AppKit
import CoreText
import ImageIO
import UniformTypeIdentifiers

let root = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
let fontURL = root.appendingPathComponent("assets/fonts/Poppins-SemiBold.ttf")
CTFontManagerRegisterFontsForURL(fontURL as CFURL, .process, nil)
let context = CGContext(data: nil, width: 1024, height: 1024, bitsPerComponent: 8,
  bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
context.setFillColor(CGColor(gray: 0.067, alpha: 1))
context.fill(CGRect(x: 0, y: 0, width: 1024, height: 1024))
let font = CTFontCreateWithName("Poppins-SemiBold" as CFString, 450, nil)
let attributes: [NSAttributedString.Key: Any] = [
  NSAttributedString.Key(kCTFontAttributeName as String): font,
  NSAttributedString.Key(kCTForegroundColorAttributeName as String): CGColor(gray: 1, alpha: 1),
  NSAttributedString.Key(kCTKernAttributeName as String): -25
]
let line = CTLineCreateWithAttributedString(NSAttributedString(string: "FX", attributes: attributes))
let width = CTLineGetTypographicBounds(line, nil, nil, nil)
context.textPosition = CGPoint(x: (1024 - width) / 2, y: 330)
CTLineDraw(line, context)
context.setFillColor(CGColor(red: 0, green: 0.333, blue: 0.91, alpha: 1))
context.fillEllipse(in: CGRect(x: 770, y: 760, width: 100, height: 100))
let image = context.makeImage()!
func write(_ url: URL) throws {
  guard let destination = CGImageDestinationCreateWithURL(url as CFURL, UTType.png.identifier as CFString, 1, nil) else {
    throw CocoaError(.fileWriteUnknown)
  }
  CGImageDestinationAddImage(destination, image, nil)
  guard CGImageDestinationFinalize(destination) else { throw CocoaError(.fileWriteUnknown) }
}
try write(root.appendingPathComponent("assets/icon.png"))
try write(root.appendingPathComponent("assets/favicon.png"))
let native = root.appendingPathComponent("ios/PocketFX/Images.xcassets/AppIcon.appiconset/App-Icon-1024x1024@1x.png")
if FileManager.default.fileExists(atPath: native.deletingLastPathComponent().path) { try write(native) }
print("Generated original PocketFX app icon.")
