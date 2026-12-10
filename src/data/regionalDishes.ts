/*
 * YÖRESEL LEZZETLER (10 Aralık 2026): il plakasına göre o ilin bilinen yemekleri. "Tarihî ve yöresel lezzetler"
 * (services/historicFood.ts) restoran adında ya da OSM `cuisine` etiketinde bu yemekleri arar.
 *
 * `stems`: Türkçe harfleri katlanmış (ç→c, ğ→g, ı/İ→i, ö→o, ş→s, ü→u), küçük harfli arama kökleri. Adın içinde geçmesi
 * yeter, sözcük başından ("iskender" → "Kebapçı İskender", "Uludağ İskender"). Kısa ve genel kökler (yalnız "kebap", "pide") yazılmaz:
 * her şehirde var, yöreye özel değil.
 */
export type RegionalDish = { name: string; stems: string[] };

const d = (name: string, ...stems: string[]): RegionalDish => ({ name, stems });

export const regionalDishes: Record<number, RegionalDish[]> = {
  1: [d('Adana kebap', 'adana kebap', 'adana kebab', 'ocakbasi'), d('Şalgam', 'salgam'), d('Bici bici', 'bici bici'), d('Ciğer', 'cigerci')],
  2: [d('Çiğ köfte', 'cig kofte', 'cigkofte'), d('Adıyaman tava', 'adiyaman tava')],
  3: [d('Afyon sucuğu', 'sucuk', 'sucukcu'), d('Kaymak', 'kaymak'), d('Ekmek kadayıfı', 'ekmek kadayif')],
  5: [d('Keşkek', 'keskek'), d('Çatal çöreği', 'catal corek')],
  6: [d('Ankara tava', 'ankara tava'), d('Beypazarı kurusu', 'beypazari')],
  7: [d('Piyaz', 'piyaz'), d('Şiş köfte', 'sis kofte'), d('Tandır', 'tandir'), d('Hibeş', 'hibes')],
  9: [d('Çöp şiş', 'cop sis'), d('Keşkek', 'keskek'), d('Pide', 'aydin pide')],
  10: [d('Höşmerim', 'hosmerim'), d('Balıkesir kuzu', 'kuzu tandir'), d('Susurluk ayranı', 'susurluk', 'ayran')],
  11: [d('Bilecik büryanı', 'buryan')],
  13: [d('Büryan', 'buryan')],
  14: [d('Mengen mutfağı', 'mengen'), d('Bolu keşkeği', 'keskek'), d('Abant kebabı', 'abant kebab')],
  16: [d('İskender', 'iskender', 'kebapci iskender'), d('Pideli köfte', 'pideli kofte'), d('İnegöl köfte', 'inegol'), d('Kestane şekeri', 'kestane sekeri'), d('Cantık', 'cantik')],
  17: [d('Peynir helvası', 'peynir helva'), d('Bayramiç', 'bayramic'), d('Ezine peyniri', 'ezine')],
  19: [d('Leblebi', 'leblebi'), d('Çorum mantısı', 'manti')],
  20: [d('Denizli kebabı', 'denizli kebab', 'tandir kebab', 'firin kebab'), d('Yaprak sarma', 'sarma')],
  21: [d('Ciğer kebabı', 'ciger', 'cigerci'), d('Kaburga dolması', 'kaburga dolma'), d('Meftune', 'meftune'), d('Diyarbakır kahvaltısı', 'diyarbakir kahvalti')],
  22: [d('Tava ciğer', 'tava ciger', 'ciger', 'cigerci'), d('Badem ezmesi', 'badem ezme')],
  23: [d('Harput köftesi', 'harput kofte', 'harput'), d('Orcik', 'orcik')],
  24: [d('Tulum peyniri', 'tulum'), d('Kadayıf dolması', 'kadayif dolma')],
  25: [d('Cağ kebabı', 'cag kebab', 'cag kebap'), d('Kadayıf dolması', 'kadayif dolma'), d('Su böreği', 'su boregi')],
  26: [d('Çibörek', 'ciborek', 'cig borek'), d('Met helvası', 'met helva'), d('Balaban', 'balaban')],
  27: [d('Baklava', 'baklava'), d('Beyran', 'beyran'), d('Katmer', 'katmer'), d('Yuvalama', 'yuvalama'), d('Antep sofrası', 'antep sofra')],
  28: [d('Fındık', 'findik'), d('Giresun pidesi', 'giresun pide')],
  29: [d('Gümüşhane pestili', 'pestil'), d('Kuşburnu', 'kusburnu')],
  31: [d('Künefe', 'kunefe'), d('Tepsi kebabı', 'tepsi kebab'), d('Oruk', 'oruk'), d('Hatay sofrası', 'hatay sofra', 'antakya sofra')],
  32: [d('Isparta kebabı', 'isparta kebab', 'firin kebab'), d('Gül lokumu', 'gul lokum')],
  33: [d('Tantuni', 'tantuni'), d('Cezerye', 'cezerye'), d('Kerebiç', 'kerebic')],
  34: [d('Balık ekmek', 'balik ekmek'), d('Kokoreç', 'kokorec'), d('İşkembe', 'iskembe'), d('Sultanahmet köftesi', 'sultanahmet kofte'), d('Muhallebi', 'muhallebi'), d('Lokanta', 'esnaf lokanta')],
  35: [d('Boyoz', 'boyoz'), d('Kumru', 'kumru'), d('Söğüş', 'sogus'), d('Lokma', 'lokma'), d('İzmir köfte', 'izmir kofte'), d('Gevrek', 'gevrek')],
  36: [d('Kaz eti', 'kaz eti', 'kaz'), d('Kars gravyeri', 'gravyer'), d('Kars kaşarı', 'kasar')],
  37: [d('Etli ekmek', 'etli ekmek'), d('Banduma', 'banduma'), d('Tirit', 'tirit')],
  38: [d('Mantı', 'manti'), d('Pastırma', 'pastirma'), d('Yağlama', 'yaglama'), d('Kayseri sucuğu', 'sucuk')],
  42: [d('Etli ekmek', 'etli ekmek'), d('Fırın kebabı', 'firin kebab'), d('Bamya çorbası', 'bamya'), d('Mevlana sofrası', 'mevlana')],
  43: [d('Cimcik', 'cimcik'), d('Tarhana', 'tarhana')],
  44: [d('Kayısı', 'kayisi'), d('Malatya köftesi', 'malatya kofte'), d('Kağıt kebabı', 'kagit kebab')],
  45: [d('Manisa kebabı', 'manisa kebab', 'manisa kebap'), d('Mesir macunu', 'mesir'), d('Tarhana', 'tarhana')],
  46: [d('Maraş dondurması', 'dondurma', 'mado'), d('Tarhana', 'tarhana'), d('Eli böğründe', 'eli bogrunde')],
  47: [d('Kaburga dolması', 'kaburga dolma'), d('İkbebet', 'ikbebet'), d('Sembusek', 'sembusek'), d('Mardin sofrası', 'mardin sofra')],
  48: [d('Çökertme kebabı', 'cokertme'), d('Milas', 'milas')],
  50: [d('Testi kebabı', 'testi kebab'), d('Nevşehir tavası', 'nevsehir tava')],
  52: [d('Pancar çorbası', 'pancar'), d('Fındık', 'findik')],
  53: [d('Muhlama', 'muhlama', 'mihlama'), d('Hamsi', 'hamsi'), d('Laz böreği', 'laz boreg')],
  55: [d('Bafra pidesi', 'bafra pide', 'bafra'), d('Samsun kaz tiridi', 'kaz tirit')],
  56: [d('Büryan', 'buryan'), d('Perde pilavı', 'perde pilav')],
  58: [d('Sivas köftesi', 'sivas kofte'), d('Madımak', 'madimak')],
  59: [d('Tekirdağ köftesi', 'tekirdag kofte'), d('Peynir helvası', 'peynir helva')],
  60: [d('Tokat kebabı', 'tokat kebab', 'tokat kebap'), d('Bat', 'bat yemegi')],
  61: [d('Akçaabat köftesi', 'akcaabat kofte', 'akcaabat'), d('Kuymak', 'kuymak'), d('Hamsi', 'hamsi'), d('Laz böreği', 'laz boreg'), d('Vakfıkebir ekmeği', 'vakfikebir')],
  63: [d('Çiğ köfte', 'cig kofte', 'cigkofte'), d('Urfa kebabı', 'urfa kebab', 'urfa kebap'), d('Ciğer', 'ciger', 'cigerci'), d('Şıllık', 'sillik'), d('İsot', 'isot')],
  64: [d('Tarhana', 'tarhana')],
  65: [d('Van kahvaltısı', 'van kahvalti', 'kahvalti salonu'), d('Otlu peynir', 'otlu peynir'), d('Murtuğa', 'murtuga')],
  78: [d('Safranbolu lokumu', 'lokum', 'safranbolu')],
};

/** Bütün illerde ortak, yöreye özel olmayan ama "tarihî esnaf" işareti sayılan sözcükler. */
export const historicWords = ['tarihi', 'asirlik', 'meshur', 'nostalji', 'osmanli'];
/** Adında (tam sözcük) geçerse tarihî bir yapının içinde olduğu düşünülür. */
export const historicBuildings = ['konagi', 'konak', 'kosku', 'kasri', 'kervansaray', 'kervansarayi', 'hani', 'hamami', 'medresesi', 'kalesi', 'kulesi', 'arastasi', 'bedesten', 'bedesteni'];
