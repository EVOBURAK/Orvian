import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import type { AudioPlayer } from 'expo-audio';
import * as Speech from 'expo-speech';
import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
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
const inUse = new Map<AudioPlayer, number>();
/*
 * TAKILMA DÜZELTMESİ (9 Aralık): Android'de expo-audio'nun her özellik okuması ve çağrısı (isLoaded, duration, play,
 * setPlaybackRate…) JS'i ana iş parçacığı boşalana kadar bloklayarak bekletiyor (runBlocking). Navigasyonda ana iş
 * parçacığı harita ve animasyonlarla dolu olduğundan her anons 130–800 ms JS donmasına yol açıyordu (emülatörde ölçüldü).
 * Şimdi yüklenme/süre bilgisi durum olaylarından burada tutulur (okuma yok), hız yalnız değişince ayarlanır, başa sarma
 * yalnız daha önce çalmış oynatıcıda yapılır, durum olayları seyrek gelir.
 */
type PlayerMeta = { loaded: boolean; duration: number; rate: number; played: boolean; pitch: boolean };
const meta = new WeakMap<AudioPlayer, PlayerMeta>();
const STATUS_INTERVAL_MS = 250;
let users = 0;

const bundledVoiceSpeed = 0.78;
const effectAssets = new Set<number>(Object.values(navigationEffects));
const LOAD_TIMEOUT_MS = 6_000;
const MAX_PLAYERS = 12;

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
    while (pool.size >= MAX_PLAYERS) {
      const evict = [...pool].find(([, cached]) => !inUse.has(cached));
      if (!evict) break;
      const [key, cached] = evict;
      pool.delete(key);
      try { cached.remove(); } catch { /* already released */ }
    }
    const created = createAudioPlayer(asset, { updateInterval: STATUS_INTERVAL_MS });
    const info: PlayerMeta = { loaded: false, duration: 0, rate: 1, played: false, pitch: false };
    meta.set(created, info);
    // Kalıcı dinleyici: yüklenme ve süre olaylardan öğrenilir (özellik okumak Android'de JS'i bloklar).
    created.addListener('playbackStatusUpdate', (status) => {
      if (status.isLoaded) info.loaded = true;
      if (Number.isFinite(status.duration) && status.duration > 0) info.duration = status.duration;
    });
    player = created;
  } else pool.delete(asset);
  pool.set(asset, player);
  return player;
}

/** Yalnızca ilk yönlendirmelerde sık kullanılan kayıtlar önceden yüklenir. */
function warmUp() {
  const common: number[] = [
    navigationEffects.start, navigationClips.start, navigationClips.left, navigationClips.right,
    navigationDetailsClips['distance-200'], navigationDetailsClips['distance-500'], navigationDetailsClips['distance-100'],
  ];
  let index = 0;
  let timer: ReturnType<typeof setTimeout>;
  const step = () => {
    if (index >= common.length || AppState.currentState === 'background') return;
    try { playerFor(common[index]); } catch { /* bu kayıt açılamadı; çalınırken yeniden denenir */ }
    index += 1;
    if (index < common.length) timer = setTimeout(step, 130);
  };
  timer = setTimeout(step, 900);
  return () => clearTimeout(timer);
}

function releaseAll() {
  pool.forEach((player) => { try { player.remove(); } catch { /* zaten kapalı */ } });
  pool.clear();
  inUse.clear();
}

export function useNavigationAudio(voiceSpeed: NavigationVoiceSpeed, { enabled, prewarm = false }: { enabled: boolean; prewarm?: boolean }) {
  const playbackRate = voiceSpeed === '0.7' ? 0.7 / bundledVoiceSpeed : 1;
  const release = useRef<(() => void) | null>(null);
  const version = useRef(0);
  const busy = useRef(false);
  const speaking = useRef(false);

  const stop = useCallback(() => {
    version.current += 1;
    busy.current = false;
    release.current?.();
    release.current = null;
    if (speaking.current) {
      speaking.current = false;
      void Speech.stop().catch(() => undefined);
    }
  }, []);

  // Örneğin Profil'deki kapalı Ayarlar sayfası ve sessiz navigasyon oynatıcı oluşturmaz.
  useEffect(() => {
    if (!enabled) return;
    users += 1;
    const cancelWarmUp = prewarm ? warmUp() : undefined;
    return () => {
      cancelWarmUp?.();
      stop();
      users -= 1;
      if (users === 0) releaseAll();
    };
  }, [enabled, prewarm, stop]);

  useEffect(() => stop, [playbackRate, stop]);

  const play = useCallback((clips: readonly number[], interrupt = true) => {
    if (!enabled || !clips.length || (!interrupt && busy.current)) return false;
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
      inUse.set(player, (inUse.get(player) ?? 0) + 1);
      let started = false;
      let finished = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const finish = () => {
        if (finished) return;
        finished = true;
        if (timer) clearTimeout(timer);
        listener.remove();
        const leased = inUse.get(player) ?? 0;
        if (leased <= 1) inUse.delete(player); else inUse.set(player, leased - 1);
      };
      const complete = () => {
        if (finished) return;
        finish();
        release.current = null;
        queueMicrotask(() => playClip(index + 1));
      };
      const begin = async () => {
        if (started || finished || batch !== version.current) return;
        started = true;
        if (timer) clearTimeout(timer);
        const info = meta.get(player);
        // İlk çalışta başa sarmaya gerek yok (her çağrı Android'de ana iş parçacığını bekler).
        if (!info || info.played) {
          try { await player.seekTo(0); } catch { /* ilk çalışta gerekmez */ }
        }
        if (finished || batch !== version.current) return;
        const rate = effect ? 1 : playbackRate;
        try {
          if (rate !== 1 && !info?.pitch) {
            player.shouldCorrectPitch = true;
            if (info) info.pitch = true;
          }
          if (!info || info.rate !== rate) {
            player.setPlaybackRate(rate);
            if (info) info.rate = rate;
          }
        } catch { /* bazı cihazlar hız değişimini reddeder; normal hızda çalar */ }
        try {
          player.play();
          if (info) info.played = true;
          // Bitiş olayı gelmezse kaydın süresi kadar (en fazla 9 sn) bekleyip devam et.
          const seconds = info && info.duration > 0 ? info.duration : 6;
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
        finish();
        try { player.pause(); } catch { /* kapanmış olabilir */ }
      };
      if (meta.get(player)?.loaded) void begin();
      // Yükleme çok uzun sürerse (bağlantı yok, dosya bozuk) bu kaydı atla.
      else timer = setTimeout(complete, LOAD_TIMEOUT_MS);
    }

    void ensureSession().then(() => playClip(0));
    return true;
  }, [enabled, playbackRate, stop]);

  /**
   * Kaydı olmayan cümleler (radar uyarısı) için cihazın Türkçe sesi (expo-speech). Kayıtlı anonslarla aynı kural:
   * `interrupt` değilse çalan bir anonsun üstüne binmez (false döner, çağıran sonraki konumda yeniden dener).
   */
  const speak = useCallback((text: string, interrupt = false) => {
    if (!enabled || !text || (!interrupt && busy.current)) return false;
    stop();
    const batch = version.current;
    busy.current = true;
    const done = () => {
      if (batch !== version.current) return;
      speaking.current = false;
      busy.current = false;
    };
    // Seçili ses hızı: 0,7× tercih edilmişse cihaz sesi de biraz yavaş konuşur.
    const rate = playbackRate === 1 ? 1 : 0.9;
    void ensureSession().then(() => {
      if (batch !== version.current) return;
      try {
        speaking.current = true;
        Speech.speak(text, { language: 'tr-TR', rate, onDone: done, onStopped: done, onError: done });
      } catch { done(); }
    });
    // Bitiş olayı gelmezse kilitli kalma.
    setTimeout(done, 6_000);
    return true;
  }, [enabled, playbackRate, stop]);

  return { play, speak, stop };
}
