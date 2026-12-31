import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { DEFAULT_NAVIGATION_VOICE_SPEED, NAVIGATION_VOICE_SPEED_KEY } from '../data/navigationAudio';
import { currentLanguage } from '../i18n';
import { replayPrompt } from './replayGuidance';
import { navText } from '../i18n/navigation';
import type { ReportKind } from './roadReports';
import type { NavigationVoiceSpeed } from '../data/navigationAudio';
import type { DrivingAdvisory } from './drivingAdvisories';
import { useStored } from '../features/storage';
import type { NavProgress } from './navigation';
import { renderedSpeech, warmVoice } from './modelSpeech';
import { canSpeak } from './phoneVoice';
import { useNavigationAudio } from './navigationAudio';
import { isArrivalCue } from './navigationManeuvers';
import type { RoadService, ServiceKind } from './roadServices';

const GPS_TIMEOUT_MS = 15_000;
const serviceCues = { fuel: 'service-fuel', ev: 'service-ev', rest: 'service-rest' } as const;
const noServices: readonly RoadService[] = [];


/** Söylenebilir mi: kaydı inmiş ya da bu dil telefonun kendi sesiyle okunuyor. */
const sayable = (text: string) => canSpeak(currentLanguage()) || Boolean(renderedSpeech(text));
function maneuver(cue:string) {
  if(cue==='merge-left'||cue==='merge-right')return [navText(cue.replace('merge','keep')),navText('merge')];
  if(cue.startsWith('continue-'))return [navText('continue')];
  if(cue.startsWith('roundabout-')&&!sayable(navText(cue)))return [navText('roundabout')];
  return [navText(cue)];
}

/** Kaydı olan ifade (yoksa boş): isteğe bağlı ekler çalınamayan ifade yüzünden bütün anonsu düşürmesin. */
function optional(text: string) {
  return text && sayable(text) ? [text] : [];
}
/** "Varışa yaklaşık 25 dakika" / "2 buçuk saat". Kaydı yoksa boş. */
function tripLength(seconds: number) {
  const minutes = Math.round(seconds / 60);
  if (minutes < 2) return [];
  if (minutes <= 30) return optional(navText('trip-min', minutes));
  if (minutes <= 90) return optional(navText('trip-min', Math.round(minutes / 5) * 5));
  const halves = Math.round(minutes / 30);
  const hours = Math.floor(halves / 2);
  if (halves % 2) return optional(navText('trip-hour-half', hours));
  return optional(hours === 1 ? navText('trip-1hour') : navText('trip-hour', hours));
}
/** Uzun düz yol: 2–30 km tam sayı, üstü 5'in katı (kayıtlı sayılar). */
function straightKm(meters: number) {
  const km = meters / 1000;
  return km <= 30 ? Math.round(km) : Math.min(100, Math.round(km / 5) * 5);
}

function prepareMark(speed: number, walking: boolean) {
  if (walking) return 50;
  return speed >= 21 ? 500 : speed >= 17 ? 400 : speed >= 14 ? 300
    : speed >= 12 ? 250 : speed >= 9 ? 200 : speed >= 7 ? 150 : 100;
}

/** Rota açılış cümlesiyle sesli reklam arasındaki sessizlik. */
const SPONSOR_GAP_MS = 1_800;

export function useVoiceGuidance({ sponsor, progress, rerouting, enabled, alertsOnly = false, destination, speedMs, walking, driving, fixAt, routeRevision, advisory, services = noServices, camera, signal, report, fasterRoute, limit, speedTolerance = 3, traffic }: {
  sponsor?: string;
  /** Hız uyarısı: sınırın kaç km/sa üstünde (Ayarlar › Navigasyon; varsayılan 3). */
  speedTolerance?: number;
  progress: NavProgress | null;
  rerouting: boolean;
  enabled: boolean;
  /** "Yalnız uyarılar": dönüşler okunmaz; radar, hız, yeniden rota, GPS ve varış okunur. */
  alertsOnly?: boolean;
  destination: string;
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
  /** Rotadaki en yakın sürücü bildirimi (kaza, hız kontrolü): türüne göre okunur. */
  report?: { key: string; distance: number; kind: ReportKind };
  /** Daha hızlı yol önerisi göründü. */
  fasterRoute?: boolean;
  /** Bulunulan yolun hız sınırı (km/sa; OSM). Aşılınca sesli uyarı verilir. */
  limit?: number;
  /** Rotada önündeki yavaş trafik (services/traffic). */
  traffic?: { key: string; distance: number };
}) {
  const [voiceSpeed, , voiceSpeedLoaded] = useStored<NavigationVoiceSpeed>(NAVIGATION_VOICE_SPEED_KEY, DEFAULT_NAVIGATION_VOICE_SPEED);
  const [speaking,setSpeaking] = useState(false);
  const introTimer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const clearIntro = useCallback(() => {
    clearInterval(introTimer.current);
    introTimer.current = undefined;
  }, []);
  const [voiceError, setVoiceError] = useState(false);
  const { play, stop, stopSponsor } = useNavigationAudio(voiceSpeed, { enabled: enabled && voiceSpeedLoaded, onPlaying:setSpeaking, onVoiceError: () => setVoiceError(true) });
  const activeStep = useRef<string | null>(null);
  const lastSpeedAlert = useRef(0);
  const announcedCameras = useRef(new Set<string>());
  const announcedSignals = useRef(new Set<string>());
  const announcedReports = useRef(new Set<string>());
  const announcedTraffic = useRef(new Set<string>());
  const lastSignalTalk = useRef(0);
  const [gpsLost, setGpsLost] = useState(false);
  const announcedSteps = useRef(new Set<string>());
  const spokenAdvisories = useRef(new Set<string>());
  const announcedServices = useRef(new Set<string>());
  const lastServiceTime = useRef(0);
  const lastServiceAlong = useRef<Partial<Record<ServiceKind, number>>>({});
  const route = useRef(routeRevision);
  const started = useRef(false);
  const sponsorUntil = useRef(0);
  const sponsorPlayed = useRef(false);
  const sponsorAt = useRef(0);
  const quietSince = useRef(0);
  useEffect(() => { if (!speaking) quietSince.current = Date.now(); }, [speaking]);
  const previouslyMuted = useRef(false);
  const arrived = useRef(false);
  const wasRerouting = useRef(false);
  const wasGpsLost = useRef(false);

  useEffect(() => {
    const age = fixAt ? Date.now() - fixAt : 0;
    setGpsLost(age >= GPS_TIMEOUT_MS);
    const timeout = setTimeout(() => setGpsLost(true), Math.max(0, GPS_TIMEOUT_MS - age));
    return () => clearTimeout(timeout);
  }, [fixAt]);

  const speed = Math.max(walking ? 1.3 : 5, speedMs ?? 0);
  const mark = prepareMark(speed, walking);
  const directAt = walking ? 12 : Math.min(130, Math.max(25, speed * 4.5));
  const cue = progress?.next?.cue;
  const available = enabled && voiceSpeedLoaded;
  const onRoute = available && !gpsLost && !rerouting && !!progress && !progress.offRoute && !progress.arrived;

  // Keep the card's callback stable across GPS updates, but never replay the
  // coordinates of a previous committed render. Manual requests cannot
  // interrupt a turn or warning and don't consume automatic announcement keys.
  const language = currentLanguage();
  useEffect(() => {
    if (!voiceError) return;
    const timer = setTimeout(() => setVoiceError(false), 5200);
    return () => clearTimeout(timer);
  }, [voiceError]);
  // A first-run clip may still be downloading. A pending greeting must never
  // follow a different step, an alert or a change of language.
  const introSafe = onRoute && !alertsOnly && !speaking && !camera && !report && !signal &&
    (!progress?.next || progress.toManeuver > mark + speed * 5);
  useLayoutEffect(() => clearIntro, [clearIntro, introSafe, language, play, progress?.stepIndex, routeRevision, cue]);
  const canReplay = onRoute && !!fixAt && !alertsOnly && !!cue && !progress?.next?.waypoint
    && (language === 'tr' || language === 'en' || canSpeak(language));
  const replayAction = useRef<(() => boolean) | null>(null);
  const replay = useCallback(() => replayAction.current?.() ?? false, []);
  useLayoutEffect(() => {
    replayAction.current = canReplay && progress && cue ? () => {
      if (!fixAt || Date.now() - fixAt >= GPS_TIMEOUT_MS || currentLanguage() !== language) return false;
      const prompt = replayPrompt(progress.toManeuver, directAt, mark, isArrivalCue(cue),
        cue === 'continue' || cue.startsWith('continue-'));
      if (!prompt) return false;
      if (prompt.kind === 'continue' || prompt.kind === 'approach-arrival') return play([navText(prompt.kind)], false);
      const turn = maneuver(cue);
      if (!turn.length || turn.some((part) => !part)) return false;
      if (prompt.kind === 'turn') return play(turn, false);
      const prefix = prompt.kind === 'metres' ? navText('distance', prompt.amount)
        : prompt.amount === 1 ? navText('distance-1km') : navText('distance-km', prompt.amount);
      return !!prefix && play([prefix, ...turn], false);
    } : null;
    return () => { replayAction.current = null; };
  }, [canReplay, progress, cue, fixAt, language, directAt, mark, play]);

  useEffect(()=>{
    if(available && !alertsOnly && cue)warmVoice([cue],sponsor,mark);
  },[available,alertsOnly,mark,cue,sponsor]);

  useEffect(() => {
    stop();
  }, [alertsOnly, stop]);

  useEffect(() => {
    const changed = route.current !== routeRevision;
    if (changed) {
      stop();
      route.current = routeRevision;
      announcedSteps.current.clear();
      lastServiceAlong.current = {};
      arrived.current = false;
      activeStep.current = null;
    }
    if (!available) {
      if(started.current)previouslyMuted.current=true;
      stop();
      return;
    }
    if (progress?.arrived || arrived.current) {
      if (!arrived.current) {
        arrived.current = true;
        play([navText(progress?.arrivalCue ?? 'arrival')]);
      }
      return;
    }
    if (gpsLost) {
      if (!wasGpsLost.current) play([navText('gps-lost')]);
      wasGpsLost.current = true;
      return;
    }
    const recovered = wasGpsLost.current;
    wasGpsLost.current = false;
    if (rerouting) {
      if (!wasRerouting.current) play([navText('reroute')]);
      wasRerouting.current = true;
      return;
    }
    wasRerouting.current = false;
    if (!progress || progress.offRoute) {
      if (activeStep.current !== null) stop();
      activeStep.current = null;
      return;
    }

    const distance = progress.toManeuver;
    const nextKey = String(progress.stepIndex + 1) + ':' + cue;
    if (activeStep.current !== nextKey) {
      if (activeStep.current !== null) stop();
      activeStep.current = nextKey;
    }
    const first = !started.current;
    started.current = true;
    if(first && !alertsOnly)sponsorUntil.current=Date.now()+60_000;
    const unmuted=previouslyMuted.current;
    previouslyMuted.current=false;
    const prepareKey = nextKey + ':prepare';
    const directKey = nextKey + ':direct';
    const turns = cue && !isArrivalCue(cue) && cue !== 'continue';
    const urgent = !alertsOnly && turns && distance <= directAt;
    // A new GPS sample may jump directly into the turn. Never queue it behind a greeting or an alert.
    if (urgent && cue) {
      if (!announcedSteps.current.has(directKey)) {
        const following = progress.after?.cue;
        const gap = progress.next?.distanceMeters ?? 0;
        const then = following && gap > 0 && gap <= (walking ? 25 : speed * 8) ? [navText('then'), ...maneuver(following)] : [];
        if (play([...maneuver(cue), ...then])) {
          announcedSteps.current.add(prepareKey);
          announcedSteps.current.add(directKey);
        }
      }
      return;
    }
    // Hızlı yolda (≥ 54 km/sa) dönüş 2 km ve 1 km önceden de söylenir; çıkış/ayrımda hangi şeride geçileceğiyle.
    if (!alertsOnly && driving && turns && cue && speed >= 15) {
      const early = distance >= 1_850 && distance <= 2_150 ? { key: ':2km', clip: navText('distance-km', 2) }
        : distance >= 920 && distance <= 1_100 ? { key: ':1km', clip: navText('distance-1km') } : undefined;
      if (early && sayable(early.clip) && !announcedSteps.current.has(nextKey + early.key)) {
        const side = progress.next?.keepSide;
        const lane = side ? optional(navText(side === 'left' ? 'lane-left' : 'lane-right')) : [];
        if (play([early.clip, ...maneuver(cue), ...lane], false)) announcedSteps.current.add(nextKey + early.key);
        return;
      }
    }
    if (!alertsOnly && distance <= mark + speed * 0.45 && !announcedSteps.current.has(prepareKey)) {
      if (turns && cue && distance > directAt + speed * 2.5) {
        const step=distance>225?10:5;
        const distanceClip=navText('distance',Math.round(distance/step)*step);
        // A bare direction sounds like an immediate turn. Never use it as an advance notice.
        if(!sayable(distanceClip))return;
        const clips = [distanceClip,...maneuver(cue)];
        if (play(clips)) announcedSteps.current.add(prepareKey);
        return;
      }
      if (isArrivalCue(cue) && !progress.next?.waypoint) {
        if (play([navText('approach-arrival')])) announcedSteps.current.add(prepareKey);
        return;
      }
    }
    if (!alertsOnly && turns && distance <= directAt + speed * 2.5) return;
    if (progress.waypoint !== undefined) {
      const key = 'waypoint:' + progress.waypoint;
      if (!announcedSteps.current.has(key) && play([navText('waypoint')], false)) {
        announcedSteps.current.add(key);
        return;
      }
    }
    if (changed || recovered || unmuted || (first && !alertsOnly)) {
      const start = walking ? navText('walk-start') : driving ? navText('start') : navText('bike-start');
      const intro=changed ? navText('updated') : recovered ? navText('gps-back') : start;
      // İlk açılışta: "Rota başladı. Varışa yaklaşık 25 dakika. İyi yolculuklar."
      const extra = first && !changed && !recovered && !unmuted ? [...tripLength(progress.remainingSeconds), ...optional(navText('good-trip'))] : [];
      const played = play([unmuted ? navText('voice-on') : intro, ...extra], false);
      if (!played && first && introSafe && !changed && !recovered && !unmuted &&
          (language === 'tr' || language === 'en') && !renderedSpeech(intro)) {
        const until = Date.now() + 2500;
        clearIntro();
        introTimer.current = setInterval(() => {
          if (currentLanguage() !== language || Date.now() >= until) { clearIntro(); return; }
          if (!renderedSpeech(intro)) return;
          clearIntro();
          play([intro], 'patient');
        }, 160);
      }
      return;
    }
    if (driving && camera) {
      if (!announcedCameras.current.has(camera.key)) {
        const withLimit = camera.maxspeed ? navText('camera-limit', Math.round(camera.maxspeed / 10) * 10) : '';
        if (play(sayable(withLimit) ? [withLimit] : [navText('camera')], false)) announcedCameras.current.add(camera.key);
        return;
      }
    }
    if (report && report.distance <= 1200 && report.distance >= 50 && !announcedReports.current.has(report.key)) {
      if (play([navText(report.kind)], false)) announcedReports.current.add(report.key);
      return;
    }
    if (driving && traffic && traffic.distance <= 1_500 && traffic.distance >= 80 && !announcedTraffic.current.has(traffic.key)) {
      if (play([navText('traffic-ahead')], false)) announcedTraffic.current.add(traffic.key);
      return;
    }
    if (driving && signal && (speedMs ?? 0) >= 4 && signal.distance <= 300 && signal.distance >= 40
      && !announcedSignals.current.has(signal.key) && Date.now() - lastSignalTalk.current > 30_000) {
      if (play([navText('signal')], 'patient')) {
        announcedSignals.current.add(signal.key);
        lastSignalTalk.current = Date.now();
      }
      return;
    }
    if (alertsOnly) return;

    if (driving && (!progress.next || distance > Math.max(300, speed * 30))) {
      if (advisory && !spokenAdvisories.current.has(advisory.id) && play([navText(advisory.cue)], 'patient')) {
        spokenAdvisories.current.add(advisory.id);
        return;
      }
      // Dönüşten sonra yol uzunsa bir kez: "12 kilometre boyunca düz devam edin".
      const straightKey = nextKey + ':straight';
      if (distance >= 2_500 && !announcedSteps.current.has(straightKey)) {
        const clip = navText('continue-km', straightKm(distance));
        if (!sayable(clip)) announcedSteps.current.add(straightKey);
        else if (play([clip], 'patient')) {
          announcedSteps.current.add(straightKey);
          return;
        }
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
    if (!service || service.kind === 'food' || !play([navText(serviceCues[service.kind])], 'patient')) return;
    announcedServices.current.add(service.id);
    lastServiceTime.current = Date.now();
    lastServiceAlong.current[service.kind] = service.alongMeters;
  }, [introSafe, language, clearIntro, directAt, advisory, alertsOnly, camera, signal, report, traffic, driving, available, mark, cue, speed, destination, gpsLost, play, progress, rerouting, routeRevision, services, speedMs, stop, walking]);

  // Daha hızlı yol önerisi bir kez söylenir (öneri kartıyla birlikte).
  const fasterSaid = useRef(false);
  useEffect(() => {
    if (!fasterRoute) { fasterSaid.current = false; return; }
    if (!onRoute || fasterSaid.current || alertsOnly) return;
    const clip = navText('faster-route');
    if (play([clip], 'patient')) fasterSaid.current = true;
  }, [fasterRoute, onRoute, alertsOnly, play]);

  // An upcoming camera is not a measurement of the current road.
  const overSince = useRef<number | null>(null);
  useEffect(()=>{overSince.current=null;},[limit]);
  useEffect(() => {
    const kmh = (speedMs ?? 0) * 3.6;
    if (!onRoute || !driving || !limit || kmh <= limit + speedTolerance) { overSince.current = null; return; }
    const now = Date.now();
    if (overSince.current === null) { overSince.current = now; return; }
    if (now - overSince.current >= 2000 && now - lastSpeedAlert.current >= 25000
      && play(sayable(navText('speeding-limit', limit)) ? [navText('speeding-limit', limit)] : [navText('speeding')], false)) lastSpeedAlert.current = now;
  }, [onRoute, driving, limit, speedMs, fixAt, play, speedTolerance]);

  // The start prompt, first GPS fix and campaign can arrive in any order. Recheck when
  // speech finishes even if the vehicle is stationary. Nothing queues behind a maneuver.
  useEffect(()=>{
    const distance=progress?.toManeuver ?? 0;
    const nextKey=String((progress?.stepIndex ?? 0)+1)+':'+cue;
    const prepared=announcedSteps.current.has(nextKey+':prepare');
    const nextPrompt=!cue || cue==='continue' ? 0 : prepared ? directAt : mark;
    // Başlamış reklamın yalnız KALAN süresi sayılır (30 Aralık 2026): eskiden her saniye baştan sayılıyor, yaklaşan dönüşe
    // daha vakit varken reklam cümle ortasında kesiliyordu. Başlarken de dönüşe geniş pay bırakılır ki hiç kesilmesin.
    const length=3+(sponsor?.length ?? 0)/10;
    const seconds=sponsorAt.current ? Math.max(1,length-(Date.now()-sponsorAt.current)/1000) : length+5;
    const stationary=speedMs!=null && speedMs<0.5 && prepared;
    const hazard=(driving && camera && !announcedCameras.current.has(camera.key))
      || (report && report.distance<=1200 && !announcedReports.current.has(report.key))
      || (driving && limit && (speedMs??0)*3.6>limit+speedTolerance);
    if(!onRoute || alertsOnly || !sponsor || hazard || distance<=directAt
      || (!stationary && distance<=nextPrompt+speed*seconds)){
      stopSponsor();
      return;
    }
    if(speaking || sponsorPlayed.current || Date.now()>=sponsorUntil.current)return;
    // Bir önceki cümleyle arasında soluk: iki ses tek cümle gibi duyulmasın.
    const wait=SPONSOR_GAP_MS-(Date.now()-quietSince.current);
    const begin=()=>{play([sponsor],false,true,()=>{sponsorPlayed.current=true;sponsorAt.current=Date.now();});};
    if(wait<=0){begin();return;}
    const timer=setTimeout(begin,wait);
    return ()=>clearTimeout(timer);
  },[onRoute,alertsOnly,sponsor,speaking,progress,cue,mark,speed,voiceSpeed,directAt,
    driving,camera,report,limit,speedMs,play,stopSponsor,speedTolerance]);

  return { gpsLost, speaking, voiceError, replay: canReplay ? replay : undefined };
}
