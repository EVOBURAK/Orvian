import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { TravelPanel, travel } from '../components/TravelUI';
import type { IconName } from '../icons';
import { useDiscovery } from '../context/DiscoveryContext';
import { getLastLocation, getLocationInTurkey, isFresh } from '../services/currentLocation';
import type { GeoPoint } from '../services/geocoding';
import { requestJson } from '../services/request';
import { radius, spacing } from '../theme';
import { Stat, ToolChoice, toolStyles } from './ui';

import { t, tType, tx } from '../i18n';
import { clock } from '../i18n/dates';
import { formatDuration } from '../i18n/routeUnits';
/**
 * Araçlar için konum: taze canlı konum, yoksa seçili bölgenin noktası.
 * `forPlaces`: yer öneren araçlar Türkiye'den uzaktaki konumu yok sayar (yerler yalnız Türkiye'de, liste boş kalıyordu).
 */
export function useHerePoint(forPlaces = false): { point: GeoPoint; live: boolean; label: string } {
  const { regionPoint, region } = useDiscovery();
  const fix = forPlaces ? getLocationInTurkey() : getLastLocation();
  return isFresh(fix, 30 * 60 * 1000) ? { point: fix, live: true, label: 'Bulunduğun yer' } : { point: regionPoint, live: false, label: region };
}

/* ───────── Güneş konumu (SunCalc algoritmasının sade uyarlaması, çevrimdışı) ───────── */
const rad = Math.PI / 180;
const dayMs = 86_400_000;
const J1970 = 2440588;
const J2000 = 2451545;
const e = rad * 23.4397;
const toDays = (date: Date) => date.valueOf() / dayMs - 0.5 + J1970 - J2000;
const fromJulian = (j: number) => new Date((j + 0.5 - J1970) * dayMs);
const meanAnomaly = (d: number) => rad * (357.5291 + 0.98560028 * d);
const eclipticLongitude = (M: number) => M + rad * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)) + rad * 102.9372 + Math.PI;
const declination = (l: number) => Math.asin(Math.sin(e) * Math.sin(l));
const J0 = 0.0009;

export function sunTimes(date: Date, { latitude, longitude }: GeoPoint) {
  const lw = rad * -longitude;
  const phi = rad * latitude;
  const d = toDays(date);
  const n = Math.round(d - J0 - lw / (2 * Math.PI));
  const ds = J0 + lw / (2 * Math.PI) + n;
  const M = meanAnomaly(ds);
  const L = eclipticLongitude(M);
  const dec = declination(L);
  const transit = (x: number) => J2000 + x + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);
  const noon = transit(ds);
  const at = (degrees: number) => {
    const w = Math.acos((Math.sin(degrees * rad) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec)));
    if (!Number.isFinite(w)) return { rise: undefined, set: undefined };
    const set = transit(J0 + (w + lw) / (2 * Math.PI) + n);
    return { rise: fromJulian(noon - (set - noon)), set: fromJulian(set) };
  };
  const sun = at(-0.833);
  const civil = at(-6);
  const blueEdge = at(-4);
  const golden = at(6);
  return {
    noon: fromJulian(noon),
    sunrise: sun.rise, sunset: sun.set,
    morningBlue: [civil.rise, blueEdge.rise] as const,
    morningGolden: [blueEdge.rise, golden.rise] as const,
    eveningGolden: [golden.set, blueEdge.set] as const,
    eveningBlue: [blueEdge.set, civil.set] as const,
  };
}

const hm = (date?: Date) => (date ? clock(date) : '—');
const span = (range: readonly [Date | undefined, Date | undefined]) => hm(range[0]) + ' – ' + hm(range[1]);

/* 5 ─ Altın saat ve gün ışığı */
export function GoldenHourTool() {
  const here = useHerePoint();
  const [offset, setOffset] = useState(0);
  const day = useMemo(() => { const value = new Date(); value.setDate(value.getDate() + offset); value.setHours(12, 0, 0, 0); return value; }, [offset]);
  const times = useMemo(() => sunTimes(day, here.point), [day, here.point]);
  const length = times.sunrise && times.sunset ? (times.sunset.getTime() - times.sunrise.getTime()) / 3_600_000 : 0;
  const now = Date.now();
  const nextGolden = [times.morningGolden, times.eveningGolden].find(([start, end]) => start && end && end.getTime() > now);
  const rows: Array<{ icon: IconName; label: string; value: string; hint: string }> = [
    { icon: 'moon-outline', label: 'Sabah mavi saati', value: span(times.morningBlue), hint: 'Şehir ışıkları ve gökyüzü dengede' },
    { icon: 'sunny-outline', label: 'Sabah altın saati', value: span(times.morningGolden), hint: 'Yumuşak, sıcak ve uzun gölgeler' },
    { icon: 'partly-sunny-outline', label: 'Öğle (güneş en tepede)', value: hm(times.noon), hint: 'Sert ışık; iç mekânlar ve müzeler için iyi' },
    { icon: 'sunny', label: 'Akşam altın saati', value: span(times.eveningGolden), hint: 'Manzara ve portre için en güzel ışık' },
    { icon: 'moon', label: 'Akşam mavi saati', value: span(times.eveningBlue), hint: 'Silüetler ve şehir manzarası' },
  ];
  return <View style={toolStyles.stack}>
    <View style={toolStyles.chips}>
      {['Bugün', 'Yarın', '+2 gün'].map((label, index) => <ToolChoice key={label} label={label} selected={offset === index} onPress={() => setOffset(index)} />)}
    </View>
    <View style={toolStyles.statRow}>
      <Stat label={t('Gün doğumu')} value={hm(times.sunrise)} />
      <Stat label={t('Gün batımı')} value={hm(times.sunset)} accent />
      <Stat label={t('Gün ışığı')} value={length ? formatDuration(length * 3600) : '—'} />
    </View>
    {offset === 0 && nextGolden ? <TravelPanel style={[toolStyles.card, styles.highlight]}>
      <Ionicons name="camera-outline" size={20} color={travel.ink} />
      <Text style={[toolStyles.itemTitle, toolStyles.flex]}>{t('Sıradaki altın saat {time}', { time: span(nextGolden) })}</Text>
    </TravelPanel> : null}
    {rows.map((row) => <View key={row.label} style={styles.lightRow}>
      <View style={styles.lightIcon}><Ionicons name={row.icon} size={18} color={travel.ink} /></View>
      <View style={toolStyles.flex}><Text style={toolStyles.itemTitle}>{tx(row.label)}</Text><Text style={toolStyles.muted}>{tx(row.hint)}</Text></View>
      <Text style={styles.lightValue}>{tx(row.value)}</Text>
    </View>)}
    <Text style={toolStyles.muted}>{t('{place} için hesaplandı · Yerel saat · Telefonda hesaplanır, internet gerekmez.', { place: tx(here.label) })}</Text>
  </View>;
}

/* 6 ─ Hava kalitesi ve UV */
type Air = { aqi?: number; pm25?: number; pm10?: number; uv?: number; uvMax?: number };
const aqiScale = [
  { max: 20, label: 'İyi', color: '#16A34A', advice: 'Açık havada yürüyüş için harika.' },
  { max: 40, label: 'Makul', color: '#65A30D', advice: 'Çoğu kişi için sorun yok.' },
  { max: 60, label: 'Orta', color: '#CA8A04', advice: 'Hassas kişiler uzun ve yorucu dış etkinlikleri azaltabilir.' },
  { max: 80, label: 'Kötü', color: '#EA580C', advice: 'Uzun süre dışarıda yorucu etkinlikten kaçın.' },
  { max: 100, label: 'Çok kötü', color: '#DC2626', advice: 'Dış etkinlikleri kısa tut.' },
  { max: Infinity, label: 'Aşırı kötü', color: '#7F1D1D', advice: 'Mümkünse kapalı mekânları tercih et.' },
];
const uvScale = (uv: number) => uv < 3 ? { label: 'Düşük', color: '#16A34A', advice: 'Koruma çoğunlukla gerekmez.' }
  : uv < 6 ? { label: 'Orta', color: '#CA8A04', advice: 'Öğle saatlerinde şapka ve güneş kremi.' }
    : uv < 8 ? { label: 'Yüksek', color: '#EA580C', advice: '11:00–16:00 arası gölgeyi tercih et, krem tazele.' }
      : uv < 11 ? { label: 'Çok yüksek', color: '#DC2626', advice: 'Öğle güneşinden kaçın; gözlük, şapka, SPF 50.' }
        : { label: 'Aşırı', color: '#7C3AED', advice: 'Açık alanda kalma süresini en aza indir.' };

export function AirQualityTool() {
  const here = useHerePoint();
  const [air, setAir] = useState<Air | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  useEffect(() => {
    const controller = new AbortController();
    const url = 'https://air-quality-api.open-meteo.com/v1/air-quality?latitude=' + here.point.latitude.toFixed(3) + '&longitude=' + here.point.longitude.toFixed(3)
      + '&current=european_aqi,pm10,pm2_5,uv_index&hourly=uv_index&forecast_days=1&timezone=auto';
    requestJson<{ current?: { european_aqi?: number; pm10?: number; pm2_5?: number; uv_index?: number }; hourly?: { uv_index?: number[] } }>(url, { signal: controller.signal }, 10_000)
      .then((body) => {
        setAir({ aqi: body.current?.european_aqi, pm25: body.current?.pm2_5, pm10: body.current?.pm10, uv: body.current?.uv_index, uvMax: Math.max(0, ...(body.hourly?.uv_index ?? []).filter((value) => Number.isFinite(value))) });
        setState('ready');
      })
      .catch(() => { if (!controller.signal.aborted) setState('error'); });
    return () => controller.abort();
  }, [here.point.latitude, here.point.longitude]);

  if (state === 'loading') return <ActivityIndicator style={styles.spaced} color={travel.ink} />;
  if (state === 'error' || !air) return <Text style={toolStyles.muted}>{t('Hava kalitesi alınamadı. İnternet bağlantını kontrol et.')}</Text>;
  const level = aqiScale.find((item) => (air.aqi ?? 0) <= item.max)!;
  const uv = uvScale(air.uvMax ?? air.uv ?? 0);
  return <View style={toolStyles.stack}>
    <TravelPanel style={toolStyles.card}>
      <Text style={toolStyles.eyebrow}>{t('HAVA KALİTESİ · AVRUPA ENDEKSİ')}</Text>
      <View style={toolStyles.row}>
        <Text style={[styles.gauge, { color: level.color }]}>{Math.round(air.aqi ?? 0)}</Text>
        <View style={toolStyles.flex}><Text style={[styles.level, { color: level.color }]}>{tx(level.label)}</Text><Text style={toolStyles.muted}>{tx(level.advice)}</Text></View>
      </View>
      <View style={styles.scale}>{aqiScale.slice(0, 5).map((item) => <View key={item.label} style={[styles.scaleStep, { backgroundColor: item.color, opacity: item === level ? 1 : 0.28 }]} />)}</View>
    </TravelPanel>
    <TravelPanel style={toolStyles.card}>
      <Text style={toolStyles.eyebrow}>{t('UV İNDEKSİ · BUGÜNÜN EN YÜKSEĞİ')}</Text>
      <View style={toolStyles.row}>
        <Text style={[styles.gauge, { color: uv.color }]}>{(air.uvMax ?? air.uv ?? 0).toFixed(1)}</Text>
        <View style={toolStyles.flex}><Text style={[styles.level, { color: uv.color }]}>{tType(uv.label)}</Text><Text style={toolStyles.muted}>{tx(uv.advice)}</Text></View>
      </View>
      <Text style={toolStyles.muted}>{t('Şu an: {n}', { n: (air.uv ?? 0).toFixed(1) })}</Text>
    </TravelPanel>
    <View style={toolStyles.statRow}>
      <Stat label={t('PM2,5 (µg/m³)')} value={air.pm25 !== undefined ? air.pm25.toFixed(0) : '—'} />
      <Stat label={t('PM10 (µg/m³)')} value={air.pm10 !== undefined ? air.pm10.toFixed(0) : '—'} />
    </View>
    <Text style={toolStyles.muted}>{tx(here.label)} · {t('Veri: Open-Meteo (Copernicus CAMS modeli). Model tahminidir, yerel ölçümden farklı olabilir.')}</Text>
  </View>;
}

const styles = StyleSheet.create({
  spaced: { marginTop: spacing.lg },
  highlight: { flexDirection: 'row', alignItems: 'center' },
  lightRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xs },
  lightIcon: { backgroundColor: travel.subtle, width: 36, height: 36, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  lightValue: { fontSize: 14, fontWeight: '700', color: travel.ink, fontVariant: ['tabular-nums'] },
  gauge: { fontSize: 48, fontWeight: '800', letterSpacing: -1.5, minWidth: 86, fontVariant: ['tabular-nums'] },
  level: { fontSize: 20, fontWeight: '800' },
  scale: { flexDirection: 'row', gap: 4 },
  scaleStep: { flex: 1, height: 8, borderRadius: 4 },
});
