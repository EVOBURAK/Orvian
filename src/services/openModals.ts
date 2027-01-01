/** Açık pencereler (components/Modal), en üstteki sonda. Her biri kendi kapanma işini verir. */
const open: Array<() => void> = [];

export function trackModal(leave: () => void) {
  open.push(leave);
  return () => { const at = open.lastIndexOf(leave); if (at >= 0) open.splice(at, 1); };
}

/** Ekranda açık bir pencere var mı? Sallama gibi genel hareketler üstüne ikinci pencere açmaz (iOS bunu zaten gösteremez). */
export const hasOpenModal = () => open.length > 0;
/** Üst üste kaç pencere açık. */
export const modalDepth = () => open.length;

/** Bir pencere kapanıp yenisi açılana kadar beklenecek süre: iOS kapanan pencerenin üstüne yenisini açmaz. */
const CLOSING_MS = 450;
/**
 * Uygulamanın dışından gelen istek (widget, bağlantı) açık pencerelerin altında kalmasın: hepsi kapanır, sonra `then` çalışır.
 * İçinde alt sayfası olan pencere (Ayarlar) ilk istekte bir adım geri gider, bu yüzden bir kez daha istenir.
 */
export function closeModalsThen(then: () => void) {
  if (!hasOpenModal()) { then(); return; }
  for (const leave of [...open].reverse()) leave();
  setTimeout(() => {
    if (!hasOpenModal()) { then(); return; }
    for (const leave of [...open].reverse()) leave();
    setTimeout(then, CLOSING_MS);
  }, CLOSING_MS);
}
