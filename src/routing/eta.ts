/*
 * UYARLAMALI VARIŞ SÜRESİ (15 Aralık 2026).
 * Rota servisinin süre tahmini sabittir: OSRM şehir içinde iyimser (Kadıköy → Taksim 18 dk dedi, gerçekte ~33), Valhalla
 * kırsalda kötümser. Trafik verisi de yok. Bu yüzden navigasyon sırasında gerçekte nasıl ilerlediğin ölçülür:
 *  - Her konumda "rotanın tahmini bu aralık için kaç saniye diyordu" (kalan sürenin azalması) ile gerçekte geçen süre
 *    karşılaştırılır; son ~15 dakikalık yolun toplamından bir "tempo" (gerçek / tahmin) çıkar.
 *  - Kırmızı ışık, kısa trafik durması sayılır (yolun gerçeği); 90 sn'den uzun duruş (mola, akaryakıt, park) sayılmaz.
 *  - Tempo ölçülene kadar kişisel tempo (önceki sürüşlerinden öğrenilen, cihazda) kullanılır; yeterli yol gidince
 *    (≈ 8 dk'lık tahmin) ölçülen tempo ağır basar.
 *  - Ölçülen tempo yakın yola (önündeki ~30 dk) tam uygulanır; daha uzağı yarı yarıya (şehirden çıkınca koşul değişir).
 * Saf sınıf: ağ, saat ya da React yok; saat dışarıdan verilir (test edilebilir).
 */

/** Pencere: son ~15 dakikalık (rota tahminiyle) yol. Saatle değil yolla ölçülür: mola sırasında bilgi yaşlanmaz. */
const WINDOW_PREDICTED_S = 15 * 60;
/** Bu kadar saniyelik tahmini yol ölçülünce ölçülen tempo tam güvenle kullanılır. */
const FULL_CONFIDENCE_S = 480;
/** Bundan uzun duruş mola/park sayılır, tempoya girmez. */
const LONG_STOP_S = 90;
/** İki konum arası bundan uzunsa (uygulama arka planda kaldı vb.) aralık sayılmaz. */
const MAX_GAP_S = 120;
/** Ölçülen tempo bu kadar yola (s) tam uygulanır. */
const NEAR_HORIZON_S = 30 * 60;
const MIN_PACE = 0.7;
const MAX_PACE = 2.2;

type Interval = { predicted: number; actual: number };

export class PaceTracker {
  private prior: number;
  private window: Interval[] = [];
  private last?: { at: number; along: number; remaining: number };
  private still = 0;
  private stillPredicted = 0;
  /** Bütün yolculuğun toplamı (kişisel tempoyu güncellemek için). */
  private tripPredicted = 0;
  private tripActual = 0;

  /** `prior`: kişisel tempo (1 = rota servisinin tahmini kadar). */
  constructor(prior = 1) {
    this.prior = clampPace(prior);
  }

  /** Yeniden rota: kalan süre başka modelden gelir, iki ölçüm arası fark hesaplanmaz (pencere korunur). */
  resetSegment() { this.last = undefined; }

  /**
   * Yeni ölçüm. `remaining`: rotanın ham kalan süre tahmini (s), `along`: rotadaki konum (m), `speed`: m/sn.
   * Tahmin edilen (GPS'siz) konumlar verilmemeli.
   */
  sample(at: number, along: number, remaining: number, speed?: number) {
    const last = this.last;
    this.last = { at, along, remaining };
    if (!last) return;
    const actual = (at - last.at) / 1000;
    if (actual <= 0 || actual > MAX_GAP_S) { this.flushStill(); return; }
    const predicted = Math.max(0, last.remaining - remaining);
    const stopped = (speed ?? 99) < 1 && Math.abs(along - last.along) < 6;
    if (stopped) {
      this.still += actual;
      this.stillPredicted += predicted;
      return;
    }
    this.flushStill();
    this.push({ predicted, actual });
  }

  /** Duruş bitti: kısa duruş (ışık, sıkışma) sayılır, uzun duruş (mola) atılır. */
  private flushStill() {
    if (this.still > 0 && this.still <= LONG_STOP_S) this.push({ predicted: this.stillPredicted, actual: this.still });
    this.still = 0;
    this.stillPredicted = 0;
  }

  private windowPredicted = 0;

  private push(item: Interval) {
    this.window.push(item);
    this.windowPredicted += item.predicted;
    this.tripPredicted += item.predicted;
    this.tripActual += item.actual;
    while (this.window.length > 1 && this.windowPredicted - this.window[0].predicted >= WINDOW_PREDICTED_S) {
      this.windowPredicted -= this.window.shift()!.predicted;
    }
  }

  /** Şu anki tempo ve güveni (0–1). */
  get pace() {
    let predicted = 0;
    let actual = 0;
    for (const item of this.window) { predicted += item.predicted; actual += item.actual; }
    // Henüz gidilmeyen ama süren kısa duruş da gerçektir (kırmızı ışıkta ETA anında kaymasın diye yarım ağırlık).
    if (this.still > 0 && this.still <= LONG_STOP_S) actual += this.still * 0.5;
    const confidence = Math.min(1, predicted / FULL_CONFIDENCE_S);
    const measured = predicted > 20 ? clampPace(actual / predicted) : this.prior;
    return { value: this.prior + (measured - this.prior) * confidence, confidence };
  }

  /** Rotanın ham kalan süresinden düzeltilmiş kalan süre. */
  adjust(remaining: number) {
    if (!(remaining > 0)) return 0;
    const pace = this.pace.value;
    const near = Math.min(remaining, NEAR_HORIZON_S);
    const far = remaining - near;
    return near * pace + far * (this.prior + (pace - this.prior) * 0.5);
  }

  /** Yolculuğun tamamının temposu (kişisel tempo için); yeterli yol yoksa undefined. */
  get tripPace() {
    return this.tripPredicted >= 600 ? clampPace(this.tripActual / this.tripPredicted) : undefined;
  }
}

function clampPace(value: number) {
  return Number.isFinite(value) ? Math.max(MIN_PACE, Math.min(MAX_PACE, value)) : 1;
}

/** Kişisel tempoyu yeni yolculukla günceller (yavaş öğrenir; tek kötü yolculuk her şeyi bozmasın). */
export function learnPace(previous: number | undefined, trip: number) {
  const base = previous && Number.isFinite(previous) ? previous : 1;
  return Math.max(0.85, Math.min(1.6, base * 0.7 + trip * 0.3));
}
