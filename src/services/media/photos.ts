import { File } from 'expo-file-system';
import { runLab } from './lab';

/*
 * Sunucuya giden fotoğrafların ölçüsü. Telefon kamerasının 3–5 MB'lık fotoğrafı ekranda görünenden çok daha büyük;
 * gönderilmeden önce burada küçültülür. Küçültme sırasında konum gibi gizli bilgiler (EXIF) de dosyadan düşer.
 * `skip`: bu kadar küçük JPEG'e dokunulmaz.
 */
const sizes = {
  /** Akış ve yer fotoğrafları: tam ekranda net. */
  post: { side: 1600, quality: 0.8, bytes: 520_000, skip: 420_000 },
  /** Hikâye 1080×1920 hazırlanır, tam ekran görünür. */
  story: { side: 1920, quality: 0.84, bytes: 640_000, skip: 600_000 },
  avatar: { side: 512, quality: 0.82, bytes: 90_000, skip: 80_000 },
  chat: { side: 1280, quality: 0.74, bytes: 320_000, skip: 0 },
  /** Bulut yedeği: başka telefona geri yüklenecek, biraz daha büyük kalır. */
  backup: { side: 2048, quality: 0.82, bytes: 900_000, skip: 700_000 },
};
export type PhotoUse = keyof typeof sizes;
export type ShrunkPhoto = { uri: string; width?: number; height?: number };

/** Fotoğrafın gönderilecek kopyası. Küçültülemezse (çok eski sistem) özgün dosya döner. */
export async function shrinkPhoto(uri: string, use: PhotoUse, signal?: AbortSignal): Promise<ShrunkPhoto> {
  const { skip, ...limits } = sizes[use];
  try {
    if (/\.jpe?g$/i.test(uri) && new File(uri).size <= skip) return { uri };
    const made = await runLab({ uri, ...limits }, { signal });
    return made.uri ? { uri: made.uri, width: made.width, height: made.height } : { uri };
  } catch {
    return { uri };
  }
}
