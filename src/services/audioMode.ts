import { setAudioModeAsync, type AudioMode } from 'expo-audio';

/*
 * SES AYARI (30 Aralık 2026): uygulamanın tek ses modu. Navigasyon sesli yönlendirme yaparken ekran kilitlense ya da başka uygulamaya
 * geçilse de ses sürer; mesaj ve asistan sesleri arka planda durur. Yönlendirme sürerken mesaj dinlenirse bu izin silinmez.
 * iPhone'da ayrıca derlemenin izni gerekir: app.json › UIBackgroundModes "audio" (derleme 32'den beri).
 */
type Mode = Partial<Omit<AudioMode, 'shouldPlayInBackground'>>;
/** Sessiz anahtarı açıkken de duyulur, çalan müziği kısar. */
export const playbackMode: Mode = { playsInSilentMode: true, interruptionMode: 'duckOthers', allowsRecording: false };

let guiding = false;
let current: Mode = playbackMode;

export function applyAudioMode(mode: Mode = playbackMode) {
  current = mode;
  return setAudioModeAsync({ ...mode, shouldPlayInBackground: guiding });
}

/** Navigasyon sesi açıkken çağrılır; döneni çağırınca arka planda çalma biter. */
export function keepGuidanceAudible() {
  guiding = true;
  void applyAudioMode().catch(() => undefined);
  return () => {
    guiding = false;
    void applyAudioMode(current).catch(() => undefined);
  };
}
