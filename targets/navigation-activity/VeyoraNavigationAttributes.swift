import ActivityKit
import Foundation

// UYARI: modules/veyora-live-activity/ios/VeyoraNavigationAttributes.swift ile BİREBİR aynı olmalı.
// ActivityKit etkinliği uygulama ile widget arasında tür adı ve alanlarla eşleştirir.
public struct VeyoraNavigationAttributes: ActivityAttributes {
  public struct ContentState: Codable, Hashable {
    public var symbol: String
    public var distance: String
    public var street: String
    public var eta: String
    public var remaining: String
    public var left: String
    public var progress: Double
    public var now: Bool
    public var arrived: Bool
    public var status: String?
  }

  public var destination: String
}
