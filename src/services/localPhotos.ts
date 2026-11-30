import { Directory, File, Paths } from 'expo-file-system';

export function storePhoto(uri: string) {
  const folder = new Directory(Paths.document, 'roamly-photos');
  folder.create({ idempotent: true, intermediates: true });
  const source = new File(uri);
  const extension = /\.[a-z0-9]{1,8}$/i.test(source.extension) ? source.extension : '.jpg';
  const destination = new File(folder, Date.now() + '-' + Math.random().toString(36).slice(2, 9) + extension);
  source.copy(destination);
  return destination.uri;
}

/** Uygulamanın kendi klasöründeki fotoğrafı siler. Başka konumdaki dosyalara dokunmaz. */
export function deletePhoto(uri: string) {
  try {
    const folder = new Directory(Paths.document, 'roamly-photos');
    if (!uri.startsWith(folder.uri)) return;
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Dosya zaten yoksa veya silinemezse kayıt yine de kaldırılır.
  }
}
