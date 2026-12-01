import type { RouteStep } from '../../routing';

/*
 * Navigasyon ekranının küçük biçim yardımcıları (React'siz).
 */

/** "1:09 sa" / "23 dk": büyük sayı, altında küçük birim. */
export function durationParts(seconds: number) {
  const minutes = Math.max(0, Math.round(seconds / 60));
  if (minutes >= 60) return { value: Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2, '0'), unit: 'sa' };
  return { value: String(minutes), unit: 'dk' };
}

export function distanceParts(meters: number) {
  if (meters < 1000) return { value: String(Math.max(0, Math.round(meters / 10) * 10)), unit: 'm' };
  const km = meters / 1000;
  return { value: km < 10 ? km.toFixed(1).replace('.', ',') : String(Math.round(km)), unit: 'km' };
}

/** Saat:dakika (şu andan `seconds` sonra). */
export function clockAfter(seconds: number, from = Date.now()) {
  const at = new Date(from + Math.max(0, seconds) * 1000);
  return String(at.getHours()).padStart(2, '0') + ':' + String(at.getMinutes()).padStart(2, '0');
}

/**
 * Türkiye yol levhası rengi: otoyol (O-…) yeşil, devlet/Avrupa yolu (D-…, E-…) mavi, diğerleri sokak levhası.
 * OSM'de ad/ref birleşik gelebiliyor ("O-5", "Anadolu Otoyolu", "D550").
 */
export type RoadClass = 'motorway' | 'highway' | 'street';
export function roadClass(text?: string): RoadClass {
  if (!text) return 'street';
  if (/\bO-?\s?\d+|otoyol|otoban|çevre yolu/i.test(text)) return 'motorway';
  if (/\b[DE]-?\s?\d{2,3}\b|devlet yolu|karayolu|bulvar/i.test(text)) return 'highway';
  return 'street';
}

export const plateColors: Record<RoadClass, { background: string; text: string; border: string }> = {
  motorway: { background: '#0B7A3E', text: '#FFFFFF', border: '#FFFFFF' },
  highway: { background: '#1D4ED8', text: '#FFFFFF', border: '#FFFFFF' },
  street: { background: '#FFFFFF', text: '#14213D', border: '#14213D' },
};

/** Manevra açısı (derece; 0 = düz, eksi = sol). Kavşak çizimi için. */
export type Glyph =
  | { kind: 'turn'; angle: number; ghost?: number[] }
  | { kind: 'roundabout'; exit?: number }
  | { kind: 'icon'; icon: 'flag' | 'navigate' | 'return-down-back' | 'boat' | 'arrow-up' };

export function glyphFor(step?: RouteStep): Glyph {
  if (!step) return { kind: 'turn', angle: 0 };
  const cue = step.cue;
  switch (cue) {
    case 'left': case 'end-left': return { kind: 'turn', angle: -90, ghost: cue === 'left' ? [0] : [90] };
    case 'right': case 'end-right': return { kind: 'turn', angle: 90, ghost: cue === 'right' ? [0] : [-90] };
    case 'slight-left': return { kind: 'turn', angle: -42, ghost: [0] };
    case 'slight-right': return { kind: 'turn', angle: 42, ghost: [0] };
    case 'sharp-left': return { kind: 'turn', angle: -138, ghost: [0] };
    case 'sharp-right': return { kind: 'turn', angle: 138, ghost: [0] };
    case 'keep-left': case 'fork-left': return { kind: 'turn', angle: -28, ghost: [28] };
    case 'keep-right': case 'fork-right': return { kind: 'turn', angle: 28, ghost: [-28] };
    case 'ramp-left': case 'exit-left': return { kind: 'turn', angle: -38, ghost: [0] };
    case 'ramp-right': case 'exit-right': case 'exit': case 'ramp': return { kind: 'turn', angle: 38, ghost: [0] };
    case 'merge-left': return { kind: 'turn', angle: -16, ghost: [16] };
    case 'merge-right': case 'merge': return { kind: 'turn', angle: 16, ghost: [-16] };
    case 'continue': return { kind: 'turn', angle: 0 };
    case 'u-turn': return { kind: 'icon', icon: 'return-down-back' };
    case 'ferry': case 'ferry-exit': return { kind: 'icon', icon: 'boat' };
    case 'start': return { kind: 'icon', icon: 'navigate' };
    case 'arrival': case 'arrival-left': case 'arrival-right': case 'approach-arrival': case 'waypoint': return { kind: 'icon', icon: 'flag' };
    case 'roundabout': return { kind: 'roundabout', exit: step.exit ? Number.parseInt(step.exit, 10) || undefined : undefined };
    default:
      if (cue && cue.startsWith('roundabout-')) return { kind: 'roundabout', exit: Number(cue.slice(11)) };
  }
  // İpucu yoksa talimat metninden.
  const text = step.instruction.toLocaleLowerCase('tr-TR');
  if (/varış|ulaştın|hedef/.test(text)) return { kind: 'icon', icon: 'flag' };
  if (/u dönüşü|geri dön/.test(text)) return { kind: 'icon', icon: 'return-down-back' };
  if (/kavşak|döner/.test(text)) return { kind: 'roundabout' };
  if (/hafif.*sol/.test(text)) return { kind: 'turn', angle: -42, ghost: [0] };
  if (/hafif.*sağ/.test(text)) return { kind: 'turn', angle: 42, ghost: [0] };
  if (/sola|soldan|sol /.test(text)) return { kind: 'turn', angle: -90, ghost: [0] };
  if (/sağa|sağdan|sağ /.test(text)) return { kind: 'turn', angle: 90, ghost: [0] };
  return { kind: 'turn', angle: 0 };
}
