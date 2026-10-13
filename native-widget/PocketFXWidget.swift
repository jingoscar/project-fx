import SwiftUI
import WidgetKit

struct Snapshot: Decodable {
  let version: Int
  let source: String
  let home: String
  let quote: String
  let rateDate: String
  let tripId: String
  let spend: String?
  let updatedAt: String
}
struct Entry: TimelineEntry {
  let date: Date
  let snapshot: Snapshot?
  let unreadable: Bool
}
struct Provider: TimelineProvider {
  func placeholder(in context: Context) -> Entry { Entry(date: .now, snapshot: nil, unreadable: false) }
  func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) { completion(read()) }
  func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
    completion(Timeline(entries: [read()], policy: .after(Date.now.addingTimeInterval(3600))))
  }
  private func read() -> Entry {
    guard let group = Bundle.main.object(forInfoDictionaryKey: "PocketFXAppGroup") as? String,
          let url = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)?.appendingPathComponent("widget.json") else {
      return Entry(date: .now, snapshot: nil, unreadable: true)
    }
    guard FileManager.default.fileExists(atPath: url.path) else {
      return Entry(date: .now, snapshot: nil, unreadable: false)
    }
    do {
      let snapshot = try JSONDecoder().decode(Snapshot.self, from: Data(contentsOf: url))
      guard snapshot.version == 1 else { throw CocoaError(.fileReadCorruptFile) }
      return Entry(date: .now, snapshot: snapshot, unreadable: false)
    } catch {
      return Entry(date: .now, snapshot: nil, unreadable: true)
    }
  }
}
struct WidgetView: View {
  @Environment(\.widgetFamily) var family
  let entry: Entry
  private var deepLink: URL? {
    guard let snapshot = entry.snapshot else { return URL(string: "pocketfx://convert") }
    var url = URLComponents()
    url.scheme = "pocketfx"
    url.host = "convert"
    url.queryItems = [URLQueryItem(name: "trip", value: snapshot.tripId), URLQueryItem(name: "source", value: snapshot.source)]
    return url.url
  }
  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      HStack {
        Text("POCKETFX").font(.custom("Poppins-Medium", size: 10))
        Spacer()
        Image(systemName: "arrow.left.arrow.right").foregroundStyle(.blue)
      }
      if let snapshot = entry.snapshot {
        Text("1 \(snapshot.source)").font(.custom("Poppins-Regular", size: 12))
        Text(snapshot.quote).font(.custom("Poppins-SemiBold", size: 22)).minimumScaleFactor(0.7).lineLimit(1)
        Text(snapshot.rateDate.isEmpty ? "Open app for a rate" : "Reference: \(snapshot.rateDate)")
          .font(.custom("Poppins-Regular", size: 10)).foregroundStyle(.secondary)
        if family == .systemMedium, let spend = snapshot.spend {
          Text("Trip spend: \(spend)").font(.custom("Poppins-Medium", size: 12)).privacySensitive()
        }
      } else {
        Text(entry.unreadable ? "Open app to refresh" : "Ready when you are.")
          .font(.custom("Poppins-SemiBold", size: 20))
        Text("Tap to convert.").font(.custom("Poppins-Regular", size: 12))
      }
    }
    .widgetURL(deepLink)
    .containerBackground(.white, for: .widget)
  }
}
@main
struct PocketFXWidget: Widget {
  let kind = "PocketFXWidget"
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: kind, provider: Provider()) { WidgetView(entry: $0) }
      .configurationDisplayName("PocketFX")
      .description("Your saved reference rate. One tap to convert.")
      .supportedFamilies([.systemSmall, .systemMedium])
  }
}
