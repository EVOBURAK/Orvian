import SwiftUI
import WidgetKit

/// Orvian widget paketi: navigasyon Live Activity'si (Dinamik Ada + kilit ekranı) ve ana ekran widget'ları.
@main
struct VeyoraWidgets: WidgetBundle {
  var body: some Widget {
    NavigationLiveActivity()
    ExploreWidget()
    ProvincesWidget()
    ShortcutsWidget()
  }
}
