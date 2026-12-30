import { catalogTwins, type Place } from './places';

/**
 * Bir yere gerçekte ne kadar gidildiği (30 Aralık 2026), 0–100. Yayımlanmış ziyaretçi sayısı olan yerde o sayıdan (100 bin = 60,
 * 1 milyon = 80, 8 milyon = 98), olmayanda Vikipedi okunması, dil sayısı ve türden tahmin: scripts/build-place-popularity.mjs.
 * Eskiden sıralama yalnız Vikipedi dil sayısıydı: Truva (112 dil, yılda 360 bin kişi) Topkapı Sarayı'nın (78 dil, 4,7 milyon) önündeydi,
 * Kapalıçarşı ile Taksim hiç yoktu. Bütün öneriler (gün planı, gezi, Keşfet, harita, asistan, bildirim) bu puanı okur.
 */
let scores: Map<number | string, number> | undefined;
function table() {
  if (!scores) {
    scores = new Map();
    for (const part of (require('./placePopularity.json') as { scores: string }).scores.split(',')) {
      const at = part.lastIndexOf(' ');
      const id = part.slice(0, at);
      scores.set(id.charCodeAt(0) === 58 ? id.slice(1) : Number.parseInt(id, 36), Number(part.slice(at + 1)));
    }
  }
  return scores;
}

/** Tabloda olmayan yer: yalnız dil sayısından, düşük tutulur (betikteki `plain` ile aynı). */
const plainScore = (links: number) => Math.round(6 * Math.log2(1 + links));

/** Veri seti satırının puanı; kimlik sayı = Wikidata, metin = OSM ("r21470858"). */
export const rowPopularity = (id: number | string, links: number) => table().get(id) ?? plainScore(links);

/** Puanın "Vikipedi dil sayısı" cinsinden karşılığı: logaritmayla çalışan eski ölçüler aynı terazide kalsın (98 puan ≈ 141 dil). */
export const linksForScore = (score: number) => 2 ** (score / 13.7) - 1;

export function popularityOf(place: Place): number {
  const id = catalogTwins.get(place.id) ?? place.id;
  const osm = /^osm-(node|way|relation)-(\d+)$/.exec(id);
  const known = id.startsWith('wd-Q') ? table().get(Number(id.slice(4))) : osm ? table().get(osm[1][0] + osm[2]) : undefined;
  if (known !== undefined) return known;
  const details = place.details;
  // Kaynağı farklı kayıt (canlı OSM) Wikidata kimliğini ayrıntısında taşır.
  const twin = details?.wikidata ? table().get(Number(details.wikidata.slice(1))) : undefined;
  return twin ?? Math.max(plainScore(details?.sitelinks ?? 0), details?.unesco ? 55 : 0);
}
export const visitLinks = (place: Place) => linksForScore(popularityOf(place));
