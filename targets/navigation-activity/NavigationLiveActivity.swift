import ActivityKit
import SwiftUI
import WidgetKit

/*
 * VEYORA NAVİGASYON — Dinamik Ada ve kilit ekranı (uygulamadaki Yandex düzenli navigasyon ekranıyla aynı dil).
 *
 *  Kompakt ada:      [↰]  ………………  [300 m]
 *  Minimal ada:      [↰]
 *  Genişletilmiş:    [↰ 300 m]                 [20:43]
 *                    3206. Sokak                 10 dk
 *                    ▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬  6 km · Manisa Kalesi
 *  Kilit ekranı:     mavi manevra bloğu (ok + mesafe + yol) | varış · süre · km, ilerleme çizgisi, varış adı
 *
 * "Şimdi" durumunda vurgu turuncuya, varışta damalı bayrağa döner.
 */
private let navBlue = Color(red: 45 / 255, green: 107 / 255, blue: 1)
private let nowOrange = Color(red: 238 / 255, green: 118 / 255, blue: 35 / 255)
private let lockScreenBlue = Color(red: 36 / 255, green: 78 / 255, blue: 203 / 255)
private let darkInk = Color(red: 27 / 255, green: 17 / 255, blue: 36 / 255)

/// Navigasyon yazıları uygulamadan seçili dilde gelir. Uygulama askıdayken yazı gönderemez; o anın yazısı ve VoiceOver
/// etiketleri telefonun diline göre burada.
private struct Words {
  let waiting: String
  let arrival: String
  let progress: String

  static let current: Words = {
    switch String((Locale.preferredLanguages.first ?? "en").prefix(2)) {
    case "tr": return Words(waiting: "Güncel konum bekleniyor", arrival: "Tahmini varış", progress: "Yolculuk ilerlemesi")
    case "de": return Words(waiting: "Warte auf aktuellen Standort", arrival: "Voraussichtliche Ankunft", progress: "Reisefortschritt")
    case "fr": return Words(waiting: "En attente de la position actuelle", arrival: "Arrivée estimée", progress: "Progression du trajet")
    case "es": return Words(waiting: "Esperando la ubicación actual", arrival: "Llegada estimada", progress: "Progreso del trayecto")
    case "it": return Words(waiting: "In attesa della posizione attuale", arrival: "Arrivo previsto", progress: "Avanzamento del viaggio")
    case "ru": return Words(waiting: "Ожидаем текущее местоположение", arrival: "Расчётное прибытие", progress: "Прогресс поездки")
    case "az": return Words(waiting: "Cari məkan gözlənilir", arrival: "Təxmini çatma", progress: "Səfərin gedişi")
    case "ja": return Words(waiting: "最新の現在地を待っています", arrival: "到着予定", progress: "移動の進み具合")
    case "zh": return Words(waiting: "正在等待当前位置", arrival: "预计到达", progress: "行程进度")
    case "ko": return Words(waiting: "현재 위치를 기다리는 중", arrival: "도착 예정", progress: "이동 진행률")
    default: return Words(waiting: "Waiting for current location", arrival: "Estimated arrival", progress: "Trip progress")
    }
  }()
}

private extension VeyoraNavigationAttributes.ContentState {
  var accent: Color { now ? nowOrange : navBlue }
  var headline: String { status ?? distance }

  /// Yeni rota ya da zayıf GPS: simge ve yazılar uygulamadan gelir (src/services/liveActivity.ts `troubleState`), eski varış bilgisi gizlenir.
  func forDisplay(isStale: Bool) -> Self {
    guard !arrived, isStale || status != nil else { return self }
    var shown = self
    if isStale {
      shown.status = "GPS"
      shown.distance = "GPS"
      shown.symbol = "location.slash"
      shown.street = Words.current.waiting
    }
    shown.now = false
    shown.eta = "—"
    shown.remaining = ""
    shown.left = ""
    return shown
  }
}

struct NavigationLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: VeyoraNavigationAttributes.self) { context in
      LockScreenNavigation(state: context.state.forDisplay(isStale: context.isStale), destination: context.attributes.destination)
        .activityBackgroundTint(Color.black.opacity(0.82))
        .activitySystemActionForegroundColor(.white)
    } dynamicIsland: { context in
      let state = context.state.forDisplay(isStale: context.isStale)
      return DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          HStack(spacing: 8) {
            ManeuverIcon(symbol: state.symbol, size: 30, tint: state.accent).accessibilityHidden(true)
            Text(state.headline)
              .font(.system(size: 26, weight: .bold, design: .rounded))
              .monospacedDigit()
              .lineLimit(1)
              .minimumScaleFactor(0.6)
          }
          .padding(.leading, 4)
        }
        DynamicIslandExpandedRegion(.trailing) {
          VStack(alignment: .trailing, spacing: 0) {
            Text(state.eta)
              .font(.system(size: 20, weight: .semibold, design: .rounded))
              .monospacedDigit()
              .accessibilityLabel(Words.current.arrival + " " + state.eta)
            Text(state.remaining)
              .font(.system(size: 13, weight: .medium))
              .foregroundStyle(.secondary)
          }
          .padding(.trailing, 4)
        }
        DynamicIslandExpandedRegion(.center) {
          Text(state.street)
            .font(.system(size: 16, weight: .semibold))
            .lineLimit(1)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        DynamicIslandExpandedRegion(.bottom) {
          VStack(spacing: 6) {
            TripProgress(value: state.progress, tint: navBlue)
            HStack {
              if !state.left.isEmpty {
                Text(state.left).monospacedDigit()
                Text("·").accessibilityHidden(true)
              }
              Text(context.attributes.destination).lineLimit(1)
              Spacer(minLength: 0)
            }
            .font(.system(size: 13, weight: .medium))
            .foregroundStyle(.secondary)
          }
          .padding(.horizontal, 4)
        }
      } compactLeading: {
        ManeuverIcon(symbol: state.symbol, size: 18, tint: state.accent)
          .accessibilityLabel(state.status ?? state.street)
      } compactTrailing: {
        Text(state.distance)
          .font(.system(size: 15, weight: .bold, design: .rounded))
          .monospacedDigit()
          .foregroundStyle(state.now ? nowOrange : .white)
          .lineLimit(1)
          .frame(maxWidth: 70)
          .accessibilityLabel(state.headline)
      } minimal: {
        ManeuverIcon(symbol: state.symbol, size: 16, tint: state.accent)
          .accessibilityLabel(state.status ?? state.distance)
      }
      .keylineTint(navBlue)
    }
  }
}

/// Manevra oku: SF Symbols, kalın.
struct ManeuverIcon: View {
  let symbol: String
  let size: CGFloat
  let tint: Color

  var body: some View {
    Image(systemName: symbol)
      .font(.system(size: size, weight: .bold))
      .foregroundStyle(tint)
  }
}

/// Yolculuk ilerleme çizgisi (uygulamadaki alt paneldeki gibi, uçta beyaz nokta).
struct TripProgress: View {
  let value: Double
  let tint: Color

  var body: some View {
    GeometryReader { proxy in
      let width = proxy.size.width
      let done = max(0, min(1, value)) * width
      ZStack(alignment: .leading) {
        Capsule().fill(Color.white.opacity(0.18))
        Capsule().fill(tint).frame(width: max(6, done))
        Circle()
          .fill(Color.white)
          .overlay(Circle().stroke(tint, lineWidth: 3))
          .frame(width: 12, height: 12)
          .offset(x: max(0, min(width - 12, done - 6)))
      }
    }
    .frame(height: 12)
    .accessibilityLabel(Words.current.progress)
    .accessibilityValue(value.formatted(.percent.precision(.fractionLength(0))))
  }
}

/// Kilit ekranı: solda mavi manevra bloğu, sağda yolculuk özeti.
struct LockScreenNavigation: View {
  let state: VeyoraNavigationAttributes.ContentState
  let destination: String

  var body: some View {
    VStack(spacing: 12) {
      HStack(alignment: .center, spacing: 12) {
        // Uygulamadaki manevra kartının küçük hâli.
        VStack(alignment: .leading, spacing: 4) {
          HStack(spacing: 8) {
            Image(systemName: state.symbol).font(.system(size: 28, weight: .bold)).accessibilityHidden(true)
            Text(state.headline)
              .font(.system(size: 30, weight: .bold, design: .rounded))
              .monospacedDigit()
              .lineLimit(1)
              .minimumScaleFactor(0.6)
          }
          Text(state.street)
            .font(.system(size: 15, weight: .semibold))
            .lineLimit(1)
        }
        .foregroundStyle(state.now ? darkInk : Color.white)
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(state.now ? nowOrange : lockScreenBlue))

        VStack(alignment: .trailing, spacing: 2) {
          Text(state.eta)
            .font(.system(size: 24, weight: .bold, design: .rounded))
            .monospacedDigit()
            .accessibilityLabel(Words.current.arrival + " " + state.eta)
          Text(state.remaining).font(.system(size: 14, weight: .semibold)).foregroundStyle(.white.opacity(0.7))
          Text(state.left).font(.system(size: 14, weight: .semibold)).foregroundStyle(.white.opacity(0.7))
        }
        .foregroundStyle(.white)
      }
      TripProgress(value: state.progress, tint: navBlue)
      HStack(spacing: 6) {
        Image(systemName: state.arrived ? "flag.checkered" : "mappin.and.ellipse")
        Text(destination).lineLimit(1)
        Spacer(minLength: 0)
        Text("Orvian").fontWeight(.semibold)
      }
      .font(.system(size: 13, weight: .medium))
      .foregroundStyle(.white.opacity(0.75))
    }
    .padding(16)
  }
}
