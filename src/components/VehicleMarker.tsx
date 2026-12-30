import { memo, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, Platform, StyleSheet, View } from 'react-native';
import type { ViewStyle } from 'react-native';
import { AdaptiveMarker as Marker, useVeyoraMapRenderer } from './OpenMapSurface';
import { vehicleLights, vehicleMarkerProjection, vehicleSprites, type VehicleKind } from '../data/vehicleSprites';
import { carColors, type Car } from '../services/garage';
import { CarArt } from './garage/CarArt';
import { bodyOf } from '../data/carModels';
import type { GeoPoint } from '../services/geocoding';
import { colors } from '../theme';
import { t } from '../i18n';

/**
 * Haritadaki "ben" işareti.
 *  - Üstten görünen araç, bisikletli, yaya ve patika modelleri gidiş yönüne döner.
 *  - Gece sürüşünde farlar, diğer modlarda yön ışığı modelle birlikte döner.
 *  - Animasyon: GPS ölçümleri arasında işaret yolda kayarak ilerler ve en kısa yönden döner.
 *    Orvian haritası ara kareleri WebView içinde çizer. Yerel iOS haritasında atan bir konum halkası vardır.
 */
export type { VehicleKind } from '../data/vehicleSprites';

const webSprites = { car: 'vehicleCar', bike: 'vehicleBike', walk: 'vehicleWalk', hike: 'vehicleHike' } as const;

function norm(angle: number) { return ((angle % 360) + 360) % 360; }
function shortest(delta: number) { return ((delta + 540) % 360) - 180; }
function metersBetween(a: GeoPoint, b: GeoPoint) {
  const dLat = (b.latitude - a.latitude) * 111_320;
  const dLon = (b.longitude - a.longitude) * 111_320 * Math.cos((a.latitude * Math.PI) / 180);
  return Math.sqrt(dLat * dLat + dLon * dLon);
}

/** Konum ve yönü bir sonraki ölçüme kadar akıcı biçimde taşır. */
function useGlide(point: GeoPoint, heading: number, enabled: boolean) {
  const [shown, setShown] = useState({ point, heading });
  const current = useRef(shown);
  const pose = enabled ? shown : { point, heading };
  current.current = pose;
  const lastFix = useRef(Date.now());
  const frame = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const now = Date.now();
    const gap = now - lastFix.current;
    lastFix.current = now;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    const from = current.current;
    const turn = shortest(heading - from.heading);
    // Çok büyük sıçrama (yeniden konumlama) ya da animasyon kapalıysa doğrudan yerleştir.
    if (metersBetween(from.point, point) > 400) {
      setShown({ point, heading });
      return;
    }
    // Hareket bir önceki ölçüm aralığı kadar sürer: araç durmadan, sabit hızda akar.
    const duration = Math.max(250, Math.min(1_200, gap));
    const start = now;
    let lastPaint = 0;
    const tick = () => {
      const t = Math.min(1, (Date.now() - start) / duration);
      // ~15 kare/sn: her kare bir React çizimi + harita işareti güncellemesi; telefonda ölçülen navigasyon yükünün çoğu buydu.
      if (t >= 1 || Date.now() - lastPaint >= 66) {
        lastPaint = Date.now();
        const ease = 1 - (1 - t) * (1 - t); // dönüşte yumuşak bitiş
        setShown({
          point: {
            latitude: from.point.latitude + (point.latitude - from.point.latitude) * t,
            longitude: from.point.longitude + (point.longitude - from.point.longitude) * t,
          },
          heading: norm(from.heading + turn * ease),
        });
      }
      frame.current = t < 1 ? requestAnimationFrame(tick) : null;
    };
    frame.current = requestAnimationFrame(tick);
    return () => { if (frame.current !== null) cancelAnimationFrame(frame.current); };
  }, [point.latitude, point.longitude, heading, enabled]);

  return pose;
}

/** iOS: konumun altında yavaşça atan halka. */
function Pulse() {
  const value = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(value, { toValue: 1, duration: 1_800, easing: Easing.out(Easing.quad), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [value]);
  return <Animated.View pointerEvents="none" style={[styles.pulse, {
    opacity: value.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0] }),
    transform: [{ scale: value.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1.9] }) }],
  }]} />;
}

export const VehicleMarker = memo(function VehicleMarker({ point, heading, mapHeading, mapPitch = 0, kind, car, night = false, smooth = true, rail = false }: {
  point: GeoPoint;
  /** Gidiş yönü (derece, kuzeyden saat yönünde). */
  heading: number;
  /** Kameranın yönü: işaret ekrana göre çizildiği için fark kadar döner. */
  mapHeading: number;
  mapPitch?: number;
  kind: VehicleKind;
  /** Garajdaki araç: gövdesi ve rengiyle çizilir (yalnız araçta). */
  car?: Car;
  /** Gece navigasyonu: farlar yanar. */
  night?: boolean;
  /** Akıcı hareket (OpenStreetMap web haritasında kapalı: her karede web görünümü güncellenmesin). */
  smooth?: boolean;
  /** Navigasyonda rotadayken: işaret GPS noktaları arasında düz gitmez, çizilen rotanın üstünde kayar. */
  rail?: boolean;
}) {
  const inWeb = useVeyoraMapRenderer();
  const glideInMap = inWeb && smooth;
  const shown = useGlide(point, heading, smooth && !glideInMap);
  const rotation = norm(shown.heading - (glideInMap ? 0 : mapHeading));
  const tilt = 14 + Math.round(Math.max(0, Math.min(60, mapPitch)) * 0.28);
  const rotated = { transform: [{ rotate: rotation + 'deg' }] };
  const groundTransform: NonNullable<ViewStyle['transform']> = [
    { perspective: vehicleMarkerProjection.perspective },
    { rotateX: tilt + 'deg' },
  ];
  const bodyTransform = [{ translateY: -vehicleMarkerProjection.lift }, ...groundTransform];
  const body = car?.body ?? bodyOf(car?.brand, car?.model);
  const paint = carColors[car?.color ?? 'mavi'].paint;
  const light = kind !== 'car' ? 'beam' : night ? 'headlights' : undefined;
  return <Marker coordinate={shown.point} webGlyph="▲" webColor={colors.greenDark} anchor={{ x: 0.5, y: 0.5 }} zIndex={60} tracksViewChanges tappable={false}
    artwork={{ name: kind === 'car' && inWeb ? `car:${body}:${paint}` : webSprites[kind], size: 60, rotation, light, tilt, glide: glideInMap || undefined,
      rail: glideInMap && rail ? kind === 'car' || kind === 'bike' ? 2 : 1 : undefined }}
    accessibilityLabel={kind === 'car' ? t('Aracın') : t('Konumun')}>
    <View pointerEvents="none" style={styles.box}>
      {Platform.OS === 'ios' && smooth ? <Pulse /> : null}
      <View style={[styles.plane, { transform: groundTransform }]}>
        <View style={[styles.shadow, rotated]}><View style={styles.shadowCore} /></View>
        {light ? <Image source={vehicleLights[light]} style={[styles.full, rotated]} fadeDuration={0} /> : null}
      </View>
      <View style={[styles.plane, { transform: bodyTransform }]}>
        {kind === 'car' ? <CarArt body={body} color={paint} size={60} style={[styles.full, rotated]} />
          : <Image source={vehicleSprites[kind]} style={[styles.full, rotated]} fadeDuration={0} />}
      </View>
    </View>
  </Marker>;
});

const styles = StyleSheet.create({
  box: { width: 72, height: 72, alignItems: 'center', justifyContent: 'center' },
  plane: { position: 'absolute', width: 60, height: 60, alignItems: 'center', justifyContent: 'center' },
  full: { position: 'absolute', width: 60, height: 60 },
  shadow: { position: 'absolute', width: 32, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: '#14223F25' },
  shadowCore: { width: 23, height: 33, borderRadius: 17, backgroundColor: '#0B172D32' },
  pulse: { position: 'absolute', width: 40, height: 40, borderRadius: 20, backgroundColor: '#5A3C8D' },
});
