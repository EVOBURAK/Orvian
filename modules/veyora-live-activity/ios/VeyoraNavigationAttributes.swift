import ActivityKit
import Foundation

// UYARI: Bu yapı targets/navigation-activity/VeyoraNavigationAttributes.swift ile BİREBİR aynı olmalı.
// ActivityKit etkinliği uygulama ile widget arasında tür adı ve alanlarla eşleştirir; bir alan eklersen iki dosyaya da ekle.
public struct VeyoraNavigationAttributes: ActivityAttributes {
  public struct ContentState: Codable, Hashable {
    /// SF Symbols adı: "arrow.turn.up.left", "flag.checkered"…
    public var symbol: String
    /// "300 m", "1,2 km", "Şimdi"
    public var distance: String
    /// Gidilecek yol ya da talimat
    public var street: String
    /// Varış saati "20:43"
    public var eta: String
    /// Kalan süre "10 dk"
    public var remaining: String
    /// Kalan yol "6 km"
    public var left: String
    /// Yolculuk ilerlemesi 0…1
    public var progress: Double
    public var now: Bool
    public var arrived: Bool
    /// "Yeni rota", "GPS zayıf" gibi durum
    public var status: String?
  }

  /// Varış noktasının adı (etkinlik boyunca değişmez)
  public var destination: String
}
