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
    rate: RateInfo(source: "JPY", home: "SGD", tint: "#D02F45", quote: Quote(value: 0.0089, date: ""), flags: ["jp", "sg"]),
    trip: TripCard(id: "", name: "Eight days in Japan", tint: "#D02F45", home: "SGD", stage: "active", status: "Day 3 of 8",
                   dates: "", spend: "SGD 412.60", daily: "SGD 84.10", categories: [CategorySpend(name: "Food", amount: "SGD 168.20")], flags: ["jp"]),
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


private func poppins(_ weight: String, _ size: CGFloat) -> Font { .custom("Poppins-\(weight)", size: size) }

// The trip or currency colour, lit from the top-left like the app's heroes; graphite when there is no colour to borrow.
struct Backdrop: View {
  let hex: String?
  var body: some View {
    let rgb = Self.parse(hex) ?? (0.17, 0.17, 0.18)
    ZStack {
      LinearGradient(colors: [Color(red: rgb.0, green: rgb.1, blue: rgb.2), Color(red: rgb.0 * 0.62, green: rgb.1 * 0.62, blue: rgb.2 * 0.62)],
                     startPoint: .topLeading, endPoint: .bottomTrailing)
      RadialGradient(colors: [.white.opacity(0.22), .clear], center: UnitPoint(x: 0.1, y: -0.1), startRadius: 0, endRadius: 240)
    }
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
      Text(text.uppercased()).font(poppins("Medium", 10)).tracking(1).foregroundStyle(.white.opacity(0.85)).lineLimit(1)
      Spacer(minLength: 0)
      IconChip(symbol: symbol)
    }
  }
}
// Widgets can't blur the wallpaper behind them, so "frosted" is a pale fill with a light-catching edge over the tint.
private struct Frosted: ViewModifier {
  var radius: CGFloat = 16
  func body(content: Content) -> some View {
    let shape = RoundedRectangle(cornerRadius: radius, style: .continuous)
    content.padding(10).background {
      shape.fill(LinearGradient(colors: [.white.opacity(0.22), .white.opacity(0.08)], startPoint: .top, endPoint: .bottom))
        .overlay(shape.strokeBorder(LinearGradient(colors: [.white.opacity(0.55), .white.opacity(0.08)], startPoint: .topLeading, endPoint: .bottomTrailing), lineWidth: 0.75))
    }
  }
}
private extension View {
  func frosted(_ radius: CGFloat = 16) -> some View { modifier(Frosted(radius: radius)) }
}
private struct IconChip: View {
  let symbol: String
  var body: some View {
    Image(systemName: symbol).font(.system(size: 10, weight: .semibold)).foregroundStyle(.white)
      .frame(width: 22, height: 22)
      .background(Circle().fill(.white.opacity(0.18)).overlay(Circle().strokeBorder(.white.opacity(0.4), lineWidth: 0.5)))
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
  let digits = ["JPY", "KRW", "VND"].contains(code) ? 0 : ["KWD", "BHD"].contains(code) ? 3 : 2
  return "\(code) \(value.formatted(.number.precision(.fractionLength(digits))))"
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
    VStack(alignment: .leading, spacing: 8) {
      Eyebrow(text: "\(rate.source) \u{2192} \(rate.home)", symbol: "arrow.left.arrow.right", flags: rate.flags)
      Spacer(minLength: 0)
      VStack(alignment: .leading, spacing: 2) {
        if let quote = rate.quote {
          let base = unit(for: quote.value)
          Text("\(base.formatted()) \(rate.source) =").font(poppins("Regular", 11)).foregroundStyle(.white.opacity(0.85))
          HStack(spacing: 6) {
            Text(money(base * quote.value, rate.home))
              .font(poppins("SemiBold", compact ? 20 : 24)).foregroundStyle(.white).minimumScaleFactor(0.5).lineLimit(1)
              .contentTransition(.numericText(value: quote.value))
            if rate.source != rate.home { TrendMark(trend: quote.trend) }
          }
          Label(quote.date.isEmpty ? "Same currency" : referenceDay(quote.date), systemImage: "clock")
            .font(poppins("Regular", 10)).foregroundStyle(.white.opacity(0.75)).labelStyle(.titleAndIcon)
        } else {
          Text("Open Pouchy for a rate").font(poppins("SemiBold", 15)).foregroundStyle(.white)
        }
      }.frame(maxWidth: .infinity, alignment: .leading).frosted()
    }.frame(maxWidth: .infinity, alignment: .leading)
  }
}
// A pocket conversion table: the amounts a traveller actually reads off price tags.
private struct CheatSheet: View {
  let rate: RateInfo
  var body: some View {
    if let quote = rate.quote {
      let base = unit(for: quote.value)
      VStack(spacing: 7) {
        ForEach([1.0, 5, 10, 50], id: \.self) { multiple in
          HStack {
            Text("\((base * multiple).formatted()) \(rate.source)").font(poppins("Regular", 12)).foregroundStyle(.white.opacity(0.8))
            Spacer(minLength: 6)
            Text(money(base * multiple * quote.value, rate.home))
              .font(poppins("Medium", 12)).foregroundStyle(.white).lineLimit(1).minimumScaleFactor(0.7)
              .contentTransition(.numericText(value: quote.value))
          }
        }
      }.frame(maxHeight: .infinity, alignment: .center).frosted()
    }
  }
}
private struct TripBlock: View {
  let trip: TripCard
  var detailed = false
  private var symbol: String { trip.stage == "visited" ? "checkmark.seal.fill" : trip.stage == "planned" ? "calendar" : "airplane" }
  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      Eyebrow(text: trip.name, symbol: symbol, flags: trip.flags ?? []).privacySensitive()
      Spacer(minLength: 0)
      VStack(alignment: .leading, spacing: 3) {
        if let spend = trip.spend {
          Text(spend).font(poppins("SemiBold", detailed ? 26 : 19)).foregroundStyle(.white).minimumScaleFactor(0.5).lineLimit(1).privacySensitive()
        }
        Label(trip.status, systemImage: symbol).font(poppins(trip.spend == nil ? "SemiBold" : "Medium", trip.spend == nil ? 17 : 11))
          .foregroundStyle(.white.opacity(0.9)).lineLimit(1).minimumScaleFactor(0.6).labelStyle(.titleAndIcon)
        if let daily = trip.daily {
          Label("\(daily) a day left", systemImage: "gauge.with.dots.needle.33percent").font(poppins("Regular", 10))
            .foregroundStyle(.white.opacity(0.75)).lineLimit(1).minimumScaleFactor(0.7).labelStyle(.titleAndIcon).privacySensitive()
        } else if trip.spend == nil {
          Text(trip.dates).font(poppins("Regular", 10)).foregroundStyle(.white.opacity(0.75)).lineLimit(1).minimumScaleFactor(0.7)
        }
        if detailed, !trip.categories.isEmpty {
          VStack(spacing: 6) {
            ForEach(trip.categories, id: \.self) { item in CategoryRow(item: item) }
          }.padding(.top, 8)
        }
      }.frame(maxWidth: .infinity, alignment: .leading).frosted()
    }.frame(maxWidth: .infinity, alignment: .leading)
  }
}
private struct CategoryRow: View {
  let item: CategorySpend
  var body: some View {
    HStack(spacing: 6) {
      Image(systemName: categorySymbols[item.name] ?? "circle.fill").font(.system(size: 10, weight: .semibold)).foregroundStyle(.white.opacity(0.85)).frame(width: 14)
      Text(item.name).font(poppins("Regular", 12)).foregroundStyle(.white.opacity(0.85))
      Spacer(minLength: 4)
      Text(item.amount).font(poppins("Medium", 12)).foregroundStyle(.white).lineLimit(1).minimumScaleFactor(0.7).privacySensitive()
    }
  }
}
private struct Message: View {
  let title: String
  let detail: String
  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      Eyebrow(text: "Pouchy", symbol: "arrow.left.arrow.right")
      Spacer(minLength: 0)
      Text(title).font(poppins("SemiBold", 18)).foregroundStyle(.white).minimumScaleFactor(0.7)
      Text(detail).font(poppins("Regular", 12)).foregroundStyle(.white.opacity(0.8))
    }.frame(maxWidth: .infinity, alignment: .leading)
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
        VStack(alignment: .leading, spacing: 1) {
          HStack(spacing: 5) {
            Text(inline(rate)).font(poppins("SemiBold", 15)).minimumScaleFactor(0.6).lineLimit(1).widgetAccentable()
            if hasTrend(rate) { Image(systemName: trendSymbol(rate.quote?.trend)).font(.system(size: 9, weight: .bold)).accessibilityLabel(trendLabel(rate.quote?.trend)) }
          }
          if let trip = entry.trip {
            Text(trip.daily.map { "\($0) a day left" } ?? trip.status).font(poppins("Regular", 11)).lineLimit(1).minimumScaleFactor(0.7).privacySensitive()
          }
        }.frame(maxWidth: .infinity, alignment: .leading)
      case .systemMedium:
        HStack(spacing: 16) {
          RateBlock(rate: rate, compact: showsTrip)
          if let trip = entry.trip {
            Link(destination: tripLink(trip) ?? URL(string: "pouchy://trip")!) { TripBlock(trip: trip) }
          } else {
            CheatSheet(rate: rate)
          }
        }
      case .systemLarge:
        VStack(alignment: .leading, spacing: 14) {
          HStack(alignment: .bottom, spacing: 12) { RateBlock(rate: rate); CheatSheet(rate: rate) }
          if let trip = entry.trip {
            Link(destination: tripLink(trip) ?? URL(string: "pouchy://trip")!) { TripBlock(trip: trip, detailed: true) }
          } else {
            Text("Choose a trip in this widget\u{2019}s settings, or start one in Pouchy.")
              .font(poppins("Regular", 12)).foregroundStyle(.white.opacity(0.8)).frame(maxHeight: .infinity, alignment: .top)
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
        Label("Pouchy Pro", systemImage: "sparkles").font(poppins("SemiBold", 13))
        Text("Unlock in the app").font(poppins("Regular", 11))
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
        HStack(alignment: .top, spacing: 16) {
          TripBlock(trip: trip)
          VStack(alignment: .leading, spacing: 6) {
            Label(trip.dates, systemImage: "calendar").font(poppins("Medium", 11)).foregroundStyle(.white.opacity(0.9))
              .lineLimit(2).minimumScaleFactor(0.8).labelStyle(.titleAndIcon)
            Spacer(minLength: 0)
            ForEach(trip.categories, id: \.self) { item in CategoryRow(item: item) }
          }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading).frosted()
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
      VStack(alignment: .leading, spacing: 2) {
        Text("Today").font(poppins("Regular", 11)).foregroundStyle(.white.opacity(0.85))
        Text(money(today.value, home)).font(poppins("SemiBold", 24)).foregroundStyle(.white)
          .minimumScaleFactor(0.5).lineLimit(1).contentTransition(.numericText(value: today.value)).privacySensitive()
        Text(today.count == 0 ? "Nothing yet" : today.count == 1 ? "1 purchase" : "\(today.count) purchases")
          .font(poppins("Regular", 10)).foregroundStyle(.white.opacity(0.75)).lineLimit(1)
      }.frame(maxWidth: .infinity, alignment: .leading).frosted()
    }.frame(maxWidth: .infinity, alignment: .leading)
  }
}
private struct WeekChart: View {
  let home: String
  let days: [Day]
  var body: some View {
    let peak = max(days.map(\.value).max() ?? 0, 0.01)
    VStack(alignment: .leading, spacing: 8) {
      VStack(alignment: .leading, spacing: 0) {
        Text("Last 7 days").font(poppins("Regular", 10)).foregroundStyle(.white.opacity(0.75))
        Text(money(days.reduce(0) { $0 + $1.value }, home)).font(poppins("SemiBold", 15)).foregroundStyle(.white)
          .minimumScaleFactor(0.6).lineLimit(1).privacySensitive()
      }
      HStack(alignment: .bottom, spacing: 6) {
        ForEach(days) { day in
          VStack(spacing: 4) {
            GeometryReader { box in
              // Empty days keep a short stub so the week still reads as seven slots.
              Capsule().fill(.white.opacity(day.today ? 1 : 0.45))
                .frame(height: max(4, box.size.height * day.value / peak)).frame(maxHeight: .infinity, alignment: .bottom)
            }
            Text(day.initial).font(poppins(day.today ? "SemiBold" : "Regular", 9)).foregroundStyle(.white.opacity(day.today ? 1 : 0.7))
          }.frame(maxWidth: .infinity)
        }
      }.frame(maxHeight: .infinity).privacySensitive()
    }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading).frosted()
  }
}
struct EverydayView: View {
  @Environment(\.widgetFamily) var family
  let entry: Entry
  var body: some View {
    content
      .widgetURL(URL(string: "pouchy://everyday"))
      .containerBackground(for: .widget) { Backdrop(hex: nil) }
  }
  @ViewBuilder private var content: some View {
    if let everyday = entry.everyday {
      let days = week(everyday, ending: entry.date)
      if family == .systemMedium {
        HStack(spacing: 16) { TodayBlock(home: everyday.home, today: days[6]); WeekChart(home: everyday.home, days: days) }
      } else {
        TodayBlock(home: everyday.home, today: days[6])
      }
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
