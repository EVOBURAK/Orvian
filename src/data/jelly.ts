import type { AnimationObject } from 'lottie-react-native';
import type { JellyName } from './jellyNames';

export type { JellyName };

/*
 * Hareketli "jelly" ikonlar (30 Aralık 2026). Kaynak: madeofjelly (MIT, licenses/madeofjelly.txt); web paketi olduğu için
 * scripts/build-jelly-icons.mjs aynı hareketi Lottie'ye çevirir. Çizen: components/JellyIcon.tsx.
 */
type Keyframe = { t: number; s: unknown; i?: unknown; o?: unknown; h?: 1 };
const ready = new Map<JellyName, AnimationObject>();
const arrive = { x: [1], y: [1] };
const leave = { x: [0], y: [0] };

/** Dosyada yer tutmasın diye anahtar karelerin (hep doğrusal) geçiş eğrisi burada eklenir. */
function ease(node: unknown): void {
  if (Array.isArray(node)) { node.forEach(ease); return; }
  if (!node || typeof node !== 'object') return;
  const track = node as { a?: unknown; k?: unknown };
  if (track.a === 1 && Array.isArray(track.k)) {
    (track.k as Keyframe[]).forEach((key, index, all) => { if (index < all.length - 1 && !key.h) { key.i = arrive; key.o = leave; } });
    return;
  }
  Object.values(node).forEach(ease);
}

export function jellySource(name: JellyName): AnimationObject {
  let source = ready.get(name);
  if (!source) {
    source = JSON.parse((require('../../assets/animations/jelly.json') as Record<JellyName, string>)[name]) as AnimationObject;
    ease(source.layers);
    ready.set(name, source);
  }
  return source;
}
