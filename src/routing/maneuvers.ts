export const navigationPhrases = {
  start: 'Rota hazır. İyi yolculuklar.',
  continue: 'Düz devam edin.',
  left: 'Sola dönün.',
  right: 'Sağa dönün.',
  'slight-left': 'Hafifçe sola dönün.',
  'slight-right': 'Hafifçe sağa dönün.',
  'sharp-left': 'Keskin sola dönün.',
  'sharp-right': 'Keskin sağa dönün.',
  'keep-left': 'Sol şeritte kalın.',
  'keep-right': 'Sağ şeritte kalın.',
  'u-turn': 'Güvenli olduğunda geri dönün.',
  merge: 'Ana yola katılın.',
  'exit-left': 'Soldaki çıkışı kullanın.',
  'exit-right': 'Sağdaki çıkışı kullanın.',
  exit: 'Çıkışı kullanın.',
  'roundabout-1': 'Dönel kavşakta birinci çıkışı kullanın.',
  'roundabout-2': 'Dönel kavşakta ikinci çıkışı kullanın.',
  'roundabout-3': 'Dönel kavşakta üçüncü çıkışı kullanın.',
  'roundabout-4': 'Dönel kavşakta dördüncü çıkışı kullanın.',
  reroute: 'Rota yeniden hesaplanıyor.',
  updated: 'Yeni rota hazır.',
  arrival: 'Varış noktanıza ulaştınız.',
  nearby: 'Biraz ileride.',
  'voice-on': 'Sesli yönlendirme açık.',
  waypoint: 'Ara durağa ulaştınız.',
  'approach-arrival': 'Varış noktanıza yaklaşıyorsunuz.',
  'fork-left': 'Yol ayrımında sol koldan ilerleyin.',
  'fork-right': 'Yol ayrımında sağ koldan ilerleyin.',
  'ramp-left': 'Soldaki bağlantı yoluna girin.',
  'ramp-right': 'Sağdaki bağlantı yoluna girin.',
  ramp: 'Bağlantı yoluna girin.',
  roundabout: 'Dönel kavşağa girin.',
  'roundabout-5': 'Dönel kavşakta beşinci çıkışı kullanın.',
  'roundabout-6': 'Dönel kavşakta altıncı çıkışı kullanın.',
  ferry: 'Feribota binin.',
  'ferry-exit': 'Feribottan çıkın.',
  'end-left': 'Yolun sonunda sola dönün.',
  'end-right': 'Yolun sonunda sağa dönün.',
  'gps-lost': 'Konum sinyali zayıf.',
  'gps-back': 'Konum sinyali geri geldi.',
  'arrival-left': 'Varış noktanız sol tarafta.',
  'arrival-right': 'Varış noktanız sağ tarafta.',
  'merge-left': 'Soldan ana yola katılın.',
  'merge-right': 'Sağdan ana yola katılın.',
} as const;

export type NavigationCue = keyof typeof navigationPhrases;

type Maneuver = { type?: string; modifier?: string; exit?: number };

const turns: Readonly<Partial<Record<string, NavigationCue>>> = {
  left: 'left',
  right: 'right',
  'slight left': 'slight-left',
  'slight right': 'slight-right',
  'sharp left': 'sharp-left',
  'sharp right': 'sharp-right',
  straight: 'continue',
  uturn: 'u-turn',
};

const roundaboutCues = [
  'roundabout', 'roundabout-1', 'roundabout-2', 'roundabout-3', 'roundabout-4', 'roundabout-5', 'roundabout-6',
] as const;

function roundaboutCue(exit?: number): NavigationCue {
  return roundaboutCues[exit ?? 0] ?? 'roundabout';
}

function directedCue(side: string | undefined, left: NavigationCue, right: NavigationCue, straight?: NavigationCue) {
  if (side?.endsWith('left')) return left;
  if (side?.endsWith('right')) return right;
  return straight;
}

export function osrmManeuverCue(maneuver: Maneuver | undefined, mode?: string, previousMode?: string): NavigationCue | undefined {
  if (!maneuver) return undefined;
  const { modifier, exit } = maneuver;
  switch (maneuver.type?.replaceAll('_', ' ')) {
    case 'depart': return undefined;
    case 'arrive': return directedCue(modifier, 'arrival-left', 'arrival-right', 'arrival');
    case 'roundabout':
    case 'rotary': return roundaboutCue(exit);
    case 'exit roundabout':
    case 'exit rotary': return 'exit';
    case 'fork': return directedCue(modifier, 'fork-left', 'fork-right', 'continue');
    case 'use lane': return directedCue(modifier, 'keep-left', 'keep-right', 'continue');
    case 'merge': return directedCue(modifier, 'merge-left', 'merge-right', 'merge');
    case 'ramp':
    case 'on ramp': return directedCue(modifier, 'ramp-left', 'ramp-right', 'ramp');
    case 'off ramp': return directedCue(modifier, 'exit-left', 'exit-right', 'exit');
    case 'end of road': return directedCue(modifier, 'end-left', 'end-right');
  }
  if (mode === 'ferry' && previousMode !== 'ferry') return 'ferry';
  if (previousMode === 'ferry' && mode && mode !== 'ferry' && !modifier?.includes('left') && !modifier?.includes('right')) return 'ferry-exit';
  return turns[modifier ?? ''];
}

// Valhalla DirectionsLeg.Maneuver.Type values from directions.proto.
const valhallaCues: Readonly<Partial<Record<number, NavigationCue>>> = {
  4: 'arrival', 5: 'arrival-right', 6: 'arrival-left', 7: 'continue', 8: 'continue',
  9: 'slight-right', 10: 'right', 11: 'sharp-right', 12: 'u-turn', 13: 'u-turn',
  14: 'sharp-left', 15: 'left', 16: 'slight-left', 17: 'ramp', 18: 'ramp-right',
  19: 'ramp-left', 20: 'exit-right', 21: 'exit-left', 22: 'continue',
  23: 'keep-right', 24: 'keep-left', 25: 'merge', 27: 'exit', 28: 'ferry',
  29: 'ferry-exit', 37: 'merge-right', 38: 'merge-left',
};

export function valhallaManeuverCue(type?: number, exit?: number): NavigationCue | undefined {
  return type === 26 ? roundaboutCue(exit) : valhallaCues[type ?? 0];
}

/**
 * Bu manevra için hangi tarafta kalınmalı? Otoyol çıkışı, yol ayrımı, şerit uyarısı ve rampada manevranın kendisi
 * söyler. Türkiye OSM verisinde şerit etiketi (turn:lanes) neredeyse yok (ölçüm 1 Aralık 2026: İzmir, Ankara
 * rotalarında 0, İstanbul köprü rotasında 83 kavşakta 5; Berlin'de 59'da 14) — şerit oku yoksa bu öneri gösterilir.
 */
export function keepSideOf(cue?: NavigationCue): 'left' | 'right' | undefined {
  if (cue === 'exit-left' || cue === 'fork-left' || cue === 'keep-left' || cue === 'ramp-left') return 'left';
  if (cue === 'exit-right' || cue === 'fork-right' || cue === 'keep-right' || cue === 'ramp-right') return 'right';
  return undefined;
}

export function isArrivalCue(cue?: NavigationCue) {
  return cue === 'arrival' || cue === 'arrival-left' || cue === 'arrival-right';
}
