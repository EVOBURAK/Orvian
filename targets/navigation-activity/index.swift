import SwiftUI
import WidgetKit

/// Veyora widget paketi: şimdilik yalnız navigasyon Live Activity'si (Dinamik Ada + kilit ekranı).
@main
struct VeyoraWidgets: WidgetBundle {
  var body: some Widget {
    NavigationLiveActivity()
  }
}
