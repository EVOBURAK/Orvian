/*
 * ROTADAN ÇIKIŞ KARARI (25 Aralık 2026). Kullanıcı: "rotadan çıkınca sıkıntılı ayarlıyor."
 * Eskiden tek ölçü uzaklıktı: 55 m + GPS doğruluğu. Mahallede paralel sokak 40–80 m ötede olduğundan yanlış sokağa giren
 * sürücü "rotada" sayılıyor, otoyolda kaçırılan çıkış 300–500 m sonra anlaşılıyordu; otoparktan (yoldan 100 m içeriden)
 * başlayınca da her 8 saniyede bir "rota yeniden hesaplanıyor" deniyordu. Artık birkaç kanıt birlikte:
 *  - Ayrılma: hareket yönü rotadan ≥ 40° sapmış ve uzaklık art arda büyüyor (kavşakta başka yola girmek) → ~25 m'de.
 *    Telefonun kendi yönü rotayla aynıysa ayrılma sayılmaz: yüksek binalar arasında konum sıçrar, Doppler yönü sıçramaz.
 *  - Hızlı yol: ≥ 50 km/sa ve iyi GPS'te uzaklık üç ölçüm art arda büyüyor (kaçırılan çıkış, küçük açılı ayrım).
 *  - Paralel yol: 35 m + doğruluktan uzakta 6 sn; telefonun yönü de rotadan başkaysa iki ölçüm yeter (sokak rotaya geri
 *    kıvrılınca uzaklık azalıyor, "büyüyor" kuralı sıfırlanıp yeni rota 10 sn gecikiyordu).
 *  - Ters yön ve eski geniş eşikler aynen durur (zayıf GPS'te yalnız onlar geçerli).
 *  - Rotaya henüz varılmadıysa (site içi, otopark) uzaklaşmadıkça "rota dışı" denmez. Yoldayken alınan yeni rotada bu pay
 *    küçüktür: cevap gelene kadar araç başka yola girdiyse beklenmez.
 * Yanlış alarmın bedeli küçük: sunucu aynı yolu verirse rota hiç değişmez (session.ts); `calm` sıkı kuralları bir süre
 * kapatır, uzaklık belirgin büyürse (kavşak kolu gerçekten ayrılıyorsa) beklemeden yeniden açar.
 * 29 Aralık 2026 (kullanıcı: "rotadan çıkınca karakter eski yerde kalıyor, geç hesaplıyor"): `leaving` ilk şüphedir; ekran
 * aracı çizgiden hemen ayırır, oturum yeni rotayı arka planda ister. Ayrılma eşiği 25 m'den 16 m'ye indi, telefonun yönü
 * tek başına da kanıt sayılır (hareket yönü için 10 m yol gerekiyordu, yavaş dönüşte karar 2-3 sn gecikiyordu).
 * Geri dönüş de tek ölçümle olmaz: ters yönde karşı şeritte giderken karar bir gelip bir gitmesin (benzetimde yeniden rota
 * isteği her seferinde iptal olup 16 sn gecikiyordu).
 */
export type DeviationSample = {
  now: number;
  /** Rotaya uzaklık (m). */
  offset: number;
  accuracy: number;
  speed: number;
  /** Hareket yönü ile rotanın o noktadaki yönü arasındaki açı; yeterince yol alınmadıysa undefined. */
  angle?: number;
  /** Telefonun ölçtüğü gidiş yönü (Doppler) ile rota arasındaki açı; yavaşken ya da yön gelmiyorsa undefined. */
  course?: number;
  /** Rotanın tersine gidiyor; undefined: bu ölçümde bilinmiyor (önceki karar sürer). */
  backwards?: boolean;
};

/** Rotaya bu kadar yaklaşınca "rotaya girdi" sayılır. */
const JOINED_M = 35;
const TIGHT_ACCURACY_M = 35;
const CALM_MS = 15_000;
const CALM_GROWTH_M = 20;
/** Rotaya varmadan önce uzaklaşmaya tanınan pay (m): otoparktan çıkarken / yolda giderken. */
const START_SLACK_M = 60;
const MOVING_SLACK_M = 15;

export class DeviationTracker {
  private off = false;
  /** Sıkı kurallarla (yakın mesafede) çıkıldı: geri dönüş için gerçekten çizgiye yaklaşmak gerekir. */
  private tight = false;
  private confirmed = false;
  private lastOffset = 0;
  private wide = { count: 0, since: 0 };
  private apart = { count: 0, since: 0 };
  /** Çizgiden uzakta ve başka yöne giderken art arda ölçüm. */
  private severed = 0;
  private slackM = START_SLACK_M;
  private diverging = 0;
  private growing = 0;
  private joined = false;
  private nearest = Number.POSITIVE_INFINITY;
  private calmUntil = 0;
  private calmOffset = 0;
  /** Ters yönde çıkıldı: dönüş için hareket yönünün de rotaya uyması gerekir. */
  private reversed = false;
  private lastBackwards = false;
  private inside = 0;
  private readonly walking: boolean;

  constructor(walking: boolean) { this.walking = walking; }

  /** Yeni rota benimsendi (`moving`: araç yoldayken). */
  reset(moving = false) {
    this.slackM = moving ? MOVING_SLACK_M : START_SLACK_M;
    this.severed = 0;
    this.settle();
    this.lastOffset = 0; this.diverging = 0; this.growing = 0; this.lastBackwards = false;
    this.wide = { count: 0, since: 0 };
    this.apart = { count: 0, since: 0 };
    this.joined = false;
    this.nearest = Number.POSITIVE_INFINITY;
  }

  /** Yanlış alarm (sunucu aynı yolu verdi): bir süre yalnız geniş eşikler. */
  calm(now: number) {
    const { joined, nearest, lastOffset, slackM } = this;
    this.reset();
    this.slackM = slackM;
    this.calmOffset = lastOffset;
    this.joined = joined;
    this.nearest = nearest;
    this.calmUntil = now + CALM_MS;
  }

  /** Son kararın dayandığı kanıt (test ve teşhis için). */
  reason?: 'genis' | 'ters' | 'ayrilma' | 'uzaklasma' | 'paralel';

  /** `off`: rota dışında; `sure`: geniş eşiği de aştı (yanlış alarm değil); `confirmed`: yeniden rota istenmeli;
   *  `leaving`: büyük olasılıkla ayrılıyor (karar kesinleşmedi). */
  update(sample: DeviationSample) {
    const { now, offset, speed, angle } = sample;
    const backwards = sample.backwards ?? this.lastBackwards;
    this.lastBackwards = backwards;
    const accuracy = Math.max(0, sample.accuracy);
    const slack = Math.min(60, accuracy);
    // Uzaklık büyüyor / belirgin azaldı. Arada kalan (gürültülü) ölçüm biriken kanıtı ne artırır ne siler.
    const grew = offset > this.lastOffset + 1.5;
    const shrank = offset < this.lastOffset - 4;
    this.lastOffset = offset;

    if (!this.joined) {
      this.nearest = Math.min(this.nearest, offset);
      if (offset <= JOINED_M) this.joined = true;
      // Henüz yola çıkmadı: yaklaşırken ya da yerinde dururken rota dışı sayılmaz.
      else if (!backwards && offset <= this.nearest + this.slackM + slack) return { off: false, sure: false, confirmed: false, leaving: false };
    }

    const tolerance = (this.walking ? 35 : 55) + slack;
    const outside = offset > (this.off && !this.tight ? tolerance * 0.7 : tolerance) || backwards;
    if (outside) {
      if (!this.wide.count) this.wide.since = now;
      this.wide.count += 1;
    } else this.wide.count = 0;
    const clear = backwards || offset > (this.walking ? 90 : 140) + slack;
    let confirmed = outside && (clear ? this.wide.count >= 2 && now - this.wide.since >= 2_000 : this.wide.count >= 3 && now - this.wide.since >= 4_000);

    let close = false;
    let leaving = false;
    if (!this.walking && accuracy <= TIGHT_ACCURACY_M && (now >= this.calmUntil || offset > this.calmOffset + CALM_GROWTH_M)) {
      const away = angle === undefined ? sample.course : Math.min(angle, sample.course ?? 180);
      const turned = away === undefined ? undefined : away > 40;
      // Üst sınır: bir anda yüzlerce metre sıçrayan konum ayrılma değildir, onu geniş kural tartar.
      leaving = Boolean(turned) && !shrank && offset > Math.max(9, accuracy + 2) && offset < 120;
      if (offset <= Math.max(16, accuracy + 8) || shrank || turned === false) this.diverging = 0;
      else if (turned && grew) this.diverging += 1;
      if (speed < 14 || accuracy > 20 || offset <= 18 + accuracy || shrank) this.growing = 0;
      else if (grew) this.growing += 1;
      const far = offset > 35 + accuracy * 1.2 && speed > 2;
      if (far) {
        if (!this.apart.count) this.apart.since = now;
        this.apart.count += 1;
      } else this.apart.count = 0;
      if (!far || turned === false) this.severed = 0;
      else if (turned) this.severed += 1;
      close = this.diverging >= 2 || this.severed >= 2 || this.growing >= 3 || (this.apart.count >= 5 && now - this.apart.since >= 6_000);
    }

    if (confirmed || close) {
      if (!this.confirmed) this.reason = confirmed ? (backwards ? 'ters' : 'genis') : this.diverging >= 2 || this.severed >= 2 ? 'ayrilma' : this.growing >= 3 ? 'uzaklasma' : 'paralel';
      this.off = true;
      this.confirmed = true;
      this.inside = 0;
      if (!outside) this.tight = true;
    } else if (this.off) {
      // Geri dönüş: sıkı kuralda çizginin üstünde, ters yönde hareket yönü de uymuş; istek atıldıysa art arda iki ölçüm.
      const aligned = angle !== undefined && angle < 50;
      const back = this.tight ? offset <= Math.max(15, accuracy + 5) && (angle === undefined || aligned) : !outside && (!this.reversed || aligned);
      this.inside = back ? this.inside + 1 : 0;
      if (this.inside >= (this.confirmed ? 2 : 1)) this.settle();
    } else if (outside) this.off = true;
    if (this.off && backwards) this.reversed = true;
    confirmed = this.confirmed && this.off;
    return { off: this.off, sure: outside, confirmed, leaving: leaving || this.growing >= 2 };
  }

  private settle() { this.off = false; this.tight = false; this.confirmed = false; this.reversed = false; this.inside = 0; }
}
