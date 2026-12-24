/*
 * SERVİS SAĞLIĞI (24 Aralık 2026). İki rota sunucusu var (OSRM, Valhalla; FOSSGIS). Ölçüm sırasında Valhalla bağlantıyı
 * dakikalarca kesti: her istek 5–20 sn zaman aşımını bekliyordu (ücretsiz yol araması, yürüyüş, varış seçimi). Artık
 * cevap vermeyen sunucu 45 sn (sonra 90, 135… en çok 5 dk) sorulmaz, öbürüyle devam edilir.
 * Telefon çevrimdışıyken iki sunucu da düşer; o zaman dinlendirme YOK: ağ gelince ilk deneme hemen çalışsın.
 */
type Health = { okAt: number; downUntil: number; failures: number };
const services = new Map<string, Health>();
const REST_MS = 45_000;
const REST_MAX_MS = 5 * 60_000;
const ALIVE_MS = 60_000;

export function reportService(service: string, ok: boolean, now = Date.now()) {
  const own = services.get(service) ?? { okAt: 0, downUntil: 0, failures: 0 };
  services.set(service, own);
  if (ok) { own.okAt = now; own.downUntil = 0; own.failures = 0; return; }
  own.failures += 1;
  let otherAlive = false;
  services.forEach((item, name) => { if (name !== service && now - item.okAt < ALIVE_MS) otherAlive = true; });
  if (otherAlive) own.downUntil = now + Math.min(REST_MAX_MS, REST_MS * own.failures);
}

/** Sunucu dinleniyor mu? (Tek seçenek oysa yine de sorulabilir.) */
export function serviceDown(service: string, now = Date.now()) { return (services.get(service)?.downUntil ?? 0) > now; }

/** Yalnız testler için. */
export function resetServices() { services.clear(); }
