import { currentLanguage, t } from '../i18n';
import { catalogTwins, type Place } from './places';

/*
 * MÜZEKART (30 Aralık 2026): kartın geçtiği yerler, T.C. Kültür ve Turizm Bakanlığı'nın listesinden (muze.gov.tr,
 * scripts/build-museum-card.mjs). Fiyat ve saat burada durmaz; değiştikleri için resmî siteye gidilir.
 * MüzeKart T.C. vatandaşlarının kartıdır; yabancı ziyaretçinin kartı MuseumPass Türkiye'dir, geçtiği yerler biraz farklıdır.
 */
type RowId = number | string;
type Lists = { date: string; both: string; card: string; extra: string; extraPass: string };
type Entry = { card: boolean; pass: boolean };
let entries: Map<RowId, Entry> | undefined;
let checkedOn = '';

function table() {
  if (!entries) {
    const lists = require('./museumCard.json') as Lists;
    const built = new Map<RowId, Entry>();
    const add = (ids: string, entry: Entry) => ids.split(' ').forEach((id) => { if (id) built.set(/^\d/.test(id) ? Number(id) : id, entry); });
    add(lists.both, { card: true, pass: true });
    add(lists.card, { card: true, pass: false });
    add(lists.extra, { card: false, pass: false });
    add(lists.extraPass, { card: false, pass: true });
    checkedOn = lists.date;
    entries = built;
  }
  return entries;
}

/** Aynı kapıdan girilen ama kartın geçmediği bölümler (aynı sayfanın notu). MuseumPass Türkiye bunların çoğunda geçer. */
const inside: Record<string, string> = {
  170495: 'Harem Dairesi ve Aya İrini', 47611: 'Yamaç Evler', 64699469: 'Yamaç Evler', 115453100: 'Karanlık Kilise',
  21154563: 'Serçe Limanı Cam Batığı salonu', 1113602: 'Serçe Limanı Cam Batığı salonu',
};

export type MuseumCard = {
  card: boolean; pass: boolean;
  /** Kullanıcının kendi kartı: Türkçe arayüzde MüzeKart, öbür dillerde MuseumPass Türkiye. */
  valid: boolean;
  title: string; detail: string;
  /** Bilginin alındığı gün (YYYY-AA-GG). */
  date: string;
};

/** Veri seti satırının kart bilgisi; kimlik sayı = Wikidata, metin = OSM ("n4474589014"). */
export const rowMuseumCard = (id: RowId) => table().get(id);

function rowId(place: Place): RowId | undefined {
  const id = catalogTwins.get(place.id) ?? place.id;
  if (id.startsWith('wd-Q')) return Number(id.slice(4));
  const osm = /^osm-(node|way|relation)-(\d+)$/.exec(id);
  const own = osm ? osm[1][0] + osm[2] : undefined;
  if (own && table().has(own)) return own;
  return place.details?.wikidata ? Number(place.details.wikidata.slice(1)) : undefined;
}

const cardOf = (place: Place) => { const id = rowId(place); return id === undefined ? undefined : table().get(id); };

/** Rozet ve süzgeç için: bu yere kullanıcının kartıyla girilir mi? */
export function acceptsMuseumCard(place: Place) {
  const entry = cardOf(place);
  return Boolean(entry && (currentLanguage() === 'tr' ? entry.card : entry.pass));
}

export function museumCardOf(place: Place): MuseumCard | undefined {
  const entry = cardOf(place);
  if (!entry) return undefined;
  const local = currentLanguage() === 'tr';
  const valid = local ? entry.card : entry.pass;
  const part = local ? inside[String(rowId(place))] : undefined;
  return {
    ...entry, valid, date: checkedOn,
    title: local ? valid ? 'MüzeKart geçiyor' : 'MüzeKart geçmiyor' : valid ? t('MuseumPass Türkiye geçiyor') : t('MuseumPass Türkiye geçmiyor'),
    detail: part ? t('{yer} için ayrı bilet gerekir', { yer: t(part) }) : valid ? t('Kartınla bilet almadan girersin') : t('Ayrı bilet alman gerekir'),
  };
}

/** Asistanın yer bilgisine giden satır; kart bilgisi olmayan yerde boş. */
export function museumCardFact(name: string, id: RowId | undefined) {
  const entry = id === undefined ? undefined : table().get(id);
  if (!entry) return '';
  const part = inside[String(id)];
  return name + ': MüzeKart (card for Turkish citizens) is ' + (entry.card ? 'valid' : 'NOT valid') + ', MuseumPass Türkiye (card for foreign visitors) is '
    + (entry.pass ? 'valid' : 'NOT valid') + (part ? '; ' + part + ' needs a separate ticket with MüzeKart' : '') + ' (official list, muze.gov.tr). Prices change: refer to muze.gov.tr.';
}
export const placeCardFact = (place: Place) => museumCardFact(place.name, rowId(place));
