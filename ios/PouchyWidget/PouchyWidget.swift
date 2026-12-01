import AppIntents
import SwiftUI
import WidgetKit

// MARK: - Snapshot written by the app (version 2)

struct CategorySpend: Decodable, Hashable {
  let name: String
  let amount: String
}
struct SavedPair: Decodable {
  let source: String
  let home: String
  let value: String?
  let date: String?
  let previous: String?
  let tint: String?
}
struct TripCard: Decodable {
  let id: String
  let name: String
  let tint: String
  let home: String
  let stage: String
  let status: String
  let dates: String
  let spend: String?
  let daily: String?
  let categories: [CategorySpend]
  let flags: [String]?
}
struct EverydayDay: Decodable {
  let date: String
  let value: Double
  let count: Int
}
struct Everyday: Decodable {
  let home: String
  let days: [EverydayDay]
}
struct Snapshot: Decodable {
  let version: Int
  let everyday: Everyday?
  let source: String
  let home: String
  let tripId: String
  let pro: Bool
  let pairs: [SavedPair]
  let trips: [TripCard]
  let flags: [String: String]?
}
enum Store {
  enum Load { case missing, unreadable, ready(Snapshot) }
  static func load() -> Load {
    guard let group = Bundle.main.object(forInfoDictionaryKey: "PouchyAppGroup") as? String,
          let url = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)?.appendingPathComponent("widget.json") else {
      return .unreadable
    }
    guard FileManager.default.fileExists(atPath: url.path) else { return .missing }
    guard let snapshot = try? JSONDecoder().decode(Snapshot.self, from: Data(contentsOf: url)), snapshot.version == 2 else { return .unreadable }
    return .ready(snapshot)
  }
  static var snapshot: Snapshot? {
    if case .ready(let snapshot) = load() { return snapshot }
    return nil
  }
}

// MARK: - Configuration

private func isCurrency(_ code: String) -> Bool { code.count == 3 && code.allSatisfy { $0.isASCII && $0.isUppercase } }

struct PairEntity: AppEntity {
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Rate"
  static let defaultQuery = PairQuery()
  let source: String
  let home: String
  var id: String { "\(source)-\(home)" }
  var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(source) to \(home)") }

  init(source: String, home: String) {
    self.source = source
    self.home = home
  }
  init?(id: String) {
    let parts = id.split(separator: "-").map(String.init)
    guard parts.count == 2, isCurrency(parts[0]), isCurrency(parts[1]) else { return nil }
    self.init(source: parts[0], home: parts[1])
  }
}
struct PairQuery: EntityQuery {
  func entities(for identifiers: [String]) async throws -> [PairEntity] { identifiers.compactMap(PairEntity.init(id:)) }
  func suggestedEntities() async throws -> [PairEntity] {
    (Store.snapshot?.pairs ?? []).map { PairEntity(source: $0.source, home: $0.home) }
  }
}
struct TripEntity: AppEntity {
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Trip"
  static let defaultQuery = TripQuery()
  let id: String
  let name: String
  var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(name)") }
}
struct TripQuery: EntityQuery {
  func entities(for identifiers: [String]) async throws -> [TripEntity] { all().filter { identifiers.contains($0.id) } }
  func suggestedEntities() async throws -> [TripEntity] { all() }
  private func all() -> [TripEntity] { (Store.snapshot?.trips ?? []).map { TripEntity(id: $0.id, name: $0.name) } }
}
struct RateIntent: WidgetConfigurationIntent {
  static let title: LocalizedStringResource = "Rate"
  static let description: IntentDescription? = IntentDescription("Leave Rate empty to follow the converter, and Trip empty to follow your current trip.")
  @Parameter(title: "Rate") var pair: PairEntity?
  @Parameter(title: "Trip") var trip: TripEntity?
}
struct TripIntent: WidgetConfigurationIntent {
  static let title: LocalizedStringResource = "Trip"
  static let description: IntentDescription? = IntentDescription("Leave Trip empty to follow your current trip.")
  @Parameter(title: "Trip") var trip: TripEntity?
}

// MARK: - Timeline

struct Quote {
  let value: Double
  let date: String
  var previous: Double? = nil
  // Market convention, like the app: up when the latest rate is above the previous published one.
  var trend: Int? {
    guard let previous, !date.isEmpty else { return nil }
    return value > previous ? 1 : value < previous ? -1 : 0
  }
}
struct RateInfo {
  let source: String
  let home: String
  let tint: String?
  let quote: Quote?
  var flags: [String] = []
}
struct Entry: TimelineEntry {
  var date = Date.now
  var load = Load.missing
  var pro = false
  var rate: RateInfo?
  var trip: TripCard?
  var everyday: Everyday?
  enum Load { case missing, unreadable, ready }
}
private struct RateResponse: Decodable {
  let date: String
  let base: String
  let quote: String
  let rate: Double
}
// The same daily reference the app uses, so the widget stays current without opening the app.
private func fetchQuote(_ source: String, _ home: String, on date: String? = nil) async -> Quote? {
  if source == home { return Quote(value: 1, date: "") }
  guard let url = URL(string: "https://api.frankfurter.dev/v2/rate/\(source)/\(home)\(date.map { "?date=\($0)" } ?? "")"),
        let result = try? await URLSession.shared.data(for: URLRequest(url: url, timeoutInterval: 8)),
        (result.1 as? HTTPURLResponse)?.statusCode == 200,
        let body = try? JSONDecoder().decode(RateResponse.self, from: result.0),
        body.base == source, body.quote == home, body.rate.isFinite, body.rate > 0 else { return nil }
  return Quote(value: body.rate, date: body.date)
}
private func makeEntry(pair: PairEntity?, trip: TripEntity?, online: Bool) async -> Entry {
  let snapshot: Snapshot
  switch Store.load() {
  case .missing: return Entry()
  case .unreadable: return Entry(load: .unreadable)
  case .ready(let loaded): snapshot = loaded
  }
  let source = pair?.source ?? snapshot.source
  let home = pair?.home ?? snapshot.home
  let saved = snapshot.pairs.first { $0.source == source && $0.home == home }
  let savedQuote = saved?.value.flatMap { Double($0) }.map { Quote(value: $0, date: saved?.date ?? "", previous: saved?.previous.flatMap { Double($0) }) }
  var quote = savedQuote ?? (source == home ? Quote(value: 1, date: "") : nil)
  if online, var fresh = await fetchQuote(source, home) {
    // The day before the latest observation returns the previous published rate (Friday's on a Monday).
    if let day = dayBefore(fresh.date), let before = await fetchQuote(source, home, on: day), before.date < fresh.date {
      fresh.previous = before.value
    } else if savedQuote?.date == fresh.date {
      fresh.previous = savedQuote?.previous
    }
    quote = fresh
  }
  let card = snapshot.trips.first { $0.id == (trip?.id ?? snapshot.tripId) }
  let flags = [source, home].compactMap { snapshot.flags?[$0] }
  return Entry(load: .ready, pro: snapshot.pro, rate: RateInfo(source: source, home: home, tint: saved?.tint, quote: quote, flags: flags), trip: card)
}
private let refresh: TimeInterval = 3 * 3600

struct RateProvider: AppIntentTimelineProvider {
  func placeholder(in context: Context) -> Entry { .sample }
  func snapshot(for configuration: RateIntent, in context: Context) async -> Entry {
    context.isPreview ? .sample : await makeEntry(pair: configuration.pair, trip: configuration.trip, online: false)
  }
  func timeline(for configuration: RateIntent, in context: Context) async -> Timeline<Entry> {
    Timeline(entries: [await makeEntry(pair: configuration.pair, trip: configuration.trip, online: true)], policy: .after(.now.addingTimeInterval(refresh)))
  }
}
struct TripProvider: AppIntentTimelineProvider {
  func placeholder(in context: Context) -> Entry { .sample }
  func snapshot(for configuration: TripIntent, in context: Context) async -> Entry {
    context.isPreview ? .sample : await makeEntry(pair: nil, trip: configuration.trip, online: false)
  }
  func timeline(for configuration: TripIntent, in context: Context) async -> Timeline<Entry> {
    Timeline(entries: [await makeEntry(pair: nil, trip: configuration.trip, online: false)], policy: .after(.now.addingTimeInterval(refresh)))
  }
}
extension Entry {
  static let sample = Entry(load: .ready, pro: true,
    rate: RateInfo(source: "JPY", home: "SGD", tint: "#D02F45", quote: Quote(value: 0.0089, date: "2026-11-06", previous: 0.0088), flags: ["jp", "sg"]),
    trip: TripCard(id: "", name: "Eight days in Japan", tint: "#D02F45", home: "SGD", stage: "active", status: "Day 3 of 8",
                   dates: "4 Nov – 11 Nov", spend: "SGD 412.60", daily: "SGD 84.10", categories: [CategorySpend(name: "Food", amount: "SGD 168.20"), CategorySpend(name: "Stay", amount: "SGD 154.40"), CategorySpend(name: "Transport", amount: "SGD 90.00")], flags: ["jp"]),
    everyday: Everyday(home: "SGD", days: [18.4, 6.2, 32.9, 0, 12.5, 44.1, 23.8].enumerated().map { i, value in
      EverydayDay(date: dayKey(Calendar.current.date(byAdding: .day, value: i - 6, to: .now)!), value: value, count: value > 0 ? 2 : 0)
    }))
}

struct EverydayProvider: TimelineProvider {
  func placeholder(in context: Context) -> Entry { .sample }
  func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) { completion(context.isPreview ? .sample : load(.now)) }
  // A second entry at midnight starts the new day at zero even if Pouchy isn't opened.
  func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
    let midnight = Calendar.current.startOfDay(for: .now.addingTimeInterval(86400))
    completion(Timeline(entries: [load(.now), load(midnight)], policy: .atEnd))
  }
  private func load(_ date: Date) -> Entry {
    switch Store.load() {
    case .missing: return Entry(date: date)
    case .unreadable: return Entry(date: date, load: .unreadable)
    case .ready(let snapshot): return Entry(date: date, load: .ready, pro: snapshot.pro, everyday: snapshot.everyday)
    }
  }
}


// Keep the text surface dark even when a destination supplies a very pale tint.
struct Backdrop: View {
  let hex: String?
  var body: some View {
    let color = Self.parse(hex) ?? (0.28, 0.32, 0.46)
    let brightness = color.0 * 0.2126 + color.1 * 0.7152 + color.2 * 0.0722
    let strength = min(1, 0.32 / max(brightness, 0.01))
    let rgb = (color.0 * strength, color.1 * strength, color.2 * strength)
    ZStack {
      LinearGradient(colors: [Color(red: rgb.0 * 0.48, green: rgb.1 * 0.48, blue: rgb.2 * 0.48),
                              Color(red: 0.055, green: 0.065, blue: 0.095)],
                     startPoint: .topLeading, endPoint: .bottomTrailing)
      RadialGradient(colors: [Color(red: rgb.0, green: rgb.1, blue: rgb.2).opacity(0.45), .clear],
                     center: .topTrailing, startRadius: 0, endRadius: 260)
      GeometryReader { box in
        Circle().strokeBorder(.white.opacity(0.07), lineWidth: 1)
          .frame(width: box.size.width * 0.9, height: box.size.width * 0.9)
          .offset(x: box.size.width * 0.55, y: -box.size.width * 0.25)
      }
    }.clipped().accessibilityHidden(true)
  }
  static func parse(_ hex: String?) -> (Double, Double, Double)? {
    guard let hex, hex.count == 7, hex.hasPrefix("#"), let value = UInt32(hex.dropFirst(), radix: 16) else { return nil }
    return (Double((value >> 16) & 0xFF) / 255, Double((value >> 8) & 0xFF) / 255, Double(value & 0xFF) / 255)
  }
}
private struct Eyebrow: View {
  let text: String
  let symbol: String
  var flags: [String] = []
  var body: some View {
    HStack(spacing: 6) {
      if !flags.isEmpty { FlagStack(codes: flags) }
      Text(text.uppercased()).font(.system(size: 10, weight: .semibold)).tracking(1.3)
        .foregroundStyle(.white.opacity(0.8)).lineLimit(1).minimumScaleFactor(0.8)
      Spacer(minLength: 0)
      IconChip(symbol: symbol)
    }
  }
}
private struct IconChip: View {
  let symbol: String
  var body: some View {
    Image(systemName: symbol).font(.system(size: 10, weight: .semibold)).foregroundStyle(.white.opacity(0.8))
      .frame(width: 22, height: 22)
      .background(Circle().strokeBorder(.white.opacity(0.24), lineWidth: 1))
      .accessibilityHidden(true)
  }
}
// The app's flat circle flags, bundled by scripts/wire-widget.rb; Wise-style ring so pale flags keep their edge.
private struct FlagView: View {
  let code: String
  var size: CGFloat = 20
  var body: some View {
    if let path = Bundle.main.path(forResource: "flag-\(code)", ofType: "webp", inDirectory: "Flags"), let image = UIImage(contentsOfFile: path) {
      Image(uiImage: image).resizable().frame(width: size, height: size).clipShape(Circle())
        .overlay(Circle().strokeBorder(.white.opacity(0.5), lineWidth: 1))
        .accessibilityHidden(true)
    }
  }
}
private struct FlagStack: View {
  let codes: [String]
  var size: CGFloat = 20
  var body: some View {
    HStack(spacing: -size / 3) {
      ForEach(Array(codes.prefix(3).enumerated()), id: \.offset) { _, code in FlagView(code: code, size: size) }
    }
  }
}
private let categorySymbols = ["Food": "fork.knife", "Transport": "tram.fill", "Stay": "bed.double.fill",
                               "Experiences": "sparkles", "Shopping": "bag.fill", "Other": "square.grid.2x2.fill"]
// Small rates read badly as "1 JPY = S$0.01", so the widget scales up to the first amount worth reading.
private func unit(for value: Double) -> Double { value >= 0.1 ? 1 : pow(10, ceil(-log10(value))) }
// Same style as the app: code first, the device's number format, each currency's own decimals.
private func money(_ value: Double, _ code: String) -> String {
  "\(code) \(amount(value, code))"
}
private func amount(_ value: Double, _ code: String) -> String {
  let digits = ["JPY", "KRW", "VND"].contains(code) ? 0 : ["KWD", "BHD"].contains(code) ? 3 : 2
  return value.formatted(.number.precision(.fractionLength(digits)))
}
private struct Amount: View {
  let value: Double
  let code: String
  var size: CGFloat = 38
  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      Text(code).font(.system(size: 11, weight: .semibold)).tracking(1).foregroundStyle(.white.opacity(0.8))
      Text(amount(value, code)).font(.system(size: size, weight: .semibold, design: .rounded))
        .monospacedDigit().tracking(-1).foregroundStyle(.white).lineLimit(1).minimumScaleFactor(0.5)
        .contentTransition(.numericText(value: value))
    }.accessibilityElement(children: .ignore).accessibilityLabel(money(value, code))
  }
}
private func dayBefore(_ date: String) -> String? {
  guard let day = try? Date("\(date)T12:00:00Z", strategy: .iso8601) else { return nil }
  return day.addingTimeInterval(-86400).formatted(.iso8601.year().month().day())
}
private func trendSymbol(_ trend: Int?) -> String {
  trend == 1 ? "arrowtriangle.up.fill" : trend == -1 ? "arrowtriangle.down.fill" : "minus"
}
private func trendLabel(_ trend: Int?) -> String {
  trend == 1 ? "Up since the previous rate" : trend == -1 ? "Down since the previous rate" : trend == 0 ? "Unchanged since the previous rate" : "No earlier rate to compare"
}
// Green up, red down, grey dash. A white disc keeps the colours readable on any trip tint.
private struct TrendMark: View {
  let trend: Int?
  var body: some View {
    Image(systemName: trendSymbol(trend))
      .font(.system(size: 8, weight: .bold))
      .foregroundStyle(trend == 1 ? Color.green : trend == -1 ? Color.red : Color.gray)
      .frame(width: 16, height: 16)
      .background(Circle().fill(.white.opacity(0.92)))
      .accessibilityLabel(trendLabel(trend))
  }
}
private func referenceDay(_ date: String) -> String {
  guard let day = try? Date("\(date)T12:00:00Z", strategy: .iso8601) else { return date }
  return day.formatted(.dateTime.day().month(.abbreviated))
}
private func link(_ host: String, _ items: [String: String?]) -> URL? {
  var url = URLComponents()
  url.scheme = "pouchy"
  url.host = host
  url.queryItems = items.compactMap { key, value in value.map { URLQueryItem(name: key, value: $0) } }
  return url.url
}
private func tripLink(_ trip: TripCard) -> URL? { link("trip", ["trip": trip.id]) }

private struct RateBlock: View {
  let rate: RateInfo
  var compact = false
  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      HStack(spacing: 6) {
        FlagStack(codes: rate.flags, size: 24)
        Spacer(minLength: 0)
        Text("RATE").font(.system(size: 9, weight: .bold)).tracking(1.4).foregroundStyle(.white.opacity(0.7))
          .widgetAccentable()
      }
      Spacer(minLength: 0)
      VStack(alignment: .leading, spacing: 4) {
        if let quote = rate.quote {
          let base = unit(for: quote.value)
          Text("\(base.formatted()) \(rate.source) =").font(.system(size: 12, weight: .medium))
            .foregroundStyle(.white.opacity(0.85)).lineLimit(1).minimumScaleFactor(0.7)
          Amount(value: base * quote.value, code: rate.home, size: compact ? 32 : 38)
          HStack(spacing: 5) {
            if rate.source != rate.home { TrendMark(trend: quote.trend) }
            Text(quote.date.isEmpty ? "Same currency" : "Reference · \(referenceDay(quote.date))")
              .font(.system(size: 9, weight: .medium)).foregroundStyle(.white.opacity(0.75))
              .lineLimit(1).minimumScaleFactor(0.8)
          }
        } else {
          Text("\(rate.source) → \(rate.home)").font(.system(size: 19, weight: .semibold)).foregroundStyle(.white)
            .lineLimit(1).minimumScaleFactor(0.7)
          Text("Open Pouchy for a rate").font(.system(size: 11)).foregroundStyle(.white.opacity(0.8))
        }
      }
    }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
  }
}
// A pocket conversion table: the amounts a traveller actually reads off price tags.
private struct CheatSheet: View {
  let rate: RateInfo
  var body: some View {
    if let quote = rate.quote {
      let base = unit(for: quote.value)
      VStack(alignment: .leading, spacing: 9) {
        Text("QUICK CONVERT").font(.system(size: 9, weight: .bold)).tracking(1.1).foregroundStyle(.white.opacity(0.7))
          .lineLimit(1).minimumScaleFactor(0.8)
        ForEach([1.0, 5, 10, 50], id: \.self) { multiple in
          HStack(spacing: 4) {
            Text("\((base * multiple).formatted()) \(rate.source)").font(.system(size: 11)).foregroundStyle(.white.opacity(0.8))
              .lineLimit(1).minimumScaleFactor(0.6)
            Spacer(minLength: 6)
            Text(money(base * multiple * quote.value, rate.home))
              .font(.system(size: 11, weight: .semibold, design: .rounded)).monospacedDigit()
              .foregroundStyle(.white).lineLimit(1).minimumScaleFactor(0.6)
              .contentTransition(.numericText(value: quote.value))
          }.accessibilityElement(children: .combine)
        }
      }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .center)
    }
  }
}
private struct TripBlock: View {
  let trip: TripCard
  var detailed = false
  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      HStack(spacing: 6) {
        FlagStack(codes: trip.flags ?? [], size: 22)
        Text(trip.status).font(.system(size: 10, weight: .semibold)).foregroundStyle(.white.opacity(0.85))
          .lineLimit(1).minimumScaleFactor(0.7).layoutPriority(1).widgetAccentable()
        Spacer(minLength: 0)
      }
      Text(trip.name).font(.system(size: detailed ? 23 : 19, weight: .semibold))
        .tracking(-0.5).foregroundStyle(.white).lineLimit(2).minimumScaleFactor(0.75).privacySensitive()
      Spacer(minLength: 0)
      VStack(alignment: .leading, spacing: 4) {
        if let spend = trip.spend {
          Text("TOTAL SPENT").font(.system(size: 8, weight: .bold)).tracking(1.2).foregroundStyle(.white.opacity(0.65))
          Text(spend).font(.system(size: detailed ? 27 : 23, weight: .semibold, design: .rounded)).monospacedDigit()
            .foregroundStyle(.white).minimumScaleFactor(0.5).lineLimit(1).privacySensitive()
        }
        if let daily = trip.daily {
          Text("\(daily) a day left").font(.system(size: 10, weight: .medium))
            .foregroundStyle(.white.opacity(0.85)).lineLimit(1).minimumScaleFactor(0.7).privacySensitive()
        } else if trip.spend == nil {
          Text(trip.dates).font(.system(size: 11)).foregroundStyle(.white.opacity(0.8)).lineLimit(2)
        }
      }
    }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading).multilineTextAlignment(.leading)
  }
}
private struct CategoryRow: View {
  let item: CategorySpend
  var body: some View {
    HStack(spacing: 6) {
      Image(systemName: categorySymbols[item.name] ?? "circle.fill").font(.system(size: 10, weight: .semibold))
        .foregroundStyle(.white.opacity(0.8)).frame(width: 14).accessibilityHidden(true)
      Text(item.name).font(.system(size: 11)).foregroundStyle(.white.opacity(0.8)).lineLimit(1).minimumScaleFactor(0.7)
      Spacer(minLength: 4)
      Text(item.amount).font(.system(size: 11, weight: .semibold, design: .rounded)).monospacedDigit()
        .foregroundStyle(.white).lineLimit(1).minimumScaleFactor(0.7).privacySensitive()
    }.accessibilityElement(children: .combine)
  }
}
private struct Message: View {
  let title: String
  let detail: String
  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      Eyebrow(text: "Pouchy", symbol: "arrow.left.arrow.right")
      Spacer(minLength: 0)
      Text(title).font(.system(size: 24, weight: .semibold)).tracking(-0.6).foregroundStyle(.white).minimumScaleFactor(0.7)
      Text(detail).font(.system(size: 12)).foregroundStyle(.white.opacity(0.8))
    }.frame(maxWidth: .infinity, alignment: .leading).multilineTextAlignment(.leading)
  }
}
private func emptyMessage(_ entry: Entry) -> Message {
  entry.load == .unreadable
    ? Message(title: "Open Pouchy", detail: "to refresh this widget.")
    : Message(title: "Ready when you are.", detail: "Tap to convert.")
}

// MARK: - Rate widget

struct RateView: View {
  @Environment(\.widgetFamily) var family
  let entry: Entry
  private var lockScreen: Bool { family == .accessoryRectangular || family == .accessoryInline }
  // Large and Lock Screen widgets are part of Pro; small and medium stay free.
  private var locked: Bool { entry.load == .ready && (family == .systemLarge || lockScreen) && !entry.pro }
  private var showsTrip: Bool { family != .systemSmall && entry.trip != nil }
  private var tint: String? { showsTrip ? entry.trip?.tint : entry.rate?.tint }

  var body: some View {
    content
      .widgetURL(link("convert", ["source": entry.rate?.source, "trip": entry.trip?.id]))
      .containerBackground(for: .widget) { if lockScreen { Color.clear } else { Backdrop(hex: tint) } }
  }
  @ViewBuilder private var content: some View {
    if locked {
      lockedView
    } else if let rate = entry.rate {
      switch family {
      case .accessoryInline:
        // Lock Screen widgets are monochrome, so the arrow's shape carries the direction.
        Label(inline(rate), systemImage: hasTrend(rate) ? trendSymbol(rate.quote?.trend) : "arrow.left.arrow.right")
      case .accessoryRectangular:
        VStack(alignment: .leading, spacing: 3) {
          HStack(spacing: 5) {
            Text(inline(rate)).font(.system(size: 16, weight: .semibold, design: .rounded)).monospacedDigit()
              .minimumScaleFactor(0.6).lineLimit(1).widgetAccentable()
            if hasTrend(rate) { Image(systemName: trendSymbol(rate.quote?.trend)).font(.system(size: 9, weight: .bold)).accessibilityLabel(trendLabel(rate.quote?.trend)) }
          }
          if let trip = entry.trip {
            Text(trip.daily.map { "\($0) a day left" } ?? trip.status).font(.system(size: 11, weight: .medium))
              .lineLimit(1).minimumScaleFactor(0.7).privacySensitive()
          }
        }.frame(maxWidth: .infinity, alignment: .leading)
      case .systemMedium:
        HStack(spacing: 12) {
          RateBlock(rate: rate, compact: showsTrip)
          Rectangle().fill(.white.opacity(0.16)).frame(width: 1).accessibilityHidden(true)
          if let trip = entry.trip {
            Link(destination: tripLink(trip) ?? URL(string: "pouchy://trip")!) { TripBlock(trip: trip) }
          } else {
            CheatSheet(rate: rate)
          }
        }
      case .systemLarge:
        VStack(alignment: .leading, spacing: 16) {
          HStack(spacing: 16) { RateBlock(rate: rate); CheatSheet(rate: rate) }
          Rectangle().fill(.white.opacity(0.16)).frame(height: 1).accessibilityHidden(true)
          if let trip = entry.trip {
            Link(destination: tripLink(trip) ?? URL(string: "pouchy://trip")!) {
              HStack(spacing: 16) {
                TripBlock(trip: trip, detailed: true)
                if !trip.categories.isEmpty {
                  VStack(alignment: .leading, spacing: 12) {
                    Text("BY CATEGORY").font(.system(size: 9, weight: .bold)).tracking(1.1).foregroundStyle(.white.opacity(0.7))
                    ForEach(trip.categories, id: \.self) { item in CategoryRow(item: item) }
                  }.frame(maxWidth: .infinity, alignment: .leading)
                }
              }
            }
          } else {
            Text("Choose a trip in this widget\u{2019}s settings, or start one in Pouchy.")
              .font(.system(size: 13)).foregroundStyle(.white.opacity(0.8)).frame(maxHeight: .infinity, alignment: .top)
          }
        }
      default:
        RateBlock(rate: rate)
      }
    } else if lockScreen {
      Label(entry.load == .unreadable ? "Open Pouchy" : "Pouchy", systemImage: "arrow.left.arrow.right")
    } else {
      emptyMessage(entry)
    }
  }
  private func hasTrend(_ rate: RateInfo) -> Bool { rate.quote != nil && rate.source != rate.home }
  private func inline(_ rate: RateInfo) -> String {
    guard let quote = rate.quote else { return "\(rate.source) \u{2192} \(rate.home)" }
    let base = unit(for: quote.value)
    return "\(base.formatted()) \(rate.source) = \(money(base * quote.value, rate.home))"
  }
  @ViewBuilder private var lockedView: some View {
    if family == .accessoryInline {
      Label("Pouchy Pro", systemImage: "sparkles")
    } else if family == .accessoryRectangular {
      VStack(alignment: .leading, spacing: 1) {
        Label("Pouchy Pro", systemImage: "sparkles").font(.system(size: 14, weight: .semibold))
        Text("Unlock in the app").font(.system(size: 11))
      }.frame(maxWidth: .infinity, alignment: .leading)
    } else {
      Message(title: "Your whole trip, at a glance.", detail: "The large widget is part of Pouchy Pro. Tap to open the app.")
    }
  }
}

// MARK: - Trip widget

struct TripView: View {
  @Environment(\.widgetFamily) var family
  let entry: Entry
  var body: some View {
    content
      .widgetURL(entry.trip.flatMap(tripLink) ?? URL(string: "pouchy://convert"))
      .containerBackground(for: .widget) { Backdrop(hex: entry.trip?.tint) }
  }
  @ViewBuilder private var content: some View {
    if let trip = entry.trip {
      if family == .systemMedium {
        HStack(spacing: 12) {
          TripBlock(trip: trip)
          Rectangle().fill(.white.opacity(0.16)).frame(width: 1).accessibilityHidden(true)
          VStack(alignment: .leading, spacing: 10) {
            Text("ITINERARY").font(.system(size: 9, weight: .bold)).tracking(1.3).foregroundStyle(.white.opacity(0.7))
            Text(trip.dates).font(.system(size: 13, weight: .medium)).foregroundStyle(.white.opacity(0.9))
              .lineLimit(2).minimumScaleFactor(0.8).fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
            ForEach(trip.categories, id: \.self) { item in CategoryRow(item: item) }
          }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        }
      } else {
        TripBlock(trip: trip)
      }
    } else if entry.load == .ready {
      Message(title: "No trip yet.", detail: "Start one in Pouchy, then pick it here.")
    } else {
      emptyMessage(entry)
    }
  }
}

// MARK: - Everyday widget

private func dayKey(_ date: Date) -> String {
  let c = Calendar.current.dateComponents([.year, .month, .day], from: date)
  return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
}
private struct Day: Identifiable {
  let id: String
  let initial: String
  let value: Double
  let count: Int
  let today: Bool
}
// The week ending on the entry's own day, so a stale snapshot still rolls over at midnight.
private func week(_ everyday: Everyday, ending date: Date) -> [Day] {
  let calendar = Calendar.current
  return (0..<7).map { i in
    let day = calendar.date(byAdding: .day, value: i - 6, to: date)!
    let key = dayKey(day)
    let saved = everyday.days.first { $0.date == key }
    return Day(id: key, initial: day.formatted(.dateTime.weekday(.narrow)), value: saved?.value ?? 0, count: saved?.count ?? 0, today: i == 6)
  }
}
private struct TodayBlock: View {
  let home: String
  let today: Day
  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      Eyebrow(text: "Everyday", symbol: "creditcard.fill")
      Spacer(minLength: 0)
      VStack(alignment: .leading, spacing: 4) {
        Text("Spent today").font(.system(size: 12, weight: .medium)).foregroundStyle(.white.opacity(0.85))
        Amount(value: today.value, code: home, size: 38).privacySensitive()
        Text(today.count == 0 ? "Nothing yet" : today.count == 1 ? "1 purchase" : "\(today.count) purchases")
          .font(.system(size: 10, weight: .medium)).foregroundStyle(.white.opacity(0.75)).lineLimit(1)
      }
    }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
  }
}
private struct WeekChart: View {
  let home: String
  let days: [Day]
  var body: some View {
    let peak = max(days.map(\.value).max() ?? 0, 0.01)
    VStack(alignment: .leading, spacing: 8) {
      VStack(alignment: .leading, spacing: 3) {
        Text("LAST 7 DAYS").font(.system(size: 9, weight: .bold)).tracking(1.2).foregroundStyle(.white.opacity(0.7))
        Text(money(days.reduce(0) { $0 + $1.value }, home)).font(.system(size: 19, weight: .semibold, design: .rounded))
          .monospacedDigit().foregroundStyle(.white)
          .minimumScaleFactor(0.6).lineLimit(1).privacySensitive()
      }
      HStack(alignment: .bottom, spacing: 6) {
        ForEach(days) { day in
          VStack(spacing: 4) {
            GeometryReader { box in
              // Empty days keep a short stub so the week still reads as seven slots.
              RoundedRectangle(cornerRadius: 4, style: .continuous)
                .fill(day.today ? Color(red: 0.6, green: 0.88, blue: 1) : .white.opacity(0.3))
                .widgetAccentable(day.today)
                .frame(height: max(4, box.size.height * day.value / peak)).frame(maxHeight: .infinity, alignment: .bottom)
            }
            Text(day.initial).font(.system(size: 9, weight: day.today ? .bold : .regular))
              .foregroundStyle(.white.opacity(day.today ? 1 : 0.7))
          }.frame(maxWidth: .infinity).accessibilityElement(children: .ignore)
            .accessibilityLabel("\(referenceDay(day.id))\(day.today ? ", today" : ""): \(money(day.value, home)), \(day.count) purchases")
        }
      }.frame(maxHeight: .infinity).privacySensitive()
    }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
  }
}
struct EverydayView: View {
  @Environment(\.widgetFamily) var family
  let entry: Entry
  var body: some View {
    content
      .widgetURL(URL(string: "pouchy://everyday"))
      .containerBackground(for: .widget) { Backdrop(hex: "#4664D8") }
  }
  @ViewBuilder private var content: some View {
    if let everyday = entry.everyday {
      let days = week(everyday, ending: entry.date)
      if family == .systemMedium {
        HStack(spacing: 16) {
          TodayBlock(home: everyday.home, today: days[6])
          WeekChart(home: everyday.home, days: days)
        }
      } else {
        TodayBlock(home: everyday.home, today: days[6])
      }
    } else if entry.load == .ready && !entry.pro {
      Message(title: "Everyday is Pro", detail: "Unlock it in Pouchy to see your spending week.")
    } else if entry.load == .ready {
      Message(title: "Open Pouchy", detail: "to start tracking everyday spending.")
    } else {
      emptyMessage(entry)
    }
  }
}

// MARK: - Widgets

struct RateWidget: Widget {
  // Kept from the original static widget so placed widgets survive the update.
  let kind = "PouchyWidget"
  var body: some WidgetConfiguration {
    AppIntentConfiguration(kind: kind, intent: RateIntent.self, provider: RateProvider()) { RateView(entry: $0) }
      .configurationDisplayName("Rate")
      .description("A saved rate, refreshed through the day. Medium and large add a trip.")
      .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .accessoryRectangular, .accessoryInline])
  }
}
struct TripWidget: Widget {
  let kind = "PouchyTrip"
  var body: some WidgetConfiguration {
    AppIntentConfiguration(kind: kind, intent: TripIntent.self, provider: TripProvider()) { TripView(entry: $0) }
      .configurationDisplayName("Trip")
      .description("One trip, one tap away.")
      .supportedFamilies([.systemSmall, .systemMedium])
  }
}
struct EverydayWidget: Widget {
  let kind = "PouchyEveryday"
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: kind, provider: EverydayProvider()) { EverydayView(entry: $0) }
      .configurationDisplayName("Everyday")
      .description("Today\u{2019}s spending outside your trips. Medium adds the last 7 days.")
      .supportedFamilies([.systemSmall, .systemMedium])
  }
}
@main
struct PouchyWidgets: WidgetBundle {
  var body: some Widget {
    RateWidget()
    TripWidget()
    EverydayWidget()
  }
}

#if DEBUG
extension Entry {
  static var previewHiddenTrip: Entry {
    var entry = sample
    if let trip = entry.trip {
      entry.trip = TripCard(id: trip.id, name: trip.name, tint: trip.tint, home: trip.home, stage: trip.stage,
        status: trip.status, dates: trip.dates, spend: nil, daily: nil, categories: [], flags: trip.flags)
    }
    return entry
  }
  static var previewNoTrip: Entry {
    var entry = sample
    entry.trip = nil
    return entry
  }
  static var previewFree: Entry {
    var entry = sample
    entry.pro = false
    return entry
  }
}
#Preview("Rate · small", as: .systemSmall) { RateWidget() } timeline: {
  Entry.sample
  Entry(load: .missing)
  Entry(load: .unreadable)
}
#Preview("Rate · medium", as: .systemMedium) { RateWidget() } timeline: {
  Entry.sample
  Entry.previewHiddenTrip
  Entry.previewNoTrip
}
#Preview("Rate · large", as: .systemLarge) { RateWidget() } timeline: {
  Entry.sample
  Entry.previewHiddenTrip
  Entry.previewNoTrip
  Entry.previewFree
}
#Preview("Rate · Lock Screen", as: .accessoryRectangular) { RateWidget() } timeline: {
  Entry.sample
  Entry.previewHiddenTrip
  Entry.previewFree
}
#Preview("Rate · inline", as: .accessoryInline) { RateWidget() } timeline: {
  Entry.sample
  Entry.previewFree
}
#Preview("Trip · small", as: .systemSmall) { TripWidget() } timeline: {
  Entry.sample
  Entry.previewHiddenTrip
  Entry.previewNoTrip
}
#Preview("Trip · medium", as: .systemMedium) { TripWidget() } timeline: {
  Entry.sample
  Entry.previewHiddenTrip
}
#Preview("Everyday · small", as: .systemSmall) { EverydayWidget() } timeline: {
  Entry.sample
  Entry(load: .ready, everyday: Everyday(home: "SGD", days: []))
}
#Preview("Everyday · medium", as: .systemMedium) { EverydayWidget() } timeline: {
  Entry.sample
  Entry(load: .ready, everyday: Everyday(home: "SGD", days: []))
}
#endif
