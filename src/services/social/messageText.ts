/*
 * Mesaj metninin görünüşü (28 Aralık 2026): dokunulabilir linkler, tek başına emoji, paylaşılan yer, rota, gönderi ve profil
 * kartı, aramada bulunan kelimenin işaretlenmesi.
 * Saf işlevler; denemesi scripts/test-message-text.mjs.
 */
const urls = /https?:\/\/[^\s<>"]+/g;

/** Metni düz yazı ve link parçalarına böler. Cümlenin noktası linke girmez. */
export function splitLinks(text: string): { text: string; url?: string }[] {
  const parts: { text: string; url?: string }[] = [];
  let end = 0;
  for (const match of text.matchAll(urls)) {
    const url = match[0].replace(/[.,;:!?…'’”)\]}]+$/, '');
    if (match.index > end) parts.push({ text: text.slice(end, match.index) });
    parts.push({ text: url, url });
    end = match.index + url.length;
  }
  if (end < text.length) parts.push({ text: text.slice(end) });
  return parts;
}

/** Yalnız 1–3 emojiden oluşan mesaj: baloncuksuz ve büyük çizilir. (Hermes'te \p{Emoji} güvenilir değil, kod aralığıyla.) */
export function emojiOnly(text: string) {
  const clean = text.replace(/\s/g, '');
  if (!clean || clean.length > 40) return false;
  let count = 0;
  let joined = false;
  let flag = false;
  for (const letter of clean) {
    const code = letter.codePointAt(0) ?? 0;
    if (code === 0x200d) { joined = true; continue; }
    if (code === 0xfe0f || (code >= 0x1f3fb && code <= 0x1f3ff) || (code >= 0xe0020 && code <= 0xe007f)) continue;
    if (code >= 0x1f1e6 && code <= 0x1f1ff) { flag = !flag; if (flag) count += 1; continue; }
    if (!((code >= 0x1f000 && code <= 0x1faff) || (code >= 0x2600 && code <= 0x27bf) || (code >= 0x2b00 && code <= 0x2bff) || (code >= 0x2300 && code <= 0x23ff))) return false;
    if (!joined) count += 1;
    joined = false;
  }
  return count > 0 && count <= 3;
}

type Point = { latitude: number; longitude: number };
export type SharedSpot = { kind: 'place' | 'route'; url: string; name?: string; detail?: string; image?: string; point: Point; note: string };
type Parse = (url: string) => { path: string; params: Map<string, string> } | null;

const oneLine = (text: string | undefined, max: number) => text?.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) || undefined;
/** Görseli yalnız Wikimedia'dan yükle: başka bir adres, mesajı açanın internet adresini gönderene sızdırabilir. */
const safeImage = (image: string | undefined) => image && /^https:\/\/(upload|commons)\.wikimedia\.org\//.test(image)
  ? image.includes('Special:FilePath') && !/[?&]width=/.test(image) ? image + (image.includes('?') ? '&' : '?') + 'width=640' : image : undefined;

/** Mesajdaki Orvian yer ya da rota linki (services/shareLinks.ts). `note`: linkin yanındaki yazı; kartın adını tekrar ediyorsa boş. */
export function sharedSpot(text: string, parse: Parse): SharedSpot | undefined {
  const parts = splitLinks(text);
  for (const { url } of parts) {
    const link = url ? parse(url) : null;
    if (!url || !link || (link.path !== '/p' && link.path !== '/r')) continue;
    const [latitude, longitude] = (link.params.get(link.path === '/p' ? 'll' : 'to') ?? '').split(',').map(Number);
    if (!(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180)) continue;
    const name = oneLine(link.params.get('n'), 120);
    const note = parts.filter((part) => part.url !== url).map((part) => part.text).join('').trim();
    return { kind: link.path === '/p' ? 'place' : 'route', url, name, detail: oneLine(link.params.get('s'), 200), image: safeImage(link.params.get('i')),
      point: { latitude, longitude }, note: note.replace(/^📍\s*/u, '') === name ? '' : note };
  }
  return undefined;
}

export type SharedPage = { kind: 'post'; url: string; id: string; note: string } | { kind: 'profile'; url: string; handle: string; note: string };
/** Mesajdaki gönderi (/s/<id>) ya da profil (/u/<ad>) linki; kartın içeriği sunucudan okunur. */
export function sharedPage(text: string, parse: Parse): SharedPage | undefined {
  const parts = splitLinks(text);
  for (const { url } of parts) {
    const path = url ? parse(url)?.path : undefined;
    if (!url || !path) continue;
    const note = parts.filter((part) => part.url !== url).map((part) => part.text).join('').trim();
    const id = /^\/s\/([\w-]{4,64})$/.exec(path)?.[1];
    if (id) return { kind: 'post', url, id, note };
    const handle = /^\/u\/@?([\w.]{1,40})$/.exec(path)?.[1];
    if (handle) return { kind: 'profile', url, handle, note };
  }
  return undefined;
}

const plain: Record<string, string> = { ı: 'i', ğ: 'g', ü: 'u', ş: 's', ö: 'o', ç: 'c', â: 'a', î: 'i', û: 'u' };
const foldLetter = (letter: string) => { const small = letter === 'İ' || letter === 'I' ? 'i' : letter.toLowerCase(); return plain[small] ?? small; };
/** Sunucudaki arama gibi: büyük küçük ve Türkçe harf ayrımı yok. */
export const foldText = (text: string) => Array.from(text, foldLetter).join('');

/** Metni, aranan kelimenin geçtiği yerler ayrı parça olacak biçimde böler. */
export function highlightParts(text: string, query: string): { text: string; hit: boolean }[] {
  const letters = Array.from(text);
  // Bir harf birden çok harfe açılırsa (ß gibi) yerler kaymasın diye her harfin karşılığı ayrı tutulur.
  const folded = letters.map(foldLetter);
  const wanted = foldText(query.trim());
  if (!wanted) return [{ text, hit: false }];
  const starts: number[] = [];
  let joined = '';
  folded.forEach((letter, index) => { for (let i = 0; i < letter.length; i += 1) starts.push(index); joined += letter; });
  const parts: { text: string; hit: boolean }[] = [];
  let shown = 0;
  for (let at = joined.indexOf(wanted); at >= 0; at = joined.indexOf(wanted, at + wanted.length)) {
    const from = starts[at], to = starts[at + wanted.length - 1] + 1;
    if (from < shown) continue;
    if (from > shown) parts.push({ text: letters.slice(shown, from).join(''), hit: false });
    parts.push({ text: letters.slice(from, to).join(''), hit: true });
    shown = to;
  }
  if (shown < letters.length || !parts.length) parts.push({ text: letters.slice(shown).join(''), hit: false });
  return parts;
}

/** Arama sonucunda gösterilecek kısa parça: aranan kelimenin biraz öncesinden başlar. */
export function snippet(text: string, query: string, before = 24) {
  const line = text.replace(/\s+/g, ' ').trim();
  const at = foldText(line).indexOf(foldText(query.trim()));
  if (at <= before) return line;
  const start = line.lastIndexOf(' ', at - Math.round(before / 2));
  return '…' + line.slice(start > 0 ? start + 1 : at);
}
