/** Türkçe katlama (data/searchCatalog.normalizeSearch ile aynı; büyük katalog modülünü içe almamak için kopya). */
function normalizeSearch(value: string) {
  return value.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i').replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/*
 * OTEL ADI EŞLEŞTİRME (15 Aralık 2026, ölçüldü). OSM'de aynı otel çoğu zaman iki kez var: bir yerde "Hotel Grand Yavuz",
 * binada "Grand Yavuz"; ya da "Aşkın Hotel" / "Askın Hotel" (Sultanahmet'te 752 kaydın 33 çifti). Eski ikiz ayıklama
 * yalnız birebir aynı adı yakalıyordu. Ayrıca hazır GeoNames kataloğu ("Modern Sultan Hotel") OSM'deki kaydın
 * ("Modern Sultun Hotel") üstüne ikinci bir işaret koyuyordu; Booking fiyatı da "Grand" gibi tek ortak kelimeyle
 * yanlış otele bağlanabiliyordu.
 * Anahtar: Türkçe katlanmış ad, cins kelimeleri (otel, hotel, butik, suites, pansiyon…) atılmış.
 */
const generic = new Set(['otel', 'oteli', 'hotel', 'hotels', 'butik', 'boutique', 'suite', 'suites', 'resort', 'spa', 'pansiyon', 'pansiyonu',
  'pension', 'hostel', 'apart', 'apartments', 'apartment', 'motel', 'the', 've', 'and', 'by']);

export function hotelWords(name: string) {
  return normalizeSearch(name).replace(/[^\p{L}\p{N} ]+/gu, ' ').split(/\s+/).filter((word) => word.length > 1 && !generic.has(word));
}

export function hotelKey(name: string) {
  return hotelWords(name).join(' ');
}

/** İki dizgi arasında en çok `max` düzenleme var mı (kısa yazım hataları: sultan/sultun, askin/aşkın). */
function withinEdits(a: string, b: string, max: number) {
  if (Math.abs(a.length - b.length) > max) return false;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j += 1) {
      const value = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      row.push(value);
      if (value < best) best = value;
    }
    if (best > max) return false;
    previous = row;
  }
  return previous[b.length] <= max;
}

/**
 * Ad benzerliği 0–1. 1: anahtarlar aynı ya da (≥6 harf) bir-iki harf farkı. Değilse ayırt edici kelimelerin örtüşmesi
 * (Jaccard); tek kelimelik adda o kelime öbüründe geçmeli. "Grand Hyatt" ile "Grand Yavuz" 0,33 (eşleşmez).
 */
export function hotelSimilarity(a: string, b: string) {
  const keyA = hotelKey(a);
  const keyB = hotelKey(b);
  if (!keyA || !keyB) return 0;
  if (keyA === keyB) return 1;
  if (Math.min(keyA.length, keyB.length) >= 6 && withinEdits(keyA, keyB, keyA.length >= 12 ? 2 : 1)) return 0.95;
  const wordsA = new Set(keyA.split(' '));
  const wordsB = new Set(keyB.split(' '));
  let shared = 0;
  for (const word of wordsA) if (wordsB.has(word)) shared += 1;
  const union = wordsA.size + wordsB.size - shared;
  // Tek kelimelik ad öbür adın yarısı ("Maya" / "Bodrum Maya"): yalnız çok yakınsa (60 m) aynı otel.
  if (shared && (wordsA.size === 1 || wordsB.size === 1) && shared === Math.min(wordsA.size, wordsB.size) && Math.max(wordsA.size, wordsB.size) <= 2) return 0.6;
  return union ? shared / union : 0;
}

/** Aynı otel mi: ad benzerliği ve uzaklık birlikte (adı aynıysa 300 m, çok benziyorsa 200 m, yarı benziyorsa 60 m). */
export function sameHotel(nameA: string, nameB: string, meters: number) {
  if (meters > 300) return false;
  const similarity = hotelSimilarity(nameA, nameB);
  return similarity >= 0.95 || (similarity >= 0.66 && meters <= 200) || (similarity >= 0.5 && meters <= 60);
}
