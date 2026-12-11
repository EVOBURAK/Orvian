/** Mesafe, süre ve saat biçimleri (Türkçe). */

export function formatDistance(meters: number) {
  // Türkçe ondalık virgül: "3,4 km" (yolculuk özetinde "3.4 km" yazıyordu).
  return meters >= 1_000 ? (meters / 1_000).toFixed(meters >= 10_000 ? 0 : 1).replace('.', ',') + ' km' : Math.round(meters / 10) * 10 + ' m';
}

export function formatDuration(seconds: number) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return minutes + ' dk';
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return hours + ' sa' + (remainder ? ' ' + remainder + ' dk' : '');
}

/** Yol tarifi adımı için ikon: talimat metninden (OSRM ve Valhalla Türkçe çıktıları) dönüş yönü çıkarılır. */
export function stepIcon(instruction: string): 'navigate' | 'flag' | 'arrow-back' | 'arrow-forward' | 'arrow-up' | 'return-down-back' | 'sync' | 'git-merge-outline' | 'git-branch-outline' {
  const text = instruction.toLocaleLowerCase('tr-TR');
  if (/varış|ulaştın|hedef/.test(text)) return 'flag';
  if (/yola çık|başlayın|^başla/.test(text)) return 'navigate';
  if (/u dönüşü|geri dön/.test(text)) return 'return-down-back';
  if (/kavşak|döner/.test(text)) return 'sync';
  if (/sola|soldan|sol /.test(text)) return 'arrow-back';
  if (/sağa|sağdan|sağ /.test(text)) return 'arrow-forward';
  if (/katıl/.test(text)) return 'git-merge-outline';
  if (/ayrım|çatal/.test(text)) return 'git-branch-outline';
  return 'arrow-up';
}

/** Şimdi yola çıkılırsa tahmini varış saati. */
export function arrivalTime(seconds: number, from = new Date()) {
  const arrival = new Date(from.getTime() + seconds * 1000);
  const sameDay = arrival.toDateString() === from.toDateString();
  const time = String(arrival.getHours()).padStart(2, '0') + ':' + String(arrival.getMinutes()).padStart(2, '0');
  if (sameDay) return time;
  // Takvim günü farkı (eskiden süre/24 sa yuvarlanıyordu: gece yarısını geçen 8 saatlik yolda "+0 gün" çıkıyordu).
  const days = Math.round((new Date(arrival.getFullYear(), arrival.getMonth(), arrival.getDate()).getTime()
    - new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime()) / 86_400_000);
  return time + (days === 1 ? ' (yarın)' : ' (+' + days + ' gün)');
}

/** Alternatifin önerilene göre farkı: "+6 dk", "−3 dk", "aynı". */
export function durationDelta(seconds: number, baseline: number) {
  // Kartlarda yazan dakikalar üzerinden: 4 dk 20 sn ile 4 dk 45 sn "4 dk" ve "5 dk" görünürken "aynı süre" yazıyordu.
  const displayed = (value: number) => Math.max(1, Math.round(value / 60));
  const minutes = displayed(seconds) - displayed(baseline);
  if (minutes === 0) return 'aynı süre';
  return (minutes > 0 ? '+' : '−') + formatDuration(Math.abs(minutes) * 60);
}

/** "350 m", "1,2 km" — manevra mesafesi için yuvarlanmış gösterim. */
export function maneuverDistance(meters: number) {
  if (meters >= 1000) return (meters / 1000).toFixed(meters >= 10_000 ? 0 : 1).replace('.', ',') + ' km';
  if (meters >= 100) return Math.round(meters / 50) * 50 + ' m';
  return Math.max(0, Math.round(meters / 10) * 10) + ' m';
}
