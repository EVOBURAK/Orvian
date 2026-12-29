import { memo, useMemo } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import type { GestureResponderEvent, ImageStyle } from 'react-native';
import { dual } from '../../appearance/darkColors';
import { provincePlateAt } from '../../data/provinceLocation';
import { provinceArt, PROVINCE_MAP_RATIO, provinceMapBounds, turkeyMap } from '../../data/provinceMap';
import { Pressable } from '../Pressable';

const mercator = (latitude: number) => Math.log(Math.tan(Math.PI / 4 + latitude * Math.PI / 360));
const { west, east, south, north } = provinceMapBounds;
const [low, high] = [mercator(south), mercator(north)];
export const provinceMapHeight = (width: number) => width / PROVINCE_MAP_RATIO;

/** Haritada dokunulan nokta hangi ilde? Denize dokunulduysa parmağın dibindeki (en çok ~40 km) ilin ortası. */
function plateAt(x: number, y: number) {
  const point = { longitude: west + x * (east - west), latitude: Math.atan(Math.sinh(high - y * (high - low))) * 180 / Math.PI };
  const inside = provincePlateAt(point);
  if (inside) return inside;
  let best = 0, nearest = 0.035;
  for (const [plate, { center }] of Object.entries(provinceArt)) {
    const away = Math.hypot(center[0] - x, (center[1] - y) / PROVINCE_MAP_RATIO);
    if (away < nearest) { nearest = away; best = Number(plate); }
  }
  return best || undefined;
}

export type MapInk = { locked: string; open: string; selected: string };
/** Sayfa üstündeki harita (iki tema); pasaport ve paylaşım görseli kendi mürekkebini verir. */
export const mapInk: MapInk = { locked: dual('#DDD5F0', '#352A54'), open: dual('#7149CD', '#A585FF'), selected: dual('#EE7623', '#FF9A4D') };

/**
 * 81 ilin haritası (29 Aralık 2026). Kilitli iller tek siluet, açılan her il üstüne kendi renginde konur
 * (`scripts/build-passport-art.py`). `onSelect` verilirse illere dokunulur.
 */
export const ProvinceMap = memo(function ProvinceMap({ open, width, selected, ink = mapInk, layers, onSelect, onReady }: {
  /** İkinci ve üçüncü renkteki iller (il kapışması). */ layers?: readonly { plates: readonly number[]; color: string }[];
  open: readonly number[]; width: number; selected?: number; ink?: MapInk; onSelect?: (plate: number) => void; onReady?: () => void;
}) {
  const height = provinceMapHeight(width);
  const plates = useMemo(() => [...new Set(open)].filter((plate) => provinceArt[plate] && plate !== selected), [open, selected]);
  const layer = (plate: number, color: string) => {
    const { source, box } = provinceArt[plate];
    const place: ImageStyle = { position: 'absolute', left: box[0] * width, top: box[1] * height, width: box[2] * width, height: box[3] * height, tintColor: color };
    return <Image key={plate} source={source} style={place} resizeMode="stretch" fadeDuration={0} accessible={false} />;
  };
  const content = <>
    <Image source={turkeyMap} style={{ width, height, tintColor: ink.locked }} resizeMode="stretch" fadeDuration={0} onLoadEnd={onReady} accessible={false} />
    {plates.map((plate) => layer(plate, ink.open))}
    {layers?.map(({ plates: group, color }) => group.map((plate) => provinceArt[plate] && plate !== selected ? layer(plate, color) : null))}
    {selected && provinceArt[selected] ? layer(selected, ink.selected) : null}
  </>;
  if (!onSelect) return <View style={[styles.map, { width, height }]} pointerEvents="none" accessible={false}>{content}</View>;
  return <Pressable accessible={false} style={[styles.map, { width, height }]} onPress={(event: GestureResponderEvent) => {
    const plate = plateAt(event.nativeEvent.locationX / width, event.nativeEvent.locationY / height);
    if (plate) onSelect(plate);
  }}><View pointerEvents="none">{content}</View></Pressable>;
});

/** Tek ilin silueti, verilen kutuya sığar. */
export const ProvinceShape = memo(function ProvinceShape({ plate, size, color }: { plate: number; size: number; color: string }) {
  const art = provinceArt[plate];
  if (!art) return null;
  const width = art.ratio >= 1 ? size : size * art.ratio;
  return <View style={[styles.shape, { width: size, height: size }]} pointerEvents="none">
    <Image source={art.source} style={{ width, height: width / art.ratio, tintColor: color }} resizeMode="stretch" fadeDuration={0} accessible={false} />
  </View>;
});

const styles = StyleSheet.create({
  // Harita aynalanmaz: sağdan sola dillerde `left` sağ kenar sayılır, iller yanlış yere düşerdi.
  map: { direction: 'ltr' },
  shape: { alignItems: 'center', justifyContent: 'center' },
});
