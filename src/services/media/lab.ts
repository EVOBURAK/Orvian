import { Directory, File, Paths } from 'expo-file-system';

/*
 * MEDYA ATÖLYESİ kuyruğu: fotoğrafı sunucuya gitmeden önce telefonda küçültür (labPage.ts). İşi gizli bir
 * WebView yapar (components/MediaLab.tsx; yalnız iş varken açık). İşler sırayla yürür.
 */
/** Uzun kenarı `side`, dosyası `bytes` ile sınırlı JPEG. */
export type LabJob = { uri: string; side: number; quality: number; bytes: number };
export type LabResult = {
  /** Çıkan dosya. */
  uri?: string;
  size?: number; width?: number; height?: number;
  /** Özgün dosyanın baytı. */
  before?: number;
};
export type LabTask = { id: number; job: LabJob; signal?: AbortSignal; done: (result: LabResult) => void; fail: (reason: Error) => void };

const waiting: LabTask[] = [];
let wake: (() => void) | undefined;
let sequence = 0;

/** Atölye bağlı değilse ya da iş yapılamazsa reddedilir; çağıran özgün dosyayla sürer. */
export function runLab(job: LabJob, options: { signal?: AbortSignal } = {}): Promise<LabResult> {
  return new Promise((resolve, reject) => {
    if (!wake) { reject(new Error('atölye yok')); return; }
    if (options.signal?.aborted) { reject(new Error('İptal edildi')); return; }
    sequence += 1;
    const task: LabTask = { id: sequence, job, ...options, done: resolve, fail: reject };
    // Sırası gelmeden vazgeçilen iş hiç başlamaz.
    options.signal?.addEventListener('abort', () => {
      const at = waiting.indexOf(task);
      if (at < 0) return;
      waiting.splice(at, 1);
      reject(new Error('İptal edildi'));
    });
    waiting.push(task);
    wake();
  });
}

export function bindLab(listener: () => void) {
  wake = listener;
  return () => {
    if (wake !== listener) return;
    wake = undefined;
    waiting.splice(0).forEach((task) => task.fail(new Error('atölye kapandı')));
  };
}
export const nextTask = () => waiting.shift();

let cleaned = false;
/** Atölyenin önbellek klasörü. Önceki açılışlardan kalan dosyalar ilk kullanımda silinir. */
export function labFolder() {
  const folder = new Directory(Paths.cache, 'orvian-lab');
  folder.create({ idempotent: true, intermediates: true });
  if (!cleaned) {
    cleaned = true;
    for (const item of folder.list()) { try { item.delete(); } catch { /* sistem de temizler */ } }
  }
  return folder;
}
export const labFile = () => new File(labFolder(), Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.jpg');

/** Yalnız atölyenin ürettiği geçici dosyayı siler; kullanıcının dosyasına dokunmaz. */
export function discardLabFile(uri: string | undefined) {
  if (!uri?.includes('/orvian-lab/')) return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch { /* önbellek klasörü */ }
}
