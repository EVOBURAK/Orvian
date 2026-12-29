/*
 * SAKİN AN (25 Aralık 2026). Haritanın web motoru, ekran modülleri ve video oynatıcısı arka planda önceden hazırlanır.
 * Web motoru ilk kez başlarken Android'in arayüz iş parçacığı 360 ms durur (emülatör izi; telefonda daha uzun): o sırada
 * liste kaydıran kullanıcı takılma görür. Bu işler yalnız ekran rahatken yapılır; parmak ekrandayken, liste kayarken ve
 * sekme yeni açılmışken beklenir. Kullanıcı o ekrana kendisi giderse beklenmez, ekran hemen kurulur.
 */
let quietAfter = 0;

/** Ağır işleri en az bu kadar ertele. */
export function holdWork(ms: number) {
  quietAfter = Math.max(quietAfter, performance.now() + ms);
}

/** Uygulamanın kök görünümüne verilir; dokunuşu engellemez, yalnız haber alır. */
export const touchWatch = {
  onTouchStart: () => holdWork(4_000),
  // Parmak kalkınca liste biraz daha kayar.
  onTouchEnd: () => { quietAfter = performance.now() + 1_300; },
  onTouchCancel: () => holdWork(1_300),
};

/** `run`'ı `delay` sonra, ilk sakin anda bir kez çalıştırır. Dönen işlev bekleyen işi iptal eder. */
export function whenQuiet(delay: number, run: () => void) {
  let timer: ReturnType<typeof setTimeout>;
  let idle: number | undefined;
  let retries = 0;
  function check() {
    const remaining = quietAfter - performance.now();
    if (remaining > 0) { schedule(Math.ceil(remaining)); return; }
    run();
    holdWork(320);
  }
  function schedule(ms: number) {
    timer = setTimeout(() => {
      if (typeof requestIdleCallback !== 'function') { check(); return; }
      idle = requestIdleCallback((deadline) => {
        idle = undefined;
        if (!deadline.didTimeout && deadline.timeRemaining() < 6 && retries++ < 3) schedule(240);
        else check();
      }, { timeout: 1_000 });
    }, ms);
  }
  schedule(delay);
  return () => {
    clearTimeout(timer);
    if (idle !== undefined) cancelIdleCallback(idle);
  };
}
