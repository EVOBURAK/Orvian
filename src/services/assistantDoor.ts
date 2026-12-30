/** "Orvian'a sor"u ekran dışından açar (ana ekran widget'ı). Uygulama yeni açılıyorsa istek, ekran hazır olana kadar bekler. */
let waiting = false;
let opener: (() => void) | undefined;

export function openAssistant() {
  if (opener) opener();
  else waiting = true;
}

export function onOpenAssistant(open: () => void) {
  opener = open;
  if (waiting) { waiting = false; open(); }
  return () => { if (opener === open) opener = undefined; };
}
