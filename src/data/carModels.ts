import type { FuelKind } from '../services/tripInsights';
import type { CarBody } from './carBodies';

/*
 * ARAÇ MODELLERİ (30 Aralık 2026): Türkiye'de yaygın araçların karma tüketim TAHMİNİ (L/100 km, elektrikte kWh/100 km).
 * Katalog değeri değildir: şehir ve şehir dışı karışık günlük kullanım için yuvarlak değerlerdir. Yapay zekâ kapalıyken, internet
 * yokken ve marka/model seçerken kullanılır; kullanıcının kendi ölçtüğü tüketim (yakıt defteri) her zaman önce gelir.
 * Sıra: benzin, dizel, LPG, hibrit, elektrik. 0: o yakıtı yok. LPG verilmediyse benzinin 1,25 katı alınır.
 */
type Numbers = readonly [number, number, number, number, number];
const FUELS: readonly FuelKind[] = ['benzin', 'dizel', 'lpg', 'hibrit', 'elektrik'];

const catalog: Record<string, Record<string, Numbers>> = {
  Fiat: { Egea: [7, 5.2, 0, 5.6, 0], Doblo: [8.6, 6.3, 0, 0, 0], Fiorino: [7.4, 5.6, 0, 0, 0], Linea: [7.5, 5.4, 0, 0, 0], Albea: [7.8, 5.6, 0, 0, 0], Punto: [6.6, 5, 0, 0, 0], Panda: [5.8, 0, 0, 5.2, 0], 500: [5.8, 0, 0, 5.1, 14.5], '500X': [7.4, 5.4, 0, 5.8, 0], Ducato: [0, 9, 0, 0, 0] },
  Renault: { Clio: [6.2, 4.6, 0, 4.7, 0], Megane: [7, 5.1, 0, 5.2, 17], Symbol: [6.8, 4.8, 0, 0, 0], Taliant: [6.3, 0, 8, 0, 0], Captur: [6.6, 5.2, 0, 5.3, 0], Kadjar: [7.3, 5.5, 0, 0, 0], Austral: [7.2, 0, 0, 5.4, 0], Fluence: [7.6, 5.2, 0, 0, 0], Kangoo: [7.8, 6, 0, 0, 0], Talisman: [7.6, 5.6, 0, 0, 0], Zoe: [0, 0, 0, 0, 17] },
  Dacia: { Duster: [7.2, 5.6, 8.8, 5.5, 0], Sandero: [6.3, 4.9, 7.9, 0, 0], Logan: [6.5, 4.8, 8.1, 0, 0], Jogger: [6.8, 0, 8.6, 5.3, 0], Dokker: [7.6, 5.4, 0, 0, 0], Lodgy: [7.4, 5.3, 0, 0, 0], Spring: [0, 0, 0, 0, 14.5] },
  Volkswagen: { Polo: [6.2, 4.6, 0, 0, 0], Golf: [6.6, 5, 0, 0, 0], Passat: [7.2, 5.4, 0, 0, 0], Jetta: [6.9, 5.2, 0, 0, 0], Tiguan: [8, 6.4, 0, 0, 0], 'T-Roc': [7, 5.4, 0, 0, 0], 'T-Cross': [6.4, 0, 0, 0, 0], Taigo: [6.3, 0, 0, 0, 0], Caddy: [7.4, 5.9, 0, 0, 0], Transporter: [0, 8.2, 0, 0, 0], Touareg: [0, 8.3, 0, 0, 0], 'ID.4': [0, 0, 0, 0, 19] },
  Ford: { Focus: [7, 5, 0, 0, 0], Fiesta: [6.3, 4.7, 0, 0, 0], Puma: [6.3, 0, 0, 0, 0], Kuga: [8, 6.3, 0, 5.9, 0], Mondeo: [8, 5.7, 0, 5.8, 0], 'C-Max': [7.4, 5.3, 0, 0, 0], EcoSport: [7, 5.2, 0, 0, 0], Courier: [7, 5.6, 0, 0, 0], Connect: [0, 6.3, 0, 0, 0], Custom: [0, 8.3, 0, 0, 0], Transit: [0, 9.5, 0, 0, 0], Ranger: [0, 9.2, 0, 0, 0] },
  Toyota: { Corolla: [6.8, 4.9, 0, 4.8, 0], 'C-HR': [7.3, 0, 0, 5, 0], Yaris: [6, 0, 0, 4.3, 0], RAV4: [8, 0, 0, 5.9, 0], Auris: [6.8, 4.9, 0, 4.9, 0], Avensis: [7.6, 5.7, 0, 0, 0], 'Proace City': [0, 5.9, 0, 0, 0], Hilux: [0, 9, 0, 0, 0] },
  Hyundai: { i10: [5.8, 0, 0, 0, 0], i20: [6.4, 4.7, 0, 0, 0], i30: [6.9, 5, 0, 0, 0], Accent: [6.8, 5, 0, 0, 0], Bayon: [6.2, 0, 0, 0, 0], Elantra: [7.2, 5.2, 0, 5, 0], Tucson: [8.2, 6.3, 0, 6, 0], Kona: [6.9, 5.4, 0, 5, 16.5], Getz: [6.5, 5, 0, 0, 0] },
  Kia: { Picanto: [5.8, 0, 0, 0, 0], Rio: [6.4, 4.7, 0, 0, 0], Stonic: [6.4, 5, 0, 0, 0], Ceed: [6.9, 5, 0, 0, 0], Cerato: [7.2, 5.1, 0, 0, 0], Sportage: [8.2, 6.3, 0, 6, 0], Sorento: [0, 7.2, 0, 7, 0], Niro: [0, 0, 0, 4.9, 17], EV6: [0, 0, 0, 0, 19] },
  Honda: { Civic: [7, 4.9, 8.9, 5, 0], City: [6.3, 0, 0, 0, 0], Jazz: [5.9, 0, 0, 4.7, 0], 'HR-V': [7, 0, 0, 5.6, 0], 'CR-V': [8.2, 6.3, 0, 6.6, 0], Accord: [8.2, 0, 0, 0, 0], PCX: [2.4, 0, 0, 0, 0], Activa: [2.2, 0, 0, 0, 0] },
  Opel: { Corsa: [6.3, 4.6, 0, 0, 16.5], Astra: [6.9, 4.9, 9, 0, 0], Insignia: [7.8, 5.6, 0, 0, 0], Mokka: [6.6, 5.4, 0, 0, 17], Crossland: [6.5, 4.9, 0, 0, 0], Grandland: [7, 5.5, 0, 0, 0], Combo: [0, 5.8, 0, 0, 0], Vectra: [8.6, 6.3, 0, 0, 0], Zafira: [8, 5.8, 0, 0, 0] },
  Peugeot: { 206: [7, 4.9, 0, 0, 0], 207: [6.9, 4.9, 0, 0, 0], 208: [5.9, 4.6, 0, 0, 16.5], 301: [6.8, 4.7, 0, 0, 0], 307: [7.6, 5.3, 0, 0, 0], 308: [6.3, 4.8, 0, 0, 0], 408: [6.7, 0, 0, 0, 0], 508: [7.2, 5.4, 0, 0, 0], 2008: [6.4, 4.9, 0, 0, 17.5], 3008: [7.1, 5.5, 0, 0, 0], 5008: [7.4, 5.7, 0, 0, 0], Partner: [0, 5.6, 0, 0, 0], Rifter: [0, 5.8, 0, 0, 0] },
  Citroën: { C3: [6, 4.6, 0, 0, 0], C4: [6.4, 4.9, 0, 0, 17], 'C4 X': [6.3, 4.9, 0, 0, 17], 'C-Elysée': [6.9, 4.7, 0, 0, 0], 'C5 Aircross': [7.3, 5.7, 0, 0, 0], Berlingo: [0, 5.7, 0, 0, 0], Nemo: [0, 5.3, 0, 0, 0] },
  Škoda: { Fabia: [6, 4.6, 0, 0, 0], Rapid: [6.2, 4.7, 0, 0, 0], Scala: [6.3, 0, 0, 0, 0], Octavia: [6.4, 5, 0, 0, 0], Superb: [7.2, 5.5, 0, 0, 0], Kamiq: [6.3, 0, 0, 0, 0], Karoq: [7, 5.6, 0, 0, 0], Kodiaq: [8.2, 6.6, 0, 0, 0] },
  Seat: { Ibiza: [6.1, 4.7, 0, 0, 0], Leon: [6.6, 5, 0, 0, 0], Arona: [6.3, 5, 0, 0, 0], Ateca: [7, 5.6, 0, 0, 0], Toledo: [6.4, 4.8, 0, 0, 0] },
  Nissan: { Micra: [6.2, 4.6, 0, 0, 0], Juke: [6.7, 5, 0, 5.5, 0], Qashqai: [7.2, 5.4, 0, 5.9, 0], 'X-Trail': [8, 6.2, 0, 6.8, 0], Navara: [0, 9, 0, 0, 0] },
  Togg: { T10X: [0, 0, 0, 0, 19], T10F: [0, 0, 0, 0, 17] },
  Tesla: { 'Model Y': [0, 0, 0, 0, 17], 'Model 3': [0, 0, 0, 0, 15.5] },
  BYD: { 'Atto 3': [0, 0, 0, 0, 18], Dolphin: [0, 0, 0, 0, 16.5], Seal: [0, 0, 0, 0, 17.5], 'Seal U': [0, 0, 0, 6, 20] },
  MG: { ZS: [7.5, 0, 0, 5.6, 18], HS: [8.3, 0, 0, 0, 0], MG4: [0, 0, 0, 0, 17] },
  Chery: { 'Omoda 5': [8.3, 0, 0, 0, 0], 'Tiggo 7': [8.5, 0, 0, 0, 0], 'Tiggo 8': [9.2, 0, 0, 0, 0] },
  BMW: { '1 Serisi': [6.9, 5.1, 0, 0, 0], '3 Serisi': [7.6, 5.6, 0, 0, 0], '5 Serisi': [8, 6, 0, 0, 0], X1: [7.6, 5.9, 0, 0, 0], X3: [8.8, 6.9, 0, 0, 0], X5: [0, 8.2, 0, 0, 0], i4: [0, 0, 0, 0, 19] },
  'Mercedes-Benz': { 'A Serisi': [6.8, 5.2, 0, 0, 0], 'C Serisi': [7.6, 5.8, 0, 0, 0], 'E Serisi': [8.2, 6.2, 0, 0, 0], CLA: [6.9, 5.2, 0, 0, 0], GLA: [7.4, 5.8, 0, 0, 0], Vito: [0, 8, 0, 0, 0], Sprinter: [0, 10, 0, 0, 0] },
  Audi: { A3: [6.7, 5.1, 0, 0, 0], A4: [7.4, 5.6, 0, 0, 0], A6: [8, 6, 0, 0, 0], Q2: [6.6, 5.3, 0, 0, 0], Q3: [7.9, 6.2, 0, 0, 0], Q5: [8.9, 6.8, 0, 0, 0] },
  Volvo: { S60: [7.8, 5.7, 0, 0, 0], XC40: [7.9, 0, 0, 7, 20], XC60: [8.8, 6.8, 0, 7.9, 0], XC90: [0, 7.8, 0, 8.6, 0] },
  Mazda: { 3: [6.8, 0, 0, 0, 0], 'CX-5': [8, 6.2, 0, 0, 0] },
  Suzuki: { Swift: [5.5, 0, 0, 5, 0], Vitara: [6.4, 0, 0, 5.9, 0], 'S-Cross': [6.3, 0, 0, 5.8, 0] },
  Jeep: { Renegade: [7.9, 5.9, 0, 6.2, 0], Compass: [8.2, 6.2, 0, 6.4, 0], Avenger: [6.3, 0, 0, 5.4, 16.5] },
  Cupra: { Formentor: [7.4, 0, 0, 0, 0] },
  Mitsubishi: { L200: [0, 8.9, 0, 0, 0], ASX: [7.6, 0, 0, 0, 0], Lancer: [7.9, 0, 0, 0, 0] },
  Subaru: { Forester: [8.8, 0, 0, 8.2, 0], XV: [8, 0, 0, 7.6, 0] },
  Isuzu: { 'D-Max': [0, 8.9, 0, 0, 0] },
  'Land Rover': { 'Range Rover Evoque': [9, 7.2, 0, 0, 0], 'Discovery Sport': [9.2, 7.5, 0, 0, 0] },
  'Alfa Romeo': { Giulietta: [7.4, 5.3, 0, 0, 0], Tonale: [0, 0, 0, 6.5, 0] },
  Tofaş: { Şahin: [9.5, 0, 11.5, 0, 0], Doğan: [9.3, 0, 11.3, 0, 0], Kartal: [9.6, 0, 11.8, 0, 0] },
  Yamaha: { NMAX: [2.7, 0, 0, 0, 0], XMAX: [3.3, 0, 0, 0, 0], 'MT-07': [4.6, 0, 0, 0, 0] },
};

export const carBrands = Object.keys(catalog);

/** Karşılaştırma için sade ad: "Citroën" = "citroen", "T-Roc" = "troc". */
const plain = (text: string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replaceAll('ı', 'i').replace(/[^a-z0-9]/g, '');

export function findBrand(text: string) {
  const wanted = plain(text);
  return wanted ? carBrands.find((brand) => plain(brand) === wanted) ?? (wanted === 'mercedes' ? 'Mercedes-Benz' : wanted === 'vw' ? 'Volkswagen' : undefined) : undefined;
}
export function suggestBrands(text: string) {
  const wanted = plain(text);
  return carBrands.filter((brand) => plain(brand).startsWith(wanted));
}
export function suggestModels(brand: string, text: string) {
  const models = Object.keys(catalog[findBrand(brand) ?? ''] ?? {});
  const wanted = plain(text);
  return models.filter((model) => plain(model).startsWith(wanted));
}

function numbersOf(brand: string, model: string): Numbers | undefined {
  const models = catalog[findBrand(brand) ?? ''];
  const wanted = plain(model);
  if (!models || !wanted) return undefined;
  // "Egea Cross 1.4" → Egea: yazılan ad modelle başlıyorsa en uzun eşleşen.
  const name = Object.keys(models).filter((item) => wanted.startsWith(plain(item))).sort((a, b) => plain(b).length - plain(a).length)[0];
  return name ? models[name] : undefined;
}

/** Bu modelin satıldığı yakıt türleri (bilinmiyorsa hepsi). */
export function modelFuels(brand: string, model: string): readonly FuelKind[] {
  const numbers = numbersOf(brand, model);
  return numbers ? FUELS.filter((fuel, index) => numbers[index] > 0 || (fuel === 'lpg' && numbers[0] > 0)) : FUELS;
}

/** Listedeki tahmin; model listede yoksa undefined. */
export function knownConsumption(brand: string, model: string, fuel: FuelKind) {
  const numbers = numbersOf(brand, model);
  if (!numbers) return undefined;
  const value = numbers[FUELS.indexOf(fuel)];
  return value > 0 ? value : fuel === 'lpg' && numbers[0] > 0 ? Math.round(numbers[0] * 12.5) / 10 : undefined;
}

/** Motor hacmi seçenekleri (litre); elektriklide yok. */
export const engineSizes: Partial<Record<FuelKind, readonly number[]>> = {
  benzin: [1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.8, 2, 2.5, 3], dizel: [1.3, 1.4, 1.5, 1.6, 1.9, 2, 2.2, 2.5, 3], lpg: [1, 1.2, 1.3, 1.4, 1.6, 1.8, 2, 2.5], hibrit: [1.2, 1.5, 1.6, 1.8, 2, 2.5],
};
/** Gövdenin alışılmış motoru: listedeki tüketim bu hacme göredir. */
const usualEngine: Partial<Record<CarBody, number>> = { hatchback: 1.3, sedan: 1.5, station: 1.6, suv: 1.5, minivan: 1.5, pikap: 2.3, spor: 2 };
/** Motor hacmi ve vitesin payı: alışılmıştan her 0,1 litre %1,5 (en çok ±%15), otomatik vites %3. Yapay zekâ ve yakıt defteri yokken kullanılan kaba bir tahmin. */
export function engineFactor({ engine, gearbox, fuel, body }: { engine?: number; gearbox?: 'manuel' | 'otomatik'; fuel: FuelKind; body: CarBody }) {
  if (fuel === 'elektrik') return 1;
  const usual = usualEngine[body];
  const size = engine && usual ? Math.max(0.85, Math.min(1.15, 1 + (engine - usual) * 0.15)) : 1;
  return size * (gearbox === 'otomatik' && fuel !== 'hibrit' ? 1.03 : 1);
}

/** Modelin gövdesi (haritadaki ve garajdaki çizim). Burada olmayanlar hatchback'tir; kişi garajda değiştirebilir. */
const bodies: Partial<Record<CarBody, string>> = {
  sedan: 'Egea Linea Albea Symbol Taliant Fluence Logan Passat Jetta Bora Arteon Mondeo Corolla Avensis Camry Accent Elantra Cerato Civic City Accord Insignia Vectra 301 408 508 C4X CElysee C5X Rapid Octavia Superb Toledo T10F Model3 Seal 3Serisi 5Serisi 7Serisi i4 i5 CSerisi ESerisi SSerisi CLA A4 A6 S60 S90 Lancer Şahin Doğan Safrane Latitude Talisman',
  station: 'Kartal Jogger V60 V90 ASWVariant Outback',
  suv: 'Captur Kadjar Koleos Austral Duster Tiguan TRoc TCross Taigo Touareg Puma Kuga EcoSport CHR RAV4 YarisCross CorollaCross Bayon Tucson Kona SantaFe Stonic Sportage Sorento Niro XCeed HRV CRV Mokka Crossland Grandland 2008 3008 5008 C3Aircross C5Aircross Kamiq Karoq Kodiaq Arona Ateca Tarraco Juke Qashqai XTrail T10X ModelY ModelX Atto3 SealU Tang ZS HS EHS Omoda5 Tiggo7 Tiggo8 X1 X2 X3 X5 X6 iX1 iX3 GLA GLB GLC GLE EQA EQB Q2 Q3 Q5 Q7 XC40 XC60 XC90 EX30 CX3 CX30 CX5 Vitara SCross Jimny Renegade Compass Avenger Cherokee Wrangler ASX Outlander Forester XV Crosstrek RangeRoverEvoque RangeRover DiscoverySport Defender Tonale Stelvio Formentor Terramar',
  pikap: 'Hilux Ranger Navara Amarok L200 DMax Fullback Musso',
  minivan: 'Doblo Fiorino Dokker Lodgy Kangoo Express Trafic Caddy Transporter Caravelle Multivan Courier Connect Transit Custom Proace ProaceCity Combo Vivaro Zafira Rifter Partner Expert Traveller Berlingo Nemo Jumpy Vito VKlasse Sprinter Ducato Scudo Ulysse Crafter Master H1 Staria Bipper',
  spor: 'GT86 GR86 Supra BRZ Mustang MX5 Z4 TT R8 911 Cayman Boxster 370Z Corvette Camaro AMGGT',
  motosiklet: 'PCX Forza Activa Dio CBR CB CRF NMAX XMAX MT07 MT09 R25 Tracer Tenere Vespa Ninja Duke',
};
const bodyList = Object.entries(bodies).flatMap(([body, names]) => names.split(' ').map((name) => [plain(name), body as CarBody] as const)).sort((a, b) => b[0].length - a[0].length);
const motorcycles = new Set(['Yamaha', 'Kawasaki', 'KTM', 'Vespa', 'Ducati', 'Harley-Davidson', 'Triumph', 'Bajaj', 'CFMoto', 'Kuba', 'Mondial', 'SYM', 'Piaggio'].map(plain));
export function bodyOf(brand: string | undefined, model: string | undefined): CarBody {
  const wanted = plain(model ?? ''), word = plain((model ?? '').trim().split(/\s+/)[0]);
  // Kısa adlar ("XV", "X1", "CB") kelime olarak ya da sayıyla bitişik yazılınca: "X1" X10'u, "TT" başka bir modeli tutmasın.
  const known = wanted ? bodyList.find(([name]) => wanted.startsWith(name)
    && (name.length > 3 || wanted === name || word === name || /\d$/.test(name) !== /^\d/.test(wanted.slice(name.length))))?.[1] : undefined;
  return known ?? (motorcycles.has(plain(brand ?? '')) ? 'motosiklet' : 'hatchback');
}
