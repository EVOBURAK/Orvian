/*
 * YANIT BİÇİMİ: modelin yazdığı sade Markdown (başlık, madde, numara, kalın, eğik). Bağlantı, tablo ve kod çizilmez, yazısı kalır.
 * Yazılmakta olan metinde de çalışır: kapanmamış "**" işareti ekranda görünmez, sonrası kalın sayılır.
 */
export type Span = { text: string; bold?: boolean; italic?: boolean };
export type Line = { kind: 'heading' | 'text' | 'bullet' | 'number' | 'gap'; mark?: string; spans: Span[] };

export function parseSpans(source: string): Span[] {
  const text = source.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/`+/g, '').replace(/__/g, '**');
  const spans: Span[] = [];
  text.split('**').forEach((part, index, all) => {
    const bold = index % 2 === 1;
    const piece = index === all.length - 1 ? part.replace(/\*$/, '') : part;
    // *eğik*: yıldız sözcüğe bitişikse; "3 * 4" olduğu gibi kalır.
    let from = 0;
    for (const match of piece.matchAll(/\*(\S(?:[^*]*\S)?)\*/g)) {
      if (match.index > from) spans.push({ text: piece.slice(from, match.index), ...(bold && { bold }) });
      spans.push({ text: match[1], ...(bold && { bold }), italic: true });
      from = match.index + match[0].length;
    }
    if (from < piece.length) spans.push({ text: piece.slice(from), ...(bold && { bold }) });
  });
  return spans;
}

export function parseLine(source: string): Line {
  const line = source.trim();
  if (!line || /^(?:[-*_]\s*){3,}$/.test(line)) return { kind: 'gap', spans: [] };
  const heading = /^#{1,6}\s+(.+)$/.exec(line);
  if (heading) return { kind: 'heading', spans: parseSpans(heading[1].replace(/\*\*/g, '').replace(/\s*#+$/, '')) };
  if (/^#{1,6}$/.test(line)) return { kind: 'gap', spans: [] };
  const bullet = /^[-*•–]\s+(.+)$/.exec(line);
  if (bullet) return { kind: 'bullet', spans: parseSpans(bullet[1]) };
  if (/^[-*•–]$/.test(line)) return { kind: 'gap', spans: [] };
  const number = /^(\d{1,2})[.)]\s+(.+)$/.exec(line);
  if (number) return { kind: 'number', mark: number[1] + '.', spans: parseSpans(number[2]) };
  return { kind: 'text', spans: parseSpans(line) };
}

export const richLines = (text: string) => text.replace(/\n{3,}/g, '\n\n').split('\n');

/** Kopyalama, sesli okuma ve bildirim için biçimsiz metin. `spoken`: madde imleri okunmaz, satırlar noktayla ayrılır. */
export function plainAnswer(text: string, spoken = false) {
  return richLines(text).map((source) => {
    const { kind, mark, spans } = parseLine(source);
    const body = spans.map((span) => span.text).join('');
    if (!body) return '';
    if (spoken) return /[.!?…:。！？؟]$/.test(body) ? body : body + '.';
    return (kind === 'bullet' ? '• ' : mark ? mark + ' ' : '') + body;
  }).filter((line, index, all) => line || (!spoken && index > 0 && all[index - 1])).join('\n').trim();
}

/** Yazılma hareketinde bir sonraki durak: sözcüğün ortasında durmaz. Çince ve Japoncada sözcük arası boşluk yoktur, harf harf ilerler. */
export function nextStop(text: string, from: number, step: number) {
  let at = Math.min(text.length, from + Math.max(1, step));
  const limit = Math.min(text.length, at + 14);
  while (at < limit && /[^\s\u3000-\u9fff\uac00-\ud7af]/.test(text[at])) at += 1;
  return at;
}
