import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import type { AudioPlayer } from 'expo-audio';
import * as Speech from 'expo-speech';
import { useCallback, useEffect, useRef } from 'react';
import { navigationClips, navigationDetailsClips, navigationEffects } from '../data/navigationAudio';
import type { NavigationVoiceSpeed } from '../data/navigationAudio';

/*
 * Navigasyon sesleri (Esin kayıtları + efektler).
 * Eskiden her kayıt çalınacağı an sıfırdan yükleniyor, efekt 0,9 sn / konuşma 3,5 sn içinde yüklenemezse
 * ATLANIYORDU. Geliştirme modunda (Expo Go) ses dosyaları Wi-Fi üzerinden bilgisayardan indiği için bu süre
 * çoğu zaman aşılıyor ve sesler hiç çıkmıyordu.
 * Şimdi: her kayıt için tek oynatıcı oluşturulup açık tutulur (tekrar çalarken başa sarılır), navigasyon
 * başlarken sık kullanılanlar önceden yüklenir, yüklenmemiş kayıt 6 sn'ye kadar beklenir.
 */
let audioSession: Promise<void> | undefined;
const pool = new Map<number, AudioPlayer>();
let users = 0;

const bundledVoiceSpeed = 0.78;
const effectAssets = new Set<number>(Object.values(navigationEffects));
const LOAD_TIMEOUT_MS = 6_000;

function ensureSession() {
  const session = audioSession ?? setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'duckOthers' }).catch(() => {
    audioSession = undefined;
  });
  audioSession = session;
  return session;
}

function playerFor(asset: number) {
  let player = pool.get(asset);
  if (!player) {
    player = createAudioPlayer(asset, { updateInterval: 100 });
    pool.set(asset, player);
  }
  return player;
}

/**
 * Sık kullanılan kayıtları önceden yükler (navigasyon ekranı açılırken). Tek tek ve arayla: ~20 oynatıcıyı aynı anda
 * kurmak JS'i 2,2 sn donduruyordu (2 Aralık, Android ölçümü) ve ilk konum bu sürede işlenemediği için "Konum alınıyor"
 * kartı asılı kalıyordu. Çalınacak bir kayıt hazır değilse play() onu o an kurar.
 */
function warmUp(cancelled: () => boolean) {
  const common: number[] = [
    ...Object.values(navigationEffects),
    ...(['start', 'continue', 'left', 'right', 'slight-left', 'slight-right', 'keep-left', 'keep-right', 'reroute', 'arrival', 'u-turn', 'exit', 'roundabout'] as const)
      .map((key) => (navigationClips as Record<string, number | undefined>)[key]).filter((value): value is number => typeof value === 'number'),
    ...(['distance-500', 'distance-200', 'distance-100', 'distance-50'] as const).map((key) => navigationDetailsClips[key]),
  ];
  let index = 0;
  const step = () => {
    if (cancelled() || index >= common.length) return;
    try { playerFor(common[index]); } catch { /* bu kayıt açılamadı; çalınırken yeniden denenir */ }
    index += 1;
    setTimeout(step, 60);
  };
  setTimeout(step, 500);
}

function releaseAll() {
  pool.forEach((player) => { try { player.remove(); } catch { /* zaten kapalı */ } });
  pool.clear();
}

export function useNavigationAudio(voiceSpeed: NavigationVoiceSpeed) {
  const playbackRate = voiceSpeed === '0.7' ? 0.7 / bundledVoiceSpeed : 1;
  const release = useRef<(() => void) | null>(null);
  const version = useRef(0);
  const busy = useRef(false);

  // Oynatıcılar ekran açıkken paylaşılır; son kullanan kapanınca serbest bırakılır.
  useEffect(() => {
    users += 1;
    let alive = true;
    void ensureSession();
    warmUp(() => !alive);
    return () => {
      alive = false;
      users -= 1;
      if (users <= 0) { users = 0; releaseAll(); }
    };
  }, []);

  const stop = useCallback(() => {
    version.current += 1;
    busy.current = false;
    release.current?.();
    release.current = null;
    void Speech.stop().catch(() => undefined);
  }, []);

  useEffect(() => stop, [playbackRate, stop]);

  const play = useCallback((clips: readonly number[], interrupt = true) => {
    if (!clips.length || (!interrupt && busy.current)) return false;
    stop();
    const batch = version.current;
    busy.current = true;

    function playClip(index: number) {
      if (batch !== version.current) return;
      if (index >= clips.length) {
        busy.current = false;
        return;
      }
      const asset = clips[index];
      const effect = effectAssets.has(asset);
      let player: AudioPlayer;
      try {
        player = playerFor(asset);
      } catch {
        queueMicrotask(() => playClip(index + 1));
        return;
      }
      let started = false;
      let finished = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const complete = () => {
        if (finished) return;
        finished = true;
        if (timer) clearTimeout(timer);
        listener.remove();
        release.current = null;
        queueMicrotask(() => playClip(index + 1));
      };
      const begin = async () => {
        if (started || finished || batch !== version.current) return;
        started = true;
        if (timer) clearTimeout(timer);
        try { await player.seekTo(0); } catch { /* ilk çalışta gerekmez */ }
        if (finished || batch !== version.current) return;
        try {
          if (!effect && playbackRate !== 1) {
            player.shouldCorrectPitch = true;
            player.setPlaybackRate(playbackRate);
          } else if (!effect) player.setPlaybackRate(1);
        } catch { /* bazı cihazlar hız değişimini reddeder; normal hızda çalar */ }
        try {
          player.play();
          // Bitiş olayı gelmezse kaydın süresi kadar (en fazla 9 sn) bekleyip devam et.
          const seconds = Number.isFinite(player.duration) && player.duration > 0 ? player.duration : 6;
          timer = setTimeout(complete, Math.min(9_000, seconds * 1000 / (effect ? 1 : playbackRate) + 600));
        } catch {
          complete();
        }
      };
      const listener = player.addListener('playbackStatusUpdate', (status) => {
        if (started && status.didJustFinish) complete();
        else if (!started && status.isLoaded) void begin();
      });
      release.current = () => {
        finished = true;
        if (timer) clearTimeout(timer);
        listener.remove();
        try { player.pause(); } catch { /* kapanmış olabilir */ }
      };
      if (player.isLoaded) void begin();
      // Yükleme çok uzun sürerse (bağlantı yok, dosya bozuk) bu kaydı atla.
      else timer = setTimeout(complete, LOAD_TIMEOUT_MS);
    }

    void ensureSession().then(() => playClip(0));
    return true;
  }, [playbackRate, stop]);

  /**
   * Kaydı olmayan cümleler (radar uyarısı) için cihazın Türkçe sesi (expo-speech). Kayıtlı anonslarla aynı kural:
   * `interrupt` değilse çalan bir anonsun üstüne binmez (false döner, çağıran sonraki konumda yeniden dener).
   */
  const speak = useCallback((text: string, interrupt = false) => {
    if (!text || (!interrupt && busy.current)) return false;
    stop();
    const batch = version.current;
    busy.current = true;
    const done = () => { if (batch === version.current) busy.current = false; };
    // Seçili ses hızı: 0,7× tercih edilmişse cihaz sesi de biraz yavaş konuşur.
    const rate = playbackRate === 1 ? 1 : 0.9;
    void ensureSession().then(() => {
      if (batch !== version.current) return;
      try {
        Speech.speak(text, { language: 'tr-TR', rate, onDone: done, onStopped: done, onError: done });
      } catch { done(); }
    });
    // Bitiş olayı gelmezse kilitli kalma.
    setTimeout(done, 6_000);
    return true;
  }, [playbackRate, stop]);

  return { play, speak, stop };
}
