import ActivityKit
import ExpoModulesCore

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

/**
 * Veyora navigasyonunun Live Activity köprüsü (Dinamik Ada + kilit ekranı).
 * Aynı anda tek etkinlik: yeni yolculuk başlarken eskiler kapatılır. Güncellemeler yereldir (push yok);
 * içerik 2 dakika güncellenmezse iOS onu "bayat" gösterir (uygulama arka planda askıya alındıysa).
 */
public class VeyoraLiveActivityModule: Module {
  private var activity: Activity<VeyoraNavigationAttributes>?

  public func definition() -> ModuleDefinition {
    Name("VeyoraLiveActivity")

    Function("isSupported") { () -> Bool in
      ActivityAuthorizationInfo().areActivitiesEnabled
    }

    AsyncFunction("start") { (destination: String, state: NavStateRecord) async -> Bool in
      guard ActivityAuthorizationInfo().areActivitiesEnabled else { return false }
      for old in Activity<VeyoraNavigationAttributes>.activities {
        await old.end(nil, dismissalPolicy: .immediate)
      }
      do {
        let content = ActivityContent(state: state.content, staleDate: Date().addingTimeInterval(120))
        self.activity = try Activity.request(
          attributes: VeyoraNavigationAttributes(destination: destination),
          content: content,
          pushType: nil
        )
        return true
      } catch {
        return false
      }
    }

    AsyncFunction("update") { (state: NavStateRecord) async in
      guard let activity = self.activity else { return }
      await activity.update(ActivityContent(state: state.content, staleDate: Date().addingTimeInterval(120)))
    }

    AsyncFunction("end") { (state: NavStateRecord?, immediate: Bool) async in
      let final = state.map { ActivityContent(state: $0.content, staleDate: nil) }
      // Varışta kilit ekranında bir dakika daha kalsın; yarıda bırakılan yolculuk hemen kapansın.
      let policy: ActivityUIDismissalPolicy = immediate ? .immediate : .after(Date().addingTimeInterval(60))
      for activity in Activity<VeyoraNavigationAttributes>.activities {
        await activity.end(final, dismissalPolicy: policy)
      }
      self.activity = nil
    }
  }
}
