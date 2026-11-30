import type { NavigationCue } from '../services/navigationManeuvers';
import type { DrivingAdvisoryKey } from '../services/drivingAdvisories';

export const NAVIGATION_VOICE_NAME = 'Esin';
export const NAVIGATION_EFFECTS_KEY = 'nav.effects';
export const NAVIGATION_VOICE_SPEED_KEY = 'nav.voiceSpeed';
export const DEFAULT_NAVIGATION_VOICE_SPEED = '0.8';
export type NavigationVoiceSpeed = '0.7' | '0.8';

export const navigationClips: Record<NavigationCue | 'service-fuel' | 'service-ev' | 'service-rest', number> = {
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

export const navigationDetailsClips: Record<DrivingAdvisoryKey | DistanceVoiceCue | ContinueVoiceCue, number> = {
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

export const navigationEffects = {
  start: require('../../assets/navigation/effects/start.mp3') as number,
  reroute: require('../../assets/navigation/effects/reroute.mp3') as number,
  arrival: require('../../assets/navigation/effects/arrival.mp3') as number,
};
