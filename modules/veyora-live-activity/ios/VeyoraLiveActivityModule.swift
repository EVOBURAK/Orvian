import ActivityKit
import ExpoModulesCore
import UIKit

/// ActivityKit outlives the React runtime. Only process launch and termination
/// should sweep the system list. Backgrounding and screen lock keep guidance.
public final class NavigationActivityAppDelegateSubscriber: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    // Snapshot before starting async work so a fresh route cannot be swept up.
    let leftovers = Activity<VeyoraNavigationAttributes>.activities
    if !leftovers.isEmpty {
      Task.detached(priority: .userInitiated) {
        for activity in leftovers {
          await activity.end(nil, dismissalPolicy: .immediate)
        }
      }
    }
    return true
  }

  public func applicationWillTerminate(_ application: UIApplication) {
    let pending = Activity<VeyoraNavigationAttributes>.activities
    guard !pending.isEmpty else { return }
    // UIKit may exit as soon as this delegate returns. Give ActivityKit a
    // bounded window off the main actor, only when the process is exiting.
    let finished = DispatchSemaphore(value: 0)
    Task.detached(priority: .high) {
      defer { finished.signal() }
      for activity in pending {
        await activity.end(nil, dismissalPolicy: .immediate)
      }
    }
    _ = finished.wait(timeout: .now() + .milliseconds(800))
  }
}

/// JS'ten gelen navigasyon durumu (src/services/liveActivity.ts → LiveNavState).
struct NavStateRecord: Record {
  @Field var symbol: String = "arrow.up"
  @Field var distance: String = ""
  @Field var street: String = ""
  @Field var eta: String = ""
  @Field var remaining: String = ""
  @Field var left: String = ""
  @Field var progress: Double = 0
  @Field var now: Bool = false
  @Field var arrived: Bool = false
  @Field var status: String? = nil

  var content: VeyoraNavigationAttributes.ContentState {
    VeyoraNavigationAttributes.ContentState(
      symbol: symbol, distance: distance, street: street, eta: eta, remaining: remaining, left: left,
      progress: max(0, min(1, progress)), now: now, arrived: arrived, status: status
    )
  }
}

private actor NavigationActivityDriver {
  private var requestedId: String?
  private var active: (id: String, activity: Activity<VeyoraNavigationAttributes>)?
  private var invalidated = false

  func start(id: String, destination: String, state: VeyoraNavigationAttributes.ContentState) async -> Bool {
    guard !invalidated, ActivityAuthorizationInfo().areActivitiesEnabled else { return false }
    requestedId = id
    active = nil
    for old in Activity<VeyoraNavigationAttributes>.activities {
      await old.end(nil, dismissalPolicy: .immediate)
    }
    guard !invalidated, requestedId == id else { return false }
    do {
      let activity = try Activity.request(
        attributes: VeyoraNavigationAttributes(destination: destination),
        content: liveContent(state),
        pushType: nil
      )
      active = (id, activity)
      return true
    } catch {
      return false
    }
  }

  func update(id: String, state: VeyoraNavigationAttributes.ContentState) async {
    guard let active, active.id == id else { return }
    await active.activity.update(liveContent(state))
  }

  // A bridge reload can destroy the module before JS runs its cleanup.
  // Only dismiss the activity owned by this bridge, never a newer bridge's.
  func invalidate() async {
    invalidated = true
    requestedId = nil
    if let current = active {
      active = nil
      await current.activity.end(nil, dismissalPolicy: .immediate)
    }
  }

  func end(id: String, state: VeyoraNavigationAttributes.ContentState?, immediate: Bool) async {
    if requestedId == id { requestedId = nil }
    guard let active, active.id == id else { return }
    self.active = nil
    let final = state.map { ActivityContent(state: $0, staleDate: nil) }
    let policy: ActivityUIDismissalPolicy = immediate ? .immediate : .after(Date().addingTimeInterval(60))
    await active.activity.end(final, dismissalPolicy: policy)
  }

  private func liveContent(_ state: VeyoraNavigationAttributes.ContentState) -> ActivityContent<VeyoraNavigationAttributes.ContentState> {
    ActivityContent(state: state, staleDate: Date().addingTimeInterval(50))
  }
}

public final class VeyoraLiveActivityModule: Module {
  private let activities = NavigationActivityDriver()
  private let location = NavigationLocationSource()

  public func definition() -> ModuleDefinition {
    Name("VeyoraLiveActivity")

    Events("onNavigationLocation", "onNavigationLocationUnavailable")

    AsyncFunction("syncCarPlay") { (id: String, destination: String, route: [Double], state: NavStateRecord, meters: Double, seconds: Double, turn: Double) async in
      await MainActor.run {
        OrvianCarScene.sync(id, destination, route, state, meters, seconds, turn)
      }
    }
    AsyncFunction("endCarPlay") { (id: String) async in
      await MainActor.run { OrvianCarScene.end(id) }
    }

    Function("isSupported") { () -> Bool in
      ActivityAuthorizationInfo().areActivitiesEnabled
    }

    AsyncFunction("startNavigationActivity") { (id: String, destination: String, state: NavStateRecord) async -> Bool in
      await self.activities.start(id: id, destination: destination, state: state.content)
    }

    AsyncFunction("updateNavigationActivity") { (id: String, state: NavStateRecord) async in
      await self.activities.update(id: id, state: state.content)
    }

    AsyncFunction("endNavigationActivity") { (id: String, state: NavStateRecord, immediate: Bool) async in
      await self.activities.end(id: id, state: state.content, immediate: immediate)
    }

    AsyncFunction("startNavigationLocation") { (id: String, driving: Bool) async -> Bool in
      await MainActor.run {
        self.location.start(sessionId: id, driving: driving, onFix: { [weak self] fix in
          self?.sendEvent("onNavigationLocation", fix)
        }, onUnavailable: { [weak self] sessionId in
          self?.sendEvent("onNavigationLocationUnavailable", ["sessionId": sessionId])
        })
      }
    }

    AsyncFunction("stopNavigationLocation") { (id: String) async in
      await MainActor.run { self.location.stop(sessionId: id) }
    }

    OnDestroy {
      Task { [activities = self.activities] in await activities.invalidate() }
      DispatchQueue.main.async { [location = self.location] in location.stop() }
    }
  }
}
