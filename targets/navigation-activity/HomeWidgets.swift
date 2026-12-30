import SwiftUI
import WidgetKit

/*
 * ANA EKRAN WIDGET'LARI (30 Aralık 2026).
 *  Gezi ve günün yeri  küçük, orta + kilit ekranı: yaklaşan gezinin geri sayımı; gezi yoksa her gün yeni bir yer, fotoğrafıyla.
 *  Gezdiğim iller      küçük, orta + kilit ekranı: gezilen iller Türkiye haritasında boyalı.
 *  Kısayollar          orta: yer ara, rota, Orvian'a sor, yakınımda.
 */
private let orvianBlue = Color(red: 47 / 255, green: 107 / 255, blue: 1)
private let nightBlue = Color(red: 13 / 255, green: 27 / 255, blue: 54 / 255)

/// Widget'ın boyunu görünüme verir. Boy ayrı verildiğinden aynı görünümler denetim betiğinde de çizilir.
private struct ByFamily<Content: View>: View {
  @Environment(\.widgetFamily) private var family
  @ViewBuilder let content: (WidgetFamily) -> Content
  var body: some View { content(family) }
}

private extension View {
  /// iOS 17'den beri zemin ayrı verilir (StandBy ve renkli ana ekranda sistem kaldırır); öncesinde kenar boşluğu bizden.
  @ViewBuilder func widgetGround<Ground: View>(@ViewBuilder _ ground: () -> Ground) -> some View {
    if #available(iOS 17.0, *) {
      containerBackground(for: .widget, content: ground)
    } else {
      padding(16).frame(maxWidth: .infinity, maxHeight: .infinity).background(ground())
    }
  }

  /// Kilit ekranı widget'ları: zemin saydam, kenar boşluğu yok.
  @ViewBuilder func lockScreenGround() -> some View {
    if #available(iOS 17.0, *) { containerBackground(.clear, for: .widget) } else { self }
  }

  func direction(_ snapshot: WidgetSnapshot?) -> some View {
    environment(\.layoutDirection, snapshot?.rtl == true ? .rightToLeft : .leftToRight)
  }
}

/// Fotoğraf + yazının okunması için alttan koyulaşan geçiş. Fotoğraf yoksa gece mavisi.
struct CoverGround: View {
  let plate: Int?
  var body: some View {
    GeometryReader { box in
      ZStack {
        LinearGradient(colors: [orvianBlue, nightBlue], startPoint: .topLeading, endPoint: .bottomTrailing)
        if let image = WidgetArt.cover(plate) {
          Image(uiImage: image).resizable().scaledToFill().frame(width: box.size.width, height: box.size.height).clipped()
        }
        LinearGradient(stops: [
          .init(color: .black.opacity(0.10), location: 0), .init(color: .black.opacity(0.06), location: 0.35), .init(color: .black.opacity(0.74), location: 1),
        ], startPoint: .top, endPoint: .bottom)
      }
    }
  }
}

// MARK: - Gezi ve günün yeri

struct ExploreView: View {
  let moment: WidgetMoment
  let family: WidgetFamily

  /// Ekrandaki tek konu: önce gezi, yoksa günün yeri.
  private struct Subject {
    let kicker: String
    let title: String
    let detail: String
    let credit: String
    let cover: Int?
    let url: URL?
    let symbol: String
  }
  private var subject: Subject {
    guard let snapshot = moment.snapshot, let day = snapshot.day(on: moment.date) else {
      return Subject(kicker: "Orvian", title: WidgetTexts.current.open, detail: "", credit: "", cover: 50, url: nil, symbol: "mappin.and.ellipse")
    }
    if let trip = day.trip {
      return Subject(kicker: trip.when, title: trip.title, detail: trip.detail, credit: "", cover: trip.cover, url: URL(string: trip.url), symbol: "suitcase.fill")
    }
    return Subject(kicker: snapshot.placeLabel, title: day.title, detail: day.region, credit: day.credit, cover: day.cover, url: URL(string: day.url), symbol: "mappin.and.ellipse")
  }

  var body: some View {
    let subject = subject
    Group {
      switch family {
      case .accessoryInline:
        Label(subject.title + " · " + subject.kicker, systemImage: subject.symbol).lockScreenGround()
      case .accessoryRectangular:
        VStack(alignment: .leading, spacing: 1) {
          Label(subject.kicker, systemImage: subject.symbol).font(.caption2.weight(.semibold)).widgetAccentable().lineLimit(1)
          Text(subject.title).font(.headline).lineLimit(1).minimumScaleFactor(0.8)
          Text(subject.detail).font(.caption2).foregroundStyle(.secondary).lineLimit(1)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .lockScreenGround()
      default:
        VStack(alignment: .leading, spacing: 0) {
          Label(subject.kicker, systemImage: subject.symbol)
            .font(.system(size: family == .systemSmall ? 11 : 12, weight: .semibold))
            .labelStyle(.titleAndIcon)
            .lineLimit(1).minimumScaleFactor(0.8)
            .padding(.horizontal, 9).padding(.vertical, 5)
            .background(Capsule().fill(.black.opacity(0.42)))
            .widgetAccentable()
          Spacer(minLength: 4)
          Text(subject.title)
            .font(.system(size: family == .systemSmall ? 19 : 25, weight: .bold))
            .lineLimit(2).minimumScaleFactor(0.75)
          HStack(alignment: .lastTextBaseline, spacing: 8) {
            Text(subject.detail).font(.system(size: 12.5, weight: .medium)).opacity(0.92).lineLimit(1).minimumScaleFactor(0.85)
            Spacer(minLength: 0)
            if family == .systemMedium { Text(subject.credit).font(.system(size: 8.5)).opacity(0.72).lineLimit(1) }
          }
          .padding(.top, 2)
        }
        .foregroundStyle(.white)
        .shadow(color: .black.opacity(0.35), radius: 3, y: 1)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .widgetGround { CoverGround(plate: subject.cover) }
      }
    }
    .direction(moment.snapshot)
    .widgetURL(subject.url)
    .accessibilityElement(children: .combine)
  }
}

struct ExploreWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "OrvianExplore", provider: WidgetTimeline()) { moment in ByFamily { ExploreView(moment: moment, family: $0) } }
      .configurationDisplayName(WidgetTexts.current.explore)
      .description(WidgetTexts.current.exploreInfo)
      .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryInline])
  }
}

// MARK: - Gezdiğim iller

/// Verilen illerin çizgisi, kutuya sığacak ölçekte.
struct ProvinceShape: Shape {
  let country: WidgetArt.Country
  let visited: Set<Int>
  /// Gezilenler mi çizilsin, gezilmeyenler mi.
  let inside: Bool

  func path(in rect: CGRect) -> Path {
    let scale = min(rect.width / country.width, rect.height / country.height)
    let left = rect.midX - country.width * scale / 2
    let top = rect.midY - country.height * scale / 2
    var path = Path()
    for province in country.provinces where visited.contains(province.plate) == inside {
      for ring in province.rings {
        for index in stride(from: 0, to: ring.count - 1, by: 2) {
          let point = CGPoint(x: left + ring[index] * scale, y: top + ring[index + 1] * scale)
          if index == 0 { path.move(to: point) } else { path.addLine(to: point) }
        }
        path.closeSubpath()
      }
    }
    return path
  }
}

struct TurkeyMap: View {
  @Environment(\.colorScheme) private var scheme
  let visited: Set<Int>

  var body: some View {
    if let country = WidgetArt.country {
      let edge = scheme == .dark ? nightBlue : Color.white
      ZStack {
        ProvinceShape(country: country, visited: visited, inside: false)
          .fill(scheme == .dark ? Color(red: 43 / 255, green: 61 / 255, blue: 96 / 255) : Color(red: 220 / 255, green: 228 / 255, blue: 240 / 255))
        ProvinceShape(country: country, visited: visited, inside: true)
          .fill(scheme == .dark ? Color(red: 96 / 255, green: 158 / 255, blue: 1) : orvianBlue)
          .widgetAccentable()
        ProvinceShape(country: country, visited: [], inside: false).stroke(edge, lineWidth: 0.6)
      }
      .aspectRatio(country.width / country.height, contentMode: .fit)
      // Harita sağdan sola yazılan dillerde ters dönmez.
      .environment(\.layoutDirection, .leftToRight)
      .accessibilityHidden(true)
    }
  }
}

struct ProvincesView: View {
  @Environment(\.colorScheme) private var scheme
  let moment: WidgetMoment
  let family: WidgetFamily

  var body: some View {
    let progress = moment.snapshot?.progress
    let plates = Set(progress?.plates ?? [])
    let total = progress?.total ?? 81
    let label = progress?.label ?? "0 / 81"
    Group {
      switch family {
      case .accessoryCircular:
        Gauge(value: Double(plates.count), in: 0...Double(total)) {
          Image(systemName: "map.fill")
        } currentValueLabel: {
          Text("\(plates.count)")
        }
        .gaugeStyle(.accessoryCircular)
        .widgetAccentable()
        .lockScreenGround()
      default:
        VStack(alignment: .leading, spacing: 0) {
          HStack(alignment: .firstTextBaseline, spacing: 6) {
            Text(progress?.title ?? WidgetTexts.current.provinces)
              .font(.system(size: family == .systemSmall ? 12.5 : 14, weight: .semibold))
              .foregroundStyle(.secondary).lineLimit(1).minimumScaleFactor(0.75)
            Spacer(minLength: 0)
            if family == .systemMedium { count(label, size: 16) }
          }
          Spacer(minLength: 4)
          TurkeyMap(visited: plates).frame(maxWidth: .infinity)
          Spacer(minLength: 4)
          if family == .systemSmall { count(label, size: 20) }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .widgetGround { scheme == .dark ? nightBlue : Color.white }
      }
    }
    .direction(moment.snapshot)
    .widgetURL(progress.flatMap { URL(string: $0.url) })
    .accessibilityElement(children: .combine)
  }

  private func count(_ label: String, size: CGFloat) -> some View {
    Text(label).font(.system(size: size, weight: .bold)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.7).widgetAccentable()
  }
}

struct ProvincesWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "OrvianProvinces", provider: WidgetTimeline()) { moment in ByFamily { ProvincesView(moment: moment, family: $0) } }
      .configurationDisplayName(WidgetTexts.current.provinces)
      .description(WidgetTexts.current.provincesInfo)
      .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular])
  }
}

// MARK: - Kısayollar

struct ShortcutsView: View {
  @Environment(\.colorScheme) private var scheme
  let moment: WidgetMoment

  private func symbol(_ icon: String) -> String {
    switch icon {
    case "search": return "magnifyingglass"
    case "route": return "arrow.triangle.turn.up.right.diamond.fill"
    case "ask": return "sparkles"
    default: return "location.fill"
    }
  }
  private func tint(_ icon: String) -> Color {
    switch icon {
    case "search": return orvianBlue
    case "route": return Color(red: 0.05, green: 0.62, blue: 0.47)
    case "ask": return Color(red: 0.93, green: 0.46, blue: 0.14)
    default: return Color(red: 0.86, green: 0.25, blue: 0.40)
    }
  }

  var body: some View {
    Group {
      if let shortcuts = moment.snapshot?.shortcuts, !shortcuts.isEmpty {
        HStack(alignment: .top, spacing: 8) {
          ForEach(shortcuts.prefix(4), id: \.icon) { item in
            Link(destination: URL(string: item.url) ?? URL(string: "orvian://ara")!) {
              VStack(spacing: 8) {
                Image(systemName: symbol(item.icon))
                  .font(.system(size: 22, weight: .semibold))
                  .foregroundStyle(.white)
                  .frame(width: 54, height: 54)
                  .background(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(tint(item.icon)))
                  .widgetAccentable()
                // Bağlantı içindeki .primary, sistemin bağlantı mavisine döner; renk açıkça verilir.
                Text(item.title).font(.system(size: 12, weight: .semibold)).foregroundStyle(scheme == .dark ? Color.white : nightBlue)
                  .lineLimit(1).minimumScaleFactor(0.7)
              }
              .frame(maxWidth: .infinity)
            }
          }
        }
      } else {
        Label(WidgetTexts.current.open, systemImage: "map.fill").font(.headline)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .widgetGround { scheme == .dark ? nightBlue : Color.white }
    .direction(moment.snapshot)
  }
}

struct ShortcutsWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "OrvianShortcuts", provider: WidgetTimeline()) { ShortcutsView(moment: $0) }
      .configurationDisplayName(WidgetTexts.current.shortcuts)
      .description(WidgetTexts.current.shortcutsInfo)
      .supportedFamilies([.systemMedium])
  }
}
