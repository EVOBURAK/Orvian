import type { NavigationCue } from '../services/navigationManeuvers';
import type { DrivingAdvisoryKey } from '../services/drivingAdvisories';

export const NAVIGATION_VOICE_NAME = 'Orçun';
export const NAVIGATION_EFFECTS_KEY = 'nav.effects';
export const NAVIGATION_VOICE_SPEED_KEY = 'nav.voiceSpeed';
export const DEFAULT_NAVIGATION_VOICE_SPEED = '0.8';
export type NavigationVoiceSpeed = '0.7' | '0.8';

type ClipCue = NavigationCue | 'service-fuel' | 'service-ev' | 'service-rest';


export type DistanceVoiceCue = 'distance-50' | 'distance-100' | 'distance-200' | 'distance-500';
export type ContinueVoiceCue = 'continue-5km' | 'continue-20km';

type DetailCue = DrivingAdvisoryKey | DistanceVoiceCue | ContinueVoiceCue;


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

/** Orçun'un ek uyarıları: radar, hız, trafik ışığı, daha hızlı yol, yürüyüş/bisiklet başlangıcı. */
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
 * NAVİGASYON SESİ (8 Aralık 2026): yalnız Orçun (ElevenLabs, "Orcun Togan", Eleven v4; scripts/generate-voice.mjs
 * metinleri). Esin kaldırıldı (kullanıcı isteği). Eski kayıtlı tercih ('esin') yok sayılır. Dışa açık klip nesneleri
 * ses rehberi, Ayarlar önizlemesi ve önyükleme tarafından kullanılır.
 */
export type NavigationVoiceId = 'orcun';
export const NAVIGATION_VOICE_KEY = 'nav.voiceName';
export const DEFAULT_NAVIGATION_VOICE: NavigationVoiceId = 'orcun';
export const navigationVoices: Array<{ id: NavigationVoiceId; name: string; detail: string }> = [
  { id: 'orcun', name: 'Orçun', detail: 'Erkek sesi · radar, ışık ve hız uyarıları dahil' },
];
export const navigationClips: Record<ClipCue, number> = orcunClips;
export const navigationDetailsClips: Record<DetailCue, number> = orcunDetails;
export const navigationExtraClips: Partial<Record<ExtraCue, number>> = orcunExtras;
/** Tek ses kaldı: eski çağrılar için boş. */
export function setNavigationVoice(_id?: string) { /* yalnız Orçun */ }
export function navigationVoiceName(_id?: string) {
  return 'Orçun';
}

// Kenney Interface Sounds (CC0) uyarlamaları. Kaynaklar assets/navigation/effects/SOURCES.md dosyasında.
export const navigationEffects = {
  start: require('../../assets/navigation/effects/start.mp3') as number,
  reroute: require('../../assets/navigation/effects/reroute.mp3') as number,
  arrival: require('../../assets/navigation/effects/arrival.mp3') as number,
  speeding: require('../../assets/navigation/effects/speed-chime.wav') as number,
  gpsBack: require('../../assets/navigation/effects/gps-back.wav') as number,
  signal: require('../../assets/navigation/effects/signal-tick.wav') as number,
};
