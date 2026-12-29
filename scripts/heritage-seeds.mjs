// GeoNames'in Türkiye'deki tarihî yer kayıtları (862) uygulamanın ilk sürümünün başlangıç listesiydi. Gömülü veri seti
// (src/data/turkeyPlaces.json, 16 bin yer) gelince neredeyse hepsi aynı yerin İngilizce, Almanca ya da Rusça adlı ikizi oldu
// ("Archäologisches Museum", "Razvaliny Dirmush"); kalanlar arasında radyo vericisi, baraj ve yeri doğrulanamayan köy
// kalıntıları vardı. Listelerde yalnız veri setinde olmayan ve OpenStreetMap'te yeri doğrulananlar kalır (28 Aralık 2026).
// Ötekiler geonames-retired.json'da durur: eskiden kaydedilmiş bir yerin adı ve konumu kaybolmasın.
const verified = new Map([
  [8281616, ['Justinianus Köprüsü (Beşköprü)', 'Sakarya', 'HSTS', 40.73727, 30.37252]],
  [9889150, ['Kadifekale', 'İzmir', 'CSTL', 38.41368, 27.14605]],
  [311053, ['İvriz Kaya Anıtı', 'Konya', 'HSTS', 37.41029, 34.1729]],
  [8069913, ['Alanya Atatürk Evi Müzesi', 'Antalya', 'MUS', 36.54865, 31.999]],
  [7588761, ['Kaleköy Kalesi', 'Sivas', 'CSTL', 39.27815, 36.68553]],
]);

export function splitHeritage(rows) {
  const kept = rows.flatMap((row) => verified.has(row[0]) ? [[row[0], ...verified.get(row[0])]] : []);
  if (kept.length !== verified.size) throw new Error('Doğrulanmış yerlerden biri kaynakta yok');
  return { kept, retired: rows.filter((row) => !verified.has(row[0])) };
}
