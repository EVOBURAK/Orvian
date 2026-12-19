import UIKit
import CarPlay
import MapKit

/// Activated only by the CarPlay scene in an entitled build. The phone owns routing.
@MainActor @objc(OrvianCarScene)
public final class OrvianCarScene: UIResponder, CPTemplateApplicationSceneDelegate, MKMapViewDelegate {
  private struct Snapshot {
    let id: String
    let title: String
    let points: [CLLocationCoordinate2D]
    let turn: NavStateRecord
    let meters: Double
    let seconds: Double
    let maneuver: Double
  }

  private static weak var scene: OrvianCarScene?
  private static var snapshot: Snapshot?
  private let template = CPMapTemplate()
  private let map = MKMapView()
  private var session: CPNavigationSession?
  private var trip: CPTrip?
  private var currentID: String?
  private var maneuver: CPManeuver?
  private var turnKey = ""
  private var ready = false

  static func sync(_ id: String, _ title: String, _ route: [Double], _ state: NavStateRecord,
                   _ meters: Double, _ seconds: Double, _ turn: Double) {
    guard Bundle.main.object(forInfoDictionaryKey: "UIApplicationSceneManifest") != nil,
          meters.isFinite, seconds.isFinite else { return }
    let changed = !route.isEmpty || snapshot?.id != id
    var points = snapshot?.points ?? []
    if changed {
      guard route.count >= 4, route.count % 2 == 0 else { return }
      points = stride(from: 0, to: route.count, by: 2).map {
        CLLocationCoordinate2D(latitude: route[$0], longitude: route[$0 + 1])
      }
      guard points.allSatisfy({ CLLocationCoordinate2DIsValid($0) }) else { return }
    }
    snapshot = Snapshot(id: id, title: title, points: points, turn: state,
                        meters: max(0, meters), seconds: max(0, seconds), maneuver: max(0, turn))
    scene?.refresh(lineChanged: changed)
  }

  static func end(_ id: String) {
    guard snapshot?.id == id else { return }
    snapshot = nil
    scene?.clearRoute()
  }

  public func templateApplicationScene(_ templateApplicationScene: CPTemplateApplicationScene,
                                       didConnect interfaceController: CPInterfaceController, to window: CPWindow) {
    Self.scene = self
    let root = UIViewController()
    root.view = map
    window.rootViewController = root
    map.delegate = self
    map.showsUserLocation = true
    map.userTrackingMode = .followWithHeading
    interfaceController.setRootTemplate(template, animated: false) { [weak self] success, _ in
      guard let self, success else { return }
      self.ready = true
      self.refresh(lineChanged: true)
    }
  }

  public func templateApplicationScene(_ templateApplicationScene: CPTemplateApplicationScene,
                                       didDisconnect interfaceController: CPInterfaceController, from window: CPWindow) {
    ready = false
    clearRoute()
    map.showsUserLocation = false
    window.rootViewController = nil
    if Self.scene === self { Self.scene = nil }
  }

  private func clearRoute() {
    session?.finishTrip()
    session = nil
    trip = nil
    currentID = nil
    maneuver = nil
    turnKey = ""
    map.removeOverlays(map.overlays)
  }

  private func refresh(lineChanged: Bool) {
    guard ready, let s = Self.snapshot, let last = s.points.last else { return }
    if currentID != s.id {
      clearRoute()
      let target = MKMapItem(placemark: MKPlacemark(coordinate: last))
      target.name = s.title
      let choice = CPRouteChoice(summaryVariants: [s.title], additionalInformationVariants: [s.turn.remaining],
                                 selectionSummaryVariants: [s.title])
      let next = CPTrip(origin: .forCurrentLocation(), destination: target, routeChoices: [choice])
      trip = next
      currentID = s.id
      session = template.startNavigationSession(for: next)
    }
    if lineChanged {
      map.removeOverlays(map.overlays)
      map.addOverlay(MKPolyline(coordinates: s.points, count: s.points.count), level: .aboveRoads)
    }
    guard let trip, let session else { return }
    let estimates = CPTravelEstimates(distanceRemaining: Measurement(value: s.meters, unit: UnitLength.meters),
                                      timeRemaining: s.seconds)
    template.updateEstimates(estimates, for: trip)
    let label = s.turn.status ?? s.turn.street
    let key = s.turn.symbol + label
    if key != turnKey || maneuver == nil {
      let next = CPManeuver()
      next.instructionVariants = [label]
      next.symbolImage = UIImage(systemName: s.turn.symbol)
      session.upcomingManeuvers = [next]
      maneuver = next
      turnKey = key
    }
    if let maneuver {
      let seconds = s.seconds * min(1, s.maneuver / max(1, s.meters))
      session.updateEstimates(CPTravelEstimates(distanceRemaining: Measurement(value: s.maneuver, unit: UnitLength.meters),
                                               timeRemaining: seconds), for: maneuver)
    }
  }

  public func mapView(_ mapView: MKMapView, rendererFor overlay: MKOverlay) -> MKOverlayRenderer {
    guard let line = overlay as? MKPolyline else { return MKOverlayRenderer(overlay: overlay) }
    let renderer = MKPolylineRenderer(polyline: line)
    renderer.strokeColor = .systemIndigo
    renderer.lineCap = .round
    renderer.lineWidth = 7
    return renderer
  }
}
