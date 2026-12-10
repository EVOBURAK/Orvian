// Navigasyon sesini ElevenLabs ile üretir (1 Aralık 2026).
//
// Kullanım (PowerShell; API anahtarı yalnız bu terminalde kalır, dosyaya yazılmaz):
//   $env:ELEVENLABS_API_KEY = '...'
//   node scripts/generate-voice.mjs --voice <ses-kimliği> --name <klasör-adı> [--model eleven_multilingual_v2] [--force] [--only left,right]
//
// Çıktı: assets/navigation/<klasör-adı>/<klip>.mp3 — mevcut "Esin" klasörüyle aynı dosya adları (src/data/navigationAudio.ts),
// ayrıca yeni uyarılar (radar, hız, trafik ışığı). Var olan dosyalar atlanır (--force ile yeniden üretilir).
// Ses kimliği: ElevenLabs → Voices → sesin "ID" düğmesi. Ücretsiz plan ticari kullanıma izin vermez (kaynak gösterme
// ister); uygulama yayımlanacaksa ücretli plan gerekir.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const arg = (name, fallback) => { const index = args.indexOf('--' + name); return index >= 0 ? args[index + 1] : fallback; };
const voice = arg('voice');
const name = arg('name');
const model = arg('model', 'eleven_multilingual_v2');
const force = args.includes('--force');
const only = arg('only')?.split(',');
const key = process.env.ELEVENLABS_API_KEY;
if (!voice || !name || !key) {
  console.error('Eksik: --voice <kimlik> --name <klasör> ve ELEVENLABS_API_KEY ortam değişkeni gerekli.');
  process.exit(1);
}
if (!/^[a-z0-9-]+$/.test(name)) { console.error('Klasör adı yalnız küçük harf, rakam ve tire olabilir.'); process.exit(1); }

/** Klipler: kimlik → söylenecek metin. Kısa, net, navigasyon tonunda (sayılar yazıyla: telaffuz doğru çıksın). */
const clips = {
  'start': 'Rota başladı. İyi yolculuklar.',
  'continue': 'Yolu takip edin.',
  'left': 'Sola dönün.',
  'right': 'Sağa dönün.',
  'slight-left': 'Hafif sola dönün.',
  'slight-right': 'Hafif sağa dönün.',
  'sharp-left': 'Keskin sola dönün.',
  'sharp-right': 'Keskin sağa dönün.',
  'keep-left': 'Soldan devam edin.',
  'keep-right': 'Sağdan devam edin.',
  'u-turn': 'Uygun yerde geri dönün.',
  'merge': 'Yola katılın.',
  'merge-left': 'Soldan yola katılın.',
  'merge-right': 'Sağdan yola katılın.',
  'exit': 'Çıkışa girin.',
  'exit-left': 'Soldaki çıkışa girin.',
  'exit-right': 'Sağdaki çıkışa girin.',
  'fork-left': 'Yol ayrımında soldan devam edin.',
  'fork-right': 'Yol ayrımında sağdan devam edin.',
  'ramp': 'Bağlantı yoluna girin.',
  'ramp-left': 'Soldaki bağlantı yoluna girin.',
  'ramp-right': 'Sağdaki bağlantı yoluna girin.',
  'end-left': 'Yolun sonunda sola dönün.',
  'end-right': 'Yolun sonunda sağa dönün.',
  'roundabout': 'Dönel kavşağa girin.',
  'roundabout-1': 'Dönel kavşaktan birinci çıkışı kullanın.',
  'roundabout-2': 'Dönel kavşaktan ikinci çıkışı kullanın.',
  'roundabout-3': 'Dönel kavşaktan üçüncü çıkışı kullanın.',
  'roundabout-4': 'Dönel kavşaktan dördüncü çıkışı kullanın.',
  'roundabout-5': 'Dönel kavşaktan beşinci çıkışı kullanın.',
  'roundabout-6': 'Dönel kavşaktan altıncı çıkışı kullanın.',
  'ferry': 'Feribota binin.',
  'ferry-exit': 'Feribottan inin ve yola devam edin.',
  'reroute': 'Rotadan çıktınız. Yeni rota hesaplanıyor.',
  'updated': 'Rota güncellendi.',
  'approach-arrival': 'Hedefinize yaklaşıyorsunuz.',
  'arrival': 'Hedefinize ulaştınız.',
  'arrival-left': 'Hedefiniz solda.',
  'arrival-right': 'Hedefiniz sağda.',
  'waypoint': 'Ara durağa ulaştınız.',
  'nearby': 'Yakınınızda görülmeye değer bir yer var.',
  'voice-on': 'Sesli yönlendirme açık.',
  'gps-lost': 'GPS sinyali zayıfladı.',
  'gps-back': 'GPS sinyali geri geldi.',
  'service-fuel': 'Yakında akaryakıt istasyonu var.',
  'service-ev': 'Yakında şarj istasyonu var.',
  'service-rest': 'Yakında mola yeri var.',
  'break-1': 'İki saattir yoldasınız. Kısa bir mola iyi gelir.',
  'break-2': 'Uzun süredir sürüyorsunuz. Bir sonraki mola yerinde durmayı düşünün.',
  'break-3': 'Dinlenme zamanı. Lütfen mola verin.',
  'break-later': 'Uygun bir yerde mola vermeyi unutmayın.',
  'night': 'Gece sürüşü. Hızınıza ve görüşünüze dikkat edin.',
  'distance-50': 'Elli metre sonra',
  'distance-100': 'Yüz metre sonra',
  'distance-200': 'İki yüz metre sonra',
  'distance-500': 'Beş yüz metre sonra',
  'continue-5km': 'Beş kilometre boyunca düz devam edin.',
  'continue-20km': 'Yirmi kilometre boyunca düz devam edin.',
  // Yeni uyarılar (sürüş göstergesiyle birlikte)
  'camera': 'İleride radar var.',
  'speeding': 'Hızınızı düşürün.',
  'signal': 'İleride trafik ışığı var.',
  'signals': 'İleride birkaç trafik ışığı var.',
  'faster-route': 'Daha hızlı bir yol bulundu.',
  'walk-start': 'Yürüyüş başladı. Keyifli yürüyüşler.',
  'bike-start': 'Bisiklet rotası başladı. İyi sürüşler.',
  'cross': 'Karşıya geçin.',
  'stairs': 'Merdivenlerden devam edin.',
  // 8 Aralık 2026: ön uyarı mesafeleri (eskiden eşleşmeyen mesafede yanlışlıkla "yakında görülmeye değer yer" okunuyordu)
  'distance-150': 'Yüz elli metre sonra',
  'distance-250': 'İki yüz elli metre sonra',
  'distance-300': 'Üç yüz metre sonra',
  'distance-400': 'Dört yüz metre sonra',
  'distance-600': 'Altı yüz metre sonra',
  'distance-700': 'Yedi yüz metre sonra',
  'distance-800': 'Sekiz yüz metre sonra',
  'distance-1000': 'Bir kilometre sonra',
  'soon': 'Birazdan',
  // Radar hız sınırı ("İleride radar var." ardından)
  'limit-20': 'Hız sınırı yirmi.',
  'limit-30': 'Hız sınırı otuz.',
  'limit-40': 'Hız sınırı kırk.',
  'limit-50': 'Hız sınırı elli.',
  'limit-60': 'Hız sınırı altmış.',
  'limit-70': 'Hız sınırı yetmiş.',
  'limit-80': 'Hız sınırı seksen.',
  'limit-82': 'Hız sınırı seksen iki.',
  'limit-90': 'Hız sınırı doksan.',
  'limit-100': 'Hız sınırı yüz.',
  'limit-110': 'Hız sınırı yüz on.',
  'limit-120': 'Hız sınırı yüz yirmi.',
  'limit-130': 'Hız sınırı yüz otuz.',
  'limit-140': 'Hız sınırı yüz kırk.',
  // Sürücü bildirimleri (services/roadReports.ts speech metinleri)
  'report-accident': 'İleride kaza bildirildi. Dikkatli olun.',
  'report-police': 'İleride polis çevirmesi bildirildi.',
  'report-jam': 'İleride yoğun trafik bildirildi.',
  'report-roadwork': 'İleride yol çalışması var. Şerit daralabilir.',
  'report-damaged': 'İleride bozuk yol bildirildi. Yavaşlayın.',
  'report-hazard': 'İleride yolda cisim bildirildi. Dikkatli olun.',
  'report-stopped': 'İleride yolda duran araç var.',
  'report-ice': 'İleride buzlanma ve don bildirildi. Yavaşlayın.',
  'report-snow': 'İleride kar yağışı bildirildi.',
  'report-fog': 'İleride yoğun sis bildirildi. Görüş azalabilir.',
  'report-flood': 'İleride su birikintisi bildirildi.',
  'report-animal': 'İleride yolda hayvan bildirildi.',
  // Varış otoparka çekildiyse (routing/arrival.ts)
  'arrival-walk': 'Park alanına ulaştınız. Hedefinize yürüyerek devam edin.',
};

const out = join(process.cwd(), 'assets', 'navigation', name);
mkdirSync(out, { recursive: true });
const ids = Object.keys(clips).filter((id) => !only || only.includes(id));
let made = 0;
for (const id of ids) {
  const file = join(out, id + '.mp3');
  if (existsSync(file) && !force) { console.log('atlandı', id); continue; }
  const body = {
    text: clips[id],
    model_id: model,
    // Dil zorlaması yalnız v2.5 modellerinde destekleniyor.
    ...(/v2_5/.test(model) ? { language_code: 'tr' } : {}),
    voice_settings: { stability: 0.55, similarity_boost: 0.8, style: 0.15, use_speaker_boost: true, speed: 0.95 },
  };
  const response = await fetch('https://api.elevenlabs.io/v1/text-to-speech/' + encodeURIComponent(voice) + '?output_format=mp3_44100_128', {
    method: 'POST', headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' }, body: JSON.stringify(body),
  });
  if (!response.ok) {
    console.error('HATA', id, response.status, (await response.text()).slice(0, 300));
    if (response.status === 401 || response.status === 402 || response.status === 429) process.exit(1);
    continue;
  }
  writeFileSync(file, Buffer.from(await response.arrayBuffer()));
  made += 1;
  console.log('yazıldı', id);
  await new Promise((resolve) => setTimeout(resolve, 350));
}
console.log(made + ' klip üretildi → assets/navigation/' + name + ' (toplam ' + ids.length + ' metin, ~' + ids.reduce((sum, id) => sum + clips[id].length, 0) + ' karakter)');
