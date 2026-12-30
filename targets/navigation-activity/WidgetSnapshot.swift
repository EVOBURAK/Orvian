import Foundation
import Security
import SwiftUI
import UIKit
import WidgetKit

/*
 * WIDGET VERİSİ. Uygulama (src/services/homeWidget.ts) önündeki günleri hazır, seçili dilde yazar; widget yalnız bugünün
 * satırını seçer. İnternete çıkmaz, konum istemez.
 */
struct WidgetSnapshot: Decodable {
  struct Trip: Decodable {
    let title: String
    /// "3 gün kaldı", "Yolculuktasın · 2. gün".
    let when: String
    /// "14–18 Mar · 6 durak".
    let detail: String
    /// Kapak: il plakası. Yurt dışı gezisinde yok.
    let cover: Int?
    let url: String
  }
  struct Day: Decodable {
    /// Telefonun saatiyle YYYY-MM-DD.
    let date: String
    let title: String
    let region: String
    let credit: String
    let cover: Int
    let url: String
    let trip: Trip?
  }
  struct Progress: Decodable {
    let plates: [Int]
    let total: Int
    /// "Gezdiğin iller".
    let title: String
    /// "12 / 81 il".
    let label: String
    let url: String
  }
  struct Shortcut: Decodable {
    let icon: String
    let title: String
    let url: String
  }

  let rtl: Bool
  /// "Günün yeri".
  let placeLabel: String
  let days: [Day]
  let progress: Progress
  let shortcuts: [Shortcut]

  static func load() -> WidgetSnapshot? {
    let question: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: "dev.evocorp.orvian.widget",
      kSecAttrAccount as String: "snapshot",
      kSecReturnData as String: true,
      kSecMatchLimit as String: kSecMatchLimitOne,
    ]
    var found: CFTypeRef?
    guard SecItemCopyMatching(question as CFDictionary, &found) == errSecSuccess, let data = found as? Data else { return nil }
    return try? JSONDecoder().decode(WidgetSnapshot.self, from: data)
  }

  /// O günün satırı. Uygulama uzun süre açılmadıysa liste baştan döner; tarihi geçmiş gezi gösterilmez.
  func day(on date: Date) -> Day? {
    let wanted = Self.key(date)
    if let exact = days.first(where: { $0.date == wanted }) { return exact }
    guard !days.isEmpty else { return nil }
    let index = Int(date.timeIntervalSince1970 / 86_400) % days.count
    let day = days[index]
    return Day(date: wanted, title: day.title, region: day.region, credit: day.credit, cover: day.cover, url: day.url, trip: nil)
  }

  static func key(_ date: Date) -> String {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = .current
    let parts = calendar.dateComponents([.year, .month, .day], from: date)
    return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
  }
}

struct WidgetMoment: TimelineEntry {
  let date: Date
  let snapshot: WidgetSnapshot?
}

/// Her gece yarısı bir sonraki güne geçer. Uygulama yeni özet yazınca zaten hemen tazelenir.
struct WidgetTimeline: TimelineProvider {
  func placeholder(in context: Context) -> WidgetMoment { WidgetMoment(date: Date(), snapshot: nil) }

  func getSnapshot(in context: Context, completion: @escaping (WidgetMoment) -> Void) {
    completion(WidgetMoment(date: Date(), snapshot: WidgetSnapshot.load()))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<WidgetMoment>) -> Void) {
    let snapshot = WidgetSnapshot.load()
    let now = Date()
    let calendar = Calendar.current
    let today = calendar.startOfDay(for: now)
    var moments = [WidgetMoment(date: now, snapshot: snapshot)]
    for offset in 1...4 {
      if let next = calendar.date(byAdding: .day, value: offset, to: today) { moments.append(WidgetMoment(date: next, snapshot: snapshot)) }
    }
    completion(Timeline(entries: moments, policy: .atEnd))
  }
}

enum WidgetArt {
  static func cover(_ plate: Int?) -> UIImage? {
    guard let plate, let path = Bundle.main.path(forResource: String(format: "kapak-%02d", plate), ofType: "webp") else { return nil }
    return UIImage(contentsOfFile: path)
  }

  /// İl sınırları: scripts/build-widget.py çizer.
  struct Country: Decodable {
    let width: CGFloat
    let height: CGFloat
    let provinces: [Province]
  }
  struct Province: Decodable {
    let plate: Int
    let rings: [[CGFloat]]
    init(from decoder: Decoder) throws {
      var values = try decoder.unkeyedContainer()
      plate = try values.decode(Int.self)
      rings = try values.decode([[CGFloat]].self)
    }
  }
  static let country: Country? = {
    guard let url = Bundle.main.url(forResource: "orvian-iller", withExtension: "json"), let data = try? Data(contentsOf: url) else { return nil }
    return try? JSONDecoder().decode(Country.self, from: data)
  }()
}
