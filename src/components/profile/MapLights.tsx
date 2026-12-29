import { memo, useMemo } from 'react';
import { Image, View } from 'react-native';
import { pin } from '../../appearance/darkColors';
import { PinnedStyles } from '../../appearance/pinned';
import { getPlaceCoordinates } from '../../data/places';
import type { Place } from '../../data/places';

/** `assets/intro/lights.webp` haritasının sınırları (batı, doğu, güney, kuzey) ve Mercator izdüşümü. */
const [west, east, south, north] = [25.35, 45.15, 35.55, 42.4];
const mercator = (latitude: number) => Math.log(Math.tan(Math.PI / 4 + latitude * Math.PI / 360));
const LIGHTS_RATIO = 1600 / 713;
export const lightsHeight = (width: number) => width / LIGHTS_RATIO;

/** Gezilen yerlerin haritadaki noktaları; ~25 km içindekiler tek ışık olur. */
function litPoints(places: readonly Place[]) {
  const cells = new Map<string, [number, number]>();
  for (const place of places) {
    const point = getPlaceCoordinates(place);
    if (!point || point.longitude < west || point.longitude > east || point.latitude < south || point.latitude > north) continue;
    const key = Math.round(point.latitude * 4) + ':' + Math.round(point.longitude * 4);
    if (!cells.has(key)) cells.set(key, [(point.longitude - west) / (east - west),
      (mercator(north) - mercator(point.latitude)) / (mercator(north) - mercator(south))]);
  }
  return [...cells.values()].slice(0, 160);
}

/** Gece Türkiye'si: gezdiğin yerler yanar. Profildeki harita kartı ve paylaşım görseli kullanır. */
export const MapLights = memo(function MapLights({ places, width, scale = 1, onReady }: {
  places: readonly Place[]; width: number; scale?: number; onReady?: () => void;
}) {
  const lights = useMemo(() => litPoints(places), [places]);
  const height = lightsHeight(width);
  return <View style={[styles.map, { width, height }]} pointerEvents="none" accessible={false}>
    <Image source={require('../../../assets/intro/lights.webp')} onLoadEnd={onReady} fadeDuration={0} resizeMode="stretch"
      style={[{ width, height }, lights.length ? styles.dimmed : null]} accessible={false} />
    {lights.map(([x, y], index) => <View key={index} style={[styles.halo, circle(20 * scale), { left: x * width - 10 * scale, top: y * height - 10 * scale }]}>
      <View style={[styles.glow, circle(11 * scale)]}><View style={[styles.core, circle(5 * scale)]} /></View>
    </View>)}
  </View>;
});
const circle = (size: number) => ({ width: size, height: size, borderRadius: size / 2 });

/** 81 çizgi, gezilen il kadarı yanar. */
export const ProvinceMeter = memo(function ProvinceMeter({ count, total, height = 14, on = pin('#FFC27A'), off = pin('#FFFFFF2E') }: {
  count: number; total: number; height?: number; on?: string; off?: string;
}) {
  return <View style={styles.meter} pointerEvents="none" accessible={false}>
    {Array.from({ length: total }, (_, index) => <View key={index} style={[styles.tick, { height, backgroundColor: index < count ? on : off }]} />)}
  </View>;
});

const styles = PinnedStyles.create({
  dimmed: { opacity: 0.66 },
  // Harita aynalanmaz: sağdan sola dillerde `left` sağ kenar sayılır, noktalar yanlış ile düşerdi.
  map: { direction: 'ltr' },
  halo: { position: 'absolute', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FF9F4A3D' },
  glow: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFB05C99' },
  core: { backgroundColor: '#FFF3DD' },
  meter: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  tick: { width: 2, borderRadius: 1 },
});
