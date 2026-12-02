import type { NavigationCue } from '../services/navigationManeuvers';
import type { DrivingAdvisoryKey } from '../services/drivingAdvisories';

export const NAVIGATION_VOICE_NAME = 'Esin';
export const NAVIGATION_EFFECTS_KEY = 'nav.effects';
export const NAVIGATION_VOICE_SPEED_KEY = 'nav.voiceSpeed';
export const DEFAULT_NAVIGATION_VOICE_SPEED = '0.8';
export type NavigationVoiceSpeed = '0.7' | '0.8';

type ClipCue = NavigationCue | 'service-fuel' | 'service-ev' | 'service-rest';

const esinClips: Record<ClipCue, number> = {
  'start': require('../../assets/navigation/esin/start.mp3'),
  'continue': require('../../assets/navigation/esin/continue.mp3'),
  'left': require('../../assets/navigation/esin/left.mp3'),
  'right': require('../../assets/navigation/esin/right.mp3'),
  'slight-left': require('../../assets/navigation/esin/slight-left.mp3'),
  'slight-right': require('../../assets/navigation/esin/slight-right.mp3'),
  'sharp-left': require('../../assets/navigation/esin/sharp-left.mp3'),
  'sharp-right': require('../../assets/navigation/esin/sharp-right.mp3'),
  'keep-left': require('../../assets/navigation/esin/keep-left.mp3'),
  'keep-right': require('../../assets/navigation/esin/keep-right.mp3'),
  'u-turn': require('../../assets/navigation/esin/u-turn.mp3'),
  'merge': require('../../assets/navigation/esin/merge.mp3'),
  'exit-left': require('../../assets/navigation/esin/exit-left.mp3'),
  'exit-right': require('../../assets/navigation/esin/exit-right.mp3'),
  'exit': require('../../assets/navigation/esin/exit.mp3'),
  'roundabout-1': require('../../assets/navigation/esin/roundabout-1.mp3'),
  'roundabout-2': require('../../assets/navigation/esin/roundabout-2.mp3'),
  'roundabout-3': require('../../assets/navigation/esin/roundabout-3.mp3'),
  'roundabout-4': require('../../assets/navigation/esin/roundabout-4.mp3'),
  'reroute': require('../../assets/navigation/esin/reroute.mp3'),
  'updated': require('../../assets/navigation/esin/updated.mp3'),
  'arrival': require('../../assets/navigation/esin/arrival.mp3'),
  'nearby': require('../../assets/navigation/esin/nearby.mp3'),
  'voice-on': require('../../assets/navigation/esin/voice-on.mp3'),
  'waypoint': require('../../assets/navigation/esin/waypoint.mp3'),
  'approach-arrival': require('../../assets/navigation/esin/approach-arrival.mp3'),
  'fork-left': require('../../assets/navigation/esin/fork-left.mp3'),
  'fork-right': require('../../assets/navigation/esin/fork-right.mp3'),
  'ramp-left': require('../../assets/navigation/esin/ramp-left.mp3'),
  'ramp-right': require('../../assets/navigation/esin/ramp-right.mp3'),
  'ramp': require('../../assets/navigation/esin/ramp.mp3'),
  'roundabout': require('../../assets/navigation/esin/roundabout.mp3'),
  'roundabout-5': require('../../assets/navigation/esin/roundabout-5.mp3'),
  'roundabout-6': require('../../assets/navigation/esin/roundabout-6.mp3'),
  'ferry': require('../../assets/navigation/esin/ferry.mp3'),
  'ferry-exit': require('../../assets/navigation/esin/ferry-exit.mp3'),
  'end-left': require('../../assets/navigation/esin/end-left.mp3'),
  'end-right': require('../../assets/navigation/esin/end-right.mp3'),
  'gps-lost': require('../../assets/navigation/esin/gps-lost.mp3'),
  'gps-back': require('../../assets/navigation/esin/gps-back.mp3'),
  'arrival-left': require('../../assets/navigation/esin/arrival-left.mp3'),
  'arrival-right': require('../../assets/navigation/esin/arrival-right.mp3'),
  'merge-left': require('../../assets/navigation/esin/merge-left.mp3'),
  'merge-right': require('../../assets/navigation/esin/merge-right.mp3'),
  'service-fuel': require('../../assets/navigation/esin/service-fuel.mp3'),
  'service-ev': require('../../assets/navigation/esin/service-ev.mp3'),
  'service-rest': require('../../assets/navigation/esin/service-rest.mp3'),
};

export type DistanceVoiceCue = 'distance-50' | 'distance-100' | 'distance-200' | 'distance-500';
export type ContinueVoiceCue = 'continue-5km' | 'continue-20km';

type DetailCue = DrivingAdvisoryKey | DistanceVoiceCue | ContinueVoiceCue;

const esinDetails: Record<DetailCue, number> = {
  'break-1': require('../../assets/navigation/esin/break-1.mp3'),
  'break-2': require('../../assets/navigation/esin/break-2.mp3'),
  'break-3': require('../../assets/navigation/esin/break-3.mp3'),
  'break-later': require('../../assets/navigation/esin/break-later.mp3'),
  night: require('../../assets/navigation/esin/night.mp3'),
  'distance-50': require('../../assets/navigation/esin/distance-50.mp3'),
  'distance-100': require('../../assets/navigation/esin/distance-100.mp3'),
  'distance-200': require('../../assets/navigation/esin/distance-200.mp3'),
  'distance-500': require('../../assets/navigation/esin/distance-500.mp3'),
  'continue-5km': require('../../assets/navigation/esin/continue-5km.mp3'),
  'continue-20km': require('../../assets/navigation/esin/continue-20km.mp3'),
};

const orcunClips: Record<ClipCue, number> = {
  'start': require('../../assets/navigation/orcun/start.mp3'),
  'continue': require('../../assets/navigation/orcun/continue.mp3'),
  'left': require('../../assets/navigation/orcun/left.mp3'),
  'right': require('../../assets/navigation/orcun/right.mp3'),
  'slight-left': require('../../assets/navigation/orcun/slight-left.mp3'),
  'slight-right': require('../../assets/navigation/orcun/slight-right.mp3'),
  'sharp-left': require('../../assets/navigation/orcun/sharp-left.mp3'),
  'sharp-right': require('../../assets/navigation/orcun/sharp-right.mp3'),
  'keep-left': require('../../assets/navigation/orcun/keep-left.mp3'),
  'keep-right': require('../../assets/navigation/orcun/keep-right.mp3'),
  'u-turn': require('../../assets/navigation/orcun/u-turn.mp3'),
  'merge': require('../../assets/navigation/orcun/merge.mp3'),
  'exit-left': require('../../assets/navigation/orcun/exit-left.mp3'),
  'exit-right': require('../../assets/navigation/orcun/exit-right.mp3'),
  'exit': require('../../assets/navigation/orcun/exit.mp3'),
  'roundabout-1': require('../../assets/navigation/orcun/roundabout-1.mp3'),
  'roundabout-2': require('../../assets/navigation/orcun/roundabout-2.mp3'),
  'roundabout-3': require('../../assets/navigation/orcun/roundabout-3.mp3'),
  'roundabout-4': require('../../assets/navigation/orcun/roundabout-4.mp3'),
  'reroute': require('../../assets/navigation/orcun/reroute.mp3'),
  'updated': require('../../assets/navigation/orcun/updated.mp3'),
  'arrival': require('../../assets/navigation/orcun/arrival.mp3'),
  'nearby': require('../../assets/navigation/orcun/nearby.mp3'),
  'voice-on': require('../../assets/navigation/orcun/voice-on.mp3'),
  'waypoint': require('../../assets/navigation/orcun/waypoint.mp3'),
  'approach-arrival': require('../../assets/navigation/orcun/approach-arrival.mp3'),
  'fork-left': require('../../assets/navigation/orcun/fork-left.mp3'),
  'fork-right': require('../../assets/navigation/orcun/fork-right.mp3'),
  'ramp-left': require('../../assets/navigation/orcun/ramp-left.mp3'),
  'ramp-right': require('../../assets/navigation/orcun/ramp-right.mp3'),
  'ramp': require('../../assets/navigation/orcun/ramp.mp3'),
  'roundabout': require('../../assets/navigation/orcun/roundabout.mp3'),
  'roundabout-5': require('../../assets/navigation/orcun/roundabout-5.mp3'),
  'roundabout-6': require('../../assets/navigation/orcun/roundabout-6.mp3'),
  'ferry': require('../../assets/navigation/orcun/ferry.mp3'),
  'ferry-exit': require('../../assets/navigation/orcun/ferry-exit.mp3'),
  'end-left': require('../../assets/navigation/orcun/end-left.mp3'),
  'end-right': require('../../assets/navigation/orcun/end-right.mp3'),
  'gps-lost': require('../../assets/navigation/orcun/gps-lost.mp3'),
  'gps-back': require('../../assets/navigation/orcun/gps-back.mp3'),
  'arrival-left': require('../../assets/navigation/orcun/arrival-left.mp3'),
  'arrival-right': require('../../assets/navigation/orcun/arrival-right.mp3'),
  'merge-left': require('../../assets/navigation/orcun/merge-left.mp3'),
  'merge-right': require('../../assets/navigation/orcun/merge-right.mp3'),
  'service-fuel': require('../../assets/navigation/orcun/service-fuel.mp3'),
  'service-ev': require('../../assets/navigation/orcun/service-ev.mp3'),
  'service-rest': require('../../assets/navigation/orcun/service-rest.mp3'),
};

const orcunDetails: Record<DetailCue, number> = {
  'break-1': require('../../assets/navigation/orcun/break-1.mp3'),
  'break-2': require('../../assets/navigation/orcun/break-2.mp3'),
  'break-3': require('../../assets/navigation/orcun/break-3.mp3'),
  'break-later': require('../../assets/navigation/orcun/break-later.mp3'),
  night: require('../../assets/navigation/orcun/night.mp3'),
  'distance-50': require('../../assets/navigation/orcun/distance-50.mp3'),
  'distance-100': require('../../assets/navigation/orcun/distance-100.mp3'),
  'distance-200': require('../../assets/navigation/orcun/distance-200.mp3'),
  'distance-500': require('../../assets/navigation/orcun/distance-500.mp3'),
  'continue-5km': require('../../assets/navigation/orcun/continue-5km.mp3'),
  'continue-20km': require('../../assets/navigation/orcun/continue-20km.mp3'),
};

/** Yalnız Orçun sesinde kayıtlı yeni uyarılar (Esin'de cihazın Türkçe sesi okur). */
export type ExtraCue = 'camera' | 'speeding' | 'signal' | 'signals' | 'faster-route' | 'walk-start' | 'bike-start' | 'cross' | 'stairs';
const orcunExtras: Record<ExtraCue, number> = {
  'camera': require('../../assets/navigation/orcun/camera.mp3'),
  'speeding': require('../../assets/navigation/orcun/speeding.mp3'),
  'signal': require('../../assets/navigation/orcun/signal.mp3'),
  'signals': require('../../assets/navigation/orcun/signals.mp3'),
  'faster-route': require('../../assets/navigation/orcun/faster-route.mp3'),
  'walk-start': require('../../assets/navigation/orcun/walk-start.mp3'),
  'bike-start': require('../../assets/navigation/orcun/bike-start.mp3'),
  'cross': require('../../assets/navigation/orcun/cross.mp3'),
  'stairs': require('../../assets/navigation/orcun/stairs.mp3'),
};

/*
 * NAVİGASYON SESLERİ (1 Aralık 2026): Esin (gerçek seslendirme) ve Orçun (ElevenLabs, "Orcun Togan", Eleven v4;
 * scripts/generate-voice.mjs metinleri, web arayüzünden üretildi). Aynı klip adları; seçili ses `setNavigationVoice`
 * ile aşağıdaki DIŞA AÇIK nesnelerin içine kopyalanır, böylece bu nesneleri kullanan her yer (ses rehberi, Ayarlar
 * önizlemesi, önyükleme) ayrı bir değişiklik gerekmeden seçili sesi çalar.
 */
export type NavigationVoiceId = 'esin' | 'orcun';
export const NAVIGATION_VOICE_KEY = 'nav.voiceName';
export const DEFAULT_NAVIGATION_VOICE: NavigationVoiceId = 'esin';
export const navigationVoices: Array<{ id: NavigationVoiceId; name: string; detail: string }> = [
  { id: 'esin', name: 'Esin', detail: 'Kadın sesi · gerçek seslendirme' },
  { id: 'orcun', name: 'Orçun', detail: 'Erkek sesi · yapay zekâ · radar, ışık ve hız uyarıları dahil' },
];
export const navigationClips: Record<ClipCue, number> = { ...esinClips };
export const navigationDetailsClips: Record<DetailCue, number> = { ...esinDetails };
export const navigationExtraClips: Partial<Record<ExtraCue, number>> = {};
let currentVoice: NavigationVoiceId = 'esin';
export function setNavigationVoice(id: NavigationVoiceId) {
  if (id === currentVoice) return;
  currentVoice = id;
  Object.assign(navigationClips, id === 'orcun' ? orcunClips : esinClips);
  Object.assign(navigationDetailsClips, id === 'orcun' ? orcunDetails : esinDetails);
  for (const key of Object.keys(navigationExtraClips)) delete navigationExtraClips[key as ExtraCue];
  if (id === 'orcun') Object.assign(navigationExtraClips, orcunExtras);
}
export function navigationVoiceName(id: NavigationVoiceId) {
  return navigationVoices.find((voice) => voice.id === id)?.name ?? 'Esin';
}

export const navigationEffects = {
  start: require('../../assets/navigation/effects/start.mp3') as number,
  reroute: require('../../assets/navigation/effects/reroute.mp3') as number,
  arrival: require('../../assets/navigation/effects/arrival.mp3') as number,
  // Sentezlenmiş hafif ziller (2 Aralık 2026): hız sınırı aşılınca, GPS geri gelince, ileride trafik ışığı varken.
  speeding: require('../../assets/navigation/effects/speed-chime.wav') as number,
  gpsBack: require('../../assets/navigation/effects/gps-back.wav') as number,
  signal: require('../../assets/navigation/effects/signal-tick.wav') as number,
};
