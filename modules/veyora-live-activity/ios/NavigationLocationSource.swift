import CoreLocation
import UIKit

// CLLocationManager is created, used and released on the main run loop. It is
// active only for a journey that the user starts while the app is open.
final class NavigationLocationSource: NSObject, CLLocationManagerDelegate {
  private var manager: CLLocationManager?
  private var sessionId: String?
  private var onFix: (([String: Any]) -> Void)?
  private var onUnavailable: ((String) -> Void)?

  @MainActor
  func start(
    sessionId: String,
    driving: Bool,
    onFix: @escaping ([String: Any]) -> Void,
    onUnavailable: @escaping (String) -> Void
  ) -> Bool {
    guard UIApplication.shared.applicationState != .background,
          let modes = Bundle.main.object(forInfoDictionaryKey: "UIBackgroundModes") as? [String],
          modes.contains("location") else { return false }

    let location = CLLocationManager()
    guard self.isAuthorized(location.authorizationStatus) else { return false }
    stop()
    self.sessionId = sessionId
    self.onFix = onFix
    self.onUnavailable = onUnavailable
    manager = location

    location.delegate = self
    location.activityType = driving ? .automotiveNavigation : .otherNavigation
    location.desiredAccuracy = kCLLocationAccuracyBestForNavigation
    location.distanceFilter = kCLDistanceFilterNone
    location.pausesLocationUpdatesAutomatically = false
    location.showsBackgroundLocationIndicator = true
    location.allowsBackgroundLocationUpdates = true
    location.startUpdatingLocation()
    return true
  }

  func stop(sessionId: String? = nil) {
    if let requested = sessionId, requested != self.sessionId { return }
    manager?.stopUpdatingLocation()
    manager?.allowsBackgroundLocationUpdates = false
    manager?.delegate = nil
    manager = nil
    self.sessionId = nil
    onFix = nil
    onUnavailable = nil
  }

  func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
    guard manager === self.manager, let id = sessionId,
          let location = locations.last, location.horizontalAccuracy >= 0,
          CLLocationCoordinate2DIsValid(location.coordinate),
          Date().timeIntervalSince(location.timestamp) < 15 else { return }
    var fix: [String: Any] = [
      "sessionId": id,
      "latitude": location.coordinate.latitude,
      "longitude": location.coordinate.longitude,
      "accuracy": location.horizontalAccuracy,
      "at": location.timestamp.timeIntervalSince1970 * 1000,
    ]
    if location.speed >= 0 { fix["speed"] = location.speed }
    if location.course >= 0 { fix["heading"] = location.course }
    onFix?(fix)
  }

  func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
    if !isAuthorized(manager.authorizationStatus) { unavailable(manager) }
  }

  func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
    if (error as? CLError)?.code == .denied { unavailable(manager) }
  }

  private func isAuthorized(_ status: CLAuthorizationStatus) -> Bool {
    status == .authorizedWhenInUse || status == .authorizedAlways
  }

  private func unavailable(_ sender: CLLocationManager) {
    guard sender === manager, let id = sessionId else { return }
    onUnavailable?(id)
    stop(sessionId: id)
  }
}
