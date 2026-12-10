const WRITE_DELAY_MS = 180;

/** Son kullanıcı değişikliğini tek yazımda sakla, devam eden yazımın üstüne başka yazım başlatma. */
export function createDiscoveryWriter<T extends object>(write: (snapshot: T) => Promise<unknown>) {
  let pending: T | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let writing = false;
  let urgent = false;

  function schedule() {
    if (!writing && timer === undefined) timer = setTimeout(flush, WRITE_DELAY_MS);
  }

  function flush() {
    clearTimeout(timer);
    timer = undefined;
    if (!pending) return;
    if (writing) { urgent = true; return; }

    const snapshot = pending;
    pending = undefined;
    writing = true;
    urgent = false;
    void Promise.resolve().then(() => write(snapshot)).catch(() => {
      // Bir sonraki değişiklikte veya uygulama arka plana geçtiğinde tekrar dene.
      pending ??= snapshot;
    }).finally(() => {
      writing = false;
      if (pending === undefined || pending === snapshot) return;
      if (urgent) flush();
      else schedule();
    });
  }

  return {
    enqueue(snapshot: T, immediate = false) {
      pending = snapshot;
      if (immediate) flush();
      else schedule();
    },
    flush,
  };
}
