import { useEffect, useRef, useState } from 'react';
import { DEFAULT_NAVIGATION_VOICE, DEFAULT_NAVIGATION_VOICE_SPEED, navigationClips, navigationDetailsClips, navigationExtraClips, NAVIGATION_VOICE_KEY,
  NAVIGATION_VOICE_SPEED_KEY, navigationEffects, setNavigationVoice } from '../data/navigationAudio';
import type { NavigationVoiceId } from '../data/navigationAudio';
import type { DistanceVoiceCue, NavigationVoiceSpeed } from '../data/navigationAudio';
import type { DrivingAdvisory } from './drivingAdvisories';
import { useStored } from '../features/storage';
import type { NavProgress } from './navigation';
import { useNavigationAudio } from './navigationAudio';
import { isArrivalCue } from './navigationManeuvers';
import type { NavigationCue } from './navigationManeuvers';
import type { RoadService, ServiceKind } from './roadServices';

const GPS_TIMEOUT_MS = 15_000;
const serviceCues = { fuel: 'service-fuel', ev: 'service-ev', rest: 'service-rest' } as const;
const effectFor = { start: 'start', reroute: 'reroute', arrival: 'arrival', 'arrival-left': 'arrival', 'arrival-right': 'arrival', 'gps-back': 'gpsBack' } as const;
const noServices: readonly RoadService[] = [];

/*
 * ÖN UYARI MESAFESİ (8 Aralık 2026, kullanıcı: "500 metre diyor, çok az kalmış"). Eskiden ön uyarı hıza bağlı bir anda
 * (hız × 18 sn) çalıyor, o anki mesafe kayıtlı bir değere (50/100/200/500) denk gelirse o söyleniyordu; denk gelmezse
 * eski sürümde "Yakınınızda görülmeye değer bir yer var" okunuyordu. Şimdi önce hıza göre bir HEDEF mesafe seçilir
 * (otoyolda 500, şehirde 200, yavaşken 100 m) ve anons tam o mesafeye gelince çalar; sesin başlama gecikmesi (~1,2 sn)
 * için hız kadar önce tetiklenir. Söylenen mesafe gerçek mesafenin en fazla ~%25 üstünde olabilir.
 */
const distanceMarks: Array<{ meters: number; cue: DistanceVoiceCue }> = [
  { meters: 500, cue: 'distance-500' }, { meters: 200, cue: 'distance-200' }, { meters: 100, cue: 'distance-100' }, { meters: 50, cue: 'distance-50' },
];

/** Hıza göre ön uyarının yapılacağı hedef mesafe (m). */
function prepareMark(speed: number, walking: boolean) {
  if (walking) return 50;
  const kmh = speed * 3.6;
  return kmh >= 75 ? 500 : kmh >= 30 ? 200 : 100;
}

/** Bu mesafede söylenebilecek kayıtlı mesafe (yoksa undefined: yalnız yön söylenir). */
function distanceClip(distance: number, lead: number): DistanceVoiceCue | undefined {
  return distanceMarks.find(({ meters }) => distance <= meters + lead && distance >= meters * 0.75)?.cue;
}

export function useVoiceGuidance({ progress, rerouting, enabled, alertsOnly = false, effects, speedMs, walking, driving, fixAt, routeRevision, advisory, services = noServices, camera, signal, report, fasterRoute, limit }: {
  progress: NavProgress | null;
  rerouting: boolean;
  enabled: boolean;
  /** "Yalnız uyarılar": dönüşler okunmaz; radar, hız, yeniden rota, GPS ve varış okunur. */
  alertsOnly?: boolean;
  effects: boolean;
  speedMs?: number;
  walking: boolean;
  driving: boolean;
  fixAt?: number;
  routeRevision: number;
  advisory?: DrivingAdvisory | null;
  services?: readonly RoadService[];
  /** Yaklaşan hız kamerası (src/routing/session; 800 m kala gelir). */
  camera?: { key: string; distance: number; maxspeed?: number };
  /** Sıradaki trafik ışığı. */
  signal?: { key: string; distance: number; more: number };
  /** Rotadaki en yakın sürücü bildirimi (kaza, çevirme): `text` okunur. */
  report?: { key: string; distance: number; text: string };
  /** Daha hızlı yol önerisi göründü. */
  fasterRoute?: boolean;
  /** Bulunulan yolun hız sınırı (km/sa; OSM). Aşılınca hafif bir zil çalar. */
  limit?: number;
}) {
  const [voiceSpeed, , voiceSpeedLoaded] = useStored<NavigationVoiceSpeed>(NAVIGATION_VOICE_SPEED_KEY, DEFAULT_NAVIGATION_VOICE_SPEED);
  // Seçili navigasyon sesi (Esin / Orçun): klip nesneleri çizimde, sesler çalmadan önce güncellenir.
  const [voiceId, , voiceIdLoaded] = useStored<NavigationVoiceId>(NAVIGATION_VOICE_KEY, DEFAULT_NAVIGATION_VOICE);
  setNavigationVoice(voiceId);
  const { play, speak, stop } = useNavigationAudio(voiceSpeed, { enabled: enabled && voiceSpeedLoaded && voiceIdLoaded, prewarm: true });
  const announcedCameras = useRef(new Set<string>());
  const announcedSignals = useRef(new Set<string>());
  const announcedReports = useRef(new Set<string>());
  const lastSignalTalk = useRef(0);
  const [gpsLost, setGpsLost] = useState(false);
  const announcedSteps = useRef(new Set<string>());
  const spokenAdvisories = useRef(new Set<string>());
  const announcedServices = useRef(new Set<string>());
  const lastServiceTime = useRef(0);
  const lastServiceAlong = useRef<Partial<Record<ServiceKind, number>>>({});
  const route = useRef(routeRevision);
  const started = useRef(false);
  const arrived = useRef(false);
  const wasRerouting = useRef(false);
  const wasGpsLost = useRef(false);

  useEffect(() => {
    const age = fixAt ? Date.now() - fixAt : 0;
    setGpsLost(age >= GPS_TIMEOUT_MS);
    const timeout = setTimeout(() => setGpsLost(true), Math.max(0, GPS_TIMEOUT_MS - age));
    return () => clearTimeout(timeout);
  }, [fixAt]);

  useEffect(() => {
    if (!enabled || !voiceSpeedLoaded || !voiceIdLoaded) {
      stop();
      return;
    }

    function announce(cue: NavigationCue, introduction?: number, interrupt = true) {
      const effect = effectFor[cue as keyof typeof effectFor];
      const clips = effects && effect ? [navigationEffects[effect]] : [];
      if (introduction !== undefined) clips.push(introduction);
      clips.push(navigationClips[cue]);
      return play(clips, interrupt);
    }

    if (progress?.arrived || arrived.current) {
      if (!arrived.current) {
        arrived.current = true;
        announce(progress?.arrivalCue ?? 'arrival');
      }
      return;
    }

    if (!started.current && !rerouting) {
      // Orçun'da yürüyüş/bisiklet için kendi başlangıç anonsu var.
      const modeStart = walking ? navigationExtraClips['walk-start'] : !driving ? navigationExtraClips['bike-start'] : undefined;
      if (modeStart ? play([...(effects ? [navigationEffects.start] : []), modeStart]) : announce('start')) started.current = true;
      return;
    }

    if (gpsLost) {
      if (!wasGpsLost.current) announce('gps-lost');
      wasGpsLost.current = true;
      return;
    }
    if (wasGpsLost.current) {
      wasGpsLost.current = false;
      announce('gps-back');
      return;
    }

    if (rerouting) {
      if (!wasRerouting.current) announce('reroute');
      wasRerouting.current = true;
      return;
    }
    wasRerouting.current = false;

    if (!progress || progress.offRoute) return;
    if (route.current !== routeRevision) {
      route.current = routeRevision;
      announcedSteps.current.clear();
      lastServiceAlong.current = {};
      announce('updated');
      return;
    }

    if (progress.waypoint !== undefined) {
      const key = 'waypoint:' + progress.waypoint;
      if (!announcedSteps.current.has(key)) {
        announcedSteps.current.add(key);
        announce('waypoint');
        return;
      }
    }

    const speed = Math.max(walking ? 1.3 : 5, speedMs && speedMs > 0 ? speedMs : 0);
    // Ses ~1,2 sn sonra başlar: tetikleme o kadar yol önce.
    const lead = speed * 1.2;
    const prepareAt = prepareMark(speed, walking) + lead;
    const directAt = walking ? 18 : Math.min(130, Math.max(30, speed * 5));
    const distance = progress.toManeuver;

    // RADAR (cihazın Türkçe sesiyle; kaydı yok). Her kamera için bir kez: "400 metre sonra radar. Hız sınırı 70."
    // Hemen yapılacak bir manevra varsa önce o okunur (radar sonraki konumda). Kameraya 350 m kala hâlâ sınırın
    // üstündeysen bir kez daha: "Hızınızı düşürün."
    if (driving && camera && !(progress.next && distance <= directAt * 2)) {
      const rounded = Math.max(100, Math.round(camera.distance / 100) * 100);
      if (!announcedCameras.current.has(camera.key)) {
        const limit = camera.maxspeed ? ' Hız sınırı ' + camera.maxspeed + '.' : '';
        const clip = navigationExtraClips.camera;
        if (clip ? play([clip]) : speak(rounded + ' metre sonra radar.' + limit)) announcedCameras.current.add(camera.key);
        return;
      }
      const kmh = (speedMs ?? 0) * 3.6;
      const slowKey = camera.key + ':slow';
      if (camera.maxspeed && camera.distance <= 350 && kmh > camera.maxspeed + 5 && !announcedCameras.current.has(slowKey)) {
        const clip = navigationExtraClips.speeding;
        if (clip ? play([clip], true) : speak('Hızınızı düşürün.', true)) announcedCameras.current.add(slowKey);
        return;
      }
    }
    // SÜRÜCÜ BİLDİRİMİ (8 Aralık 2026): kaza / çevirme, 1,2 km kala bildirim başına bir kez. Hemen yapılacak manevra önce.
    if (report && report.distance <= 1_200 && report.distance >= 50 && !announcedReports.current.has(report.key)
      && !(progress.next && distance <= directAt * 2)) {
      if (speak(report.text, true)) announcedReports.current.add(report.key);
      return;
    }
    // TRAFİK IŞIĞI (2 Aralık 2026, kullanıcı isteği): ileride ışık varsa uyar. Araç hareket hâlindeyken (≥ 15 km/sa)
    // 300 m kala, ışık başına bir kez; şehir içinde art arda konuşmasın diye en az 30 sn arayla. Önce kısa bir zil, sonra
    // anons. Hemen yapılacak bir manevra varsa önce o okunur.
    if (driving && signal && (speedMs ?? 0) >= 4 && signal.distance <= 300 && signal.distance >= 40
      && !announcedSignals.current.has(signal.key) && Date.now() - lastSignalTalk.current > 30_000 && !(progress.next && distance <= directAt * 2)) {
      const text = signal.more >= 2 ? 'İleride art arda trafik ışıkları.' : 'İleride trafik ışıkları.';
      const clip = signal.more >= 1 ? navigationExtraClips.signals : navigationExtraClips.signal;
      const tick = effects ? [navigationEffects.signal] : [];
      if (clip ? play([...tick, clip]) : speak(text)) { announcedSignals.current.add(signal.key); lastSignalTalk.current = Date.now(); }
      return;
    }
    // "Yalnız uyarılar" kademesi: buradan sonrası (dönüşler, düz devam, mola/hizmet önerileri) okunmaz.
    if (alertsOnly) return;
    const cue = progress.next?.cue;
    const nextKey = String(progress.stepIndex + 1);
    const prepareKey = nextKey + ':prepare';
    const directKey = nextKey + ':direct';

    if (isArrivalCue(cue) && !progress.next?.waypoint && distance <= prepareAt && !announcedSteps.current.has(prepareKey)) {
      if (announce('approach-arrival', undefined, false)) announcedSteps.current.add(prepareKey);
      return;
    }
    // "Düz devam" adımları (yalnızca yol adı değişiyor) okunmaz: şehir içinde birkaç yüz metrede bir
    // "Düz devam edin" denmesi yönlendirmeyi gürültüye boğuyordu.
    if (cue && !isArrivalCue(cue) && cue !== 'continue') {
      if (distance <= directAt && !announcedSteps.current.has(directKey)) {
        announcedSteps.current.add(directKey);
        announcedSteps.current.add(prepareKey);
        announce(cue);
        return;
      }
      if (distance <= prepareAt && distance > directAt * 2 && !announcedSteps.current.has(prepareKey)) {
        const detail = distanceClip(distance, lead);
        // Mesafe kaydı yoksa yalnız yön söylenir (eskiden "Yakınınızda görülmeye değer bir yer var." okunuyordu).
        const introduction = detail ? navigationDetailsClips[detail] : undefined;
        if (announce(cue, introduction, false)) announcedSteps.current.add(prepareKey);
        return;
      }
    }

    if (driving && (!progress.next || distance > Math.max(300, speed * 30))) {
      if (advisory && !spokenAdvisories.current.has(advisory.id) && play([navigationDetailsClips[advisory.cue]], false)) {
        spokenAdvisories.current.add(advisory.id);
        return;
      }
      const straight = distance >= 18_500 && distance <= 21_500 ? 'continue-20km'
        : distance >= 4_500 && distance <= 5_500 ? 'continue-5km' : undefined;
      const straightKey = nextKey + ':straight';
      if (straight && !announcedSteps.current.has(straightKey) && play([navigationDetailsClips[straight]], false)) {
        announcedSteps.current.add(straightKey);
        return;
      }
    }

    // Roadside suggestions are lower priority than maneuver instructions.
    if (!driving || (progress.next && distance < directAt * 3) || Date.now() - lastServiceTime.current < 45_000) return;
    const service = services.find((item) => {
      if (item.kind === 'food' || item.offsetMeters > 160 || announcedServices.current.has(item.id)) return false;
      const ahead = item.alongMeters - progress.along;
      const previous = lastServiceAlong.current[item.kind];
      return ahead >= 150 && ahead <= Math.max(500, speed * 22) && (previous === undefined || item.alongMeters - previous > 3_000);
    });
    if (!service || service.kind === 'food' || !play([navigationClips[serviceCues[service.kind]]], false)) return;
    announcedServices.current.add(service.id);
    lastServiceTime.current = Date.now();
    lastServiceAlong.current[service.kind] = service.alongMeters;
  }, [advisory, alertsOnly, camera, signal, report, driving, effects, enabled, gpsLost, play, progress, rerouting, routeRevision, services, speak, speedMs, stop, voiceSpeedLoaded, voiceIdLoaded, walking]);

  // Daha hızlı yol önerisi bir kez söylenir (öneri kartıyla birlikte).
  const fasterSaid = useRef(false);
  useEffect(() => {
    if (!fasterRoute) { fasterSaid.current = false; return; }
    if (!enabled || fasterSaid.current || alertsOnly) return;
    const clip = navigationExtraClips['faster-route'];
    if (clip ? play([clip], false) : speak('Daha hızlı bir yol bulundu.')) fasterSaid.current = true;
  }, [fasterRoute, enabled, alertsOnly, play, speak]);

  // HIZ SINIRI ZİLİ (2 Aralık 2026): yolun sınırı 3 km/sa'ten fazla, 2 sn boyunca aşılırsa hafif bir zil; aşım sürdükçe
  // 25 sn'de bir tekrar. Anonsun sözünü kesmez (sırası gelince çalar). Sınır bilinmiyorsa hiç çalmaz.
  const overSince = useRef<number | null>(null);
  const lastChime = useRef(0);
  useEffect(() => {
    const kmh = (speedMs ?? 0) * 3.6;
    if (!enabled || !driving || !limit || kmh <= limit + 3) { overSince.current = null; return; }
    const now = Date.now();
    if (overSince.current === null) { overSince.current = now; return; }
    if (now - overSince.current >= 2_000 && now - lastChime.current >= 25_000 && play([navigationEffects.speeding], false)) lastChime.current = now;
  }, [enabled, driving, limit, speedMs, play]);

  return { gpsLost, confirmVoice: () => play([navigationClips['voice-on']], false) };
}
