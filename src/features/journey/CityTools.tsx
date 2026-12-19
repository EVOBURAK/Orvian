import { useEffect, useRef, useState } from 'react';
import { Alert, Text } from 'react-native';
import { WebView } from 'react-native-webview';
import { useDiscovery } from '../../context/DiscoveryContext';
import { provinces } from '../../data/provinces';
import { places, type Place } from '../../data/places';
import { cityForPlace } from '../../data/cityBadges';
import { offlinePlacesForMap } from '../../data/turkeyPlaces';
import { overpassQuery } from '../../services/osmPlaces';
import { planDay, type PlanMode, type PlanInterest } from '../../services/dayPlanner';
import { calculateRoutes } from '../../services/routing';
import { api } from '../../services/social/api';
import { useStored } from '../storage';
import { regionalFoods } from '../guide';
import { Button, Copy, Field, Panel, Tabs, styles } from './UI';
import type { GeoPoint } from '../../services/geocoding';

type Pack = {
  at: number;
  places: Place[];
  stops: Place[];
  map: string;
  km: number;
  minutes: number;
  guide: string[];
  mode: PlanMode;
};
function draw(points: GeoPoint[], line: GeoPoint[], roads: GeoPoint[][]) {
  const drawn = [...points, ...line];
  const lng = drawn.map((p) => p.longitude),
    lat = drawn.map((p) => p.latitude);
  const west = Math.min(...lng),
    east = Math.max(...lng),
    north = Math.max(...lat),
    south = Math.min(...lat);
  const scale = Math.min(710 / Math.max(0.003, east - west), 500 / Math.max(0.003, (north - south) * 1.28));
  const pos = (p: GeoPoint) => [
    Math.round(400 + scale * (p.longitude - (west + east) / 2)),
    Math.round(300 + scale * 1.28 * ((south + north) / 2 - p.latitude)),
  ];
  const xy = (p: GeoPoint) => pos(p).join(',');
  const pins: number[][] = [];
  const pin = (p: GeoPoint, i: number) => {
    const [x, y] = pos(p);
    let [a, b] = [x, y];
    for (let j = 1; j <= 48 && pins.some(([u, v]) => Math.hypot(a - u, b - v) < 52); j++) {
      a = Math.max(26, Math.min(774, Math.round(x + Math.cos(j * 2.4) * 12 * Math.sqrt(j))));
      b = Math.max(26, Math.min(574, Math.round(y + Math.sin(j * 2.4) * 12 * Math.sqrt(j))));
    }
    pins.push([a, b]);
    return (
      '<line x1="' +
      x +
      '" y1="' +
      y +
      '" x2="' +
      a +
      '" y2="' +
      b +
      '" stroke="#3B2759" stroke-width="3"/><g transform="translate(' +
      a +
      ',' +
      b +
      ')"><circle r="23" fill="' +
      (i === 0 ? '#166B57' : '#352456') +
      '" stroke="white" stroke-width="3"/><text y="9" fill="white" font-size="26" font-family="sans-serif" text-anchor="middle">' +
      (i + 1) +
      '</text></g>'
    );
  };
  const poly = (ps: GeoPoint[], color: string, w: number) =>
    '<polyline fill="none" stroke="' +
    color +
    '" stroke-width="' +
    w +
    '" stroke-linejoin="round" points="' +
    ps.map(xy).join(' ') +
    '"/>';
  return (
    '<body style="margin:0"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" width="100%" height="100%" style="background:#F1EDF9">' +
    roads.map((r) => poly(r, '#D6CFE3', 4)).join('') +
    poly(line, '#5A34BE', 7) +
    points.map(pin).join('') +
    '</svg>'
  );
}
export function CityTools({ city, owner, offline }: { city: string; owner: string; offline: boolean }) {
  const { createTrip, updateTrip, registerPlaces } = useDiscovery();
  const province = provinces.find((p) => p.name === city)!;
  const [saved, save, loaded] = useStored<Pack | null>('journey.pack.' + owner + '.' + province.plate, null);
  const [draft, set] = useState<Pack>();
  const [mode, choose] = useState<PlanMode>('Yaya'),
    [interest, pick] = useState<PlanInterest>('Karışık');
  const [msg, status] = useState(''),
    [search, query] = useState(''),
    [prompt, ask] = useState(''),
    [busy, waiting] = useState(false);
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => running.current?.abort(), []);
  async function generate() {
    if (running.current) return;
    const c = new AbortController(),
      { signal } = c;
    running.current = c;
    waiting(true);
    status('Şehir rehberi hazırlanıyor…');
    const point = province.point;
    try {
      const list = await offlinePlacesForMap(
        { ...point, longitudeDelta: 0.72, latitudeDelta: 0.58 },
        city,
        signal,
        380,
      );
      if (signal.aborted) return;
      const pool = Array.from(
        new Map(
          [...places.filter((p) => p.region === city), ...list]
            .filter((p) => cityForPlace(p)?.plate === province.plate)
            .map((p) => [p.id, p]),
        ).values(),
      );
      const plan = planDay(point, pool, { mode, interest, hours: 6, maxStops: 6 });
      if (!plan.stops.length) throw Error('Bu tercihlerle durak bulunamadı. Araç veya Karışık seçeneğini dene.');
      const stops = plan.stops.map((s) => s.place);
      const points = [point, ...plan.stops.map((s) => s.point)];
      status('Yol ve harita verileri alınıyor…');
      const [routes, ways] = await Promise.all([
        calculateRoutes(points, mode, false, signal, { alternatives: false }).catch(() => []),
        overpassQuery(
          '[out:json][timeout:18];way(around:6500,' +
            point.latitude +
            ',' +
            point.longitude +
            ')["highway"~"^(primary|secondary|tertiary|trunk|motorway)$"];out geom 500;',
          signal,
          offline ? 16000 : 4500,
        ).catch(() => null),
      ]);
      if (signal.aborted) return;
      const roads = (ways?.elements ?? [])
        .map((e) => (e.geometry ?? []).flatMap((p) => (p ? [{ latitude: p.lat, longitude: p.lon }] : [])))
        .filter((r) => r.length > 1);
      const route = routes[0];
      if (offline && !route)
        throw Error('Yol verisi eksik. Bağlantını kontrol edip tekrar dene. Varsa eski paket korundu.');
      const guide: string[] = [];
      if (!roads.length) guide.push('Cadde katmanı alınamadı. Duraklar ve güzergâh şeması gösteriliyor.');
      if (!route) guide.push('Yol servisine ulaşılamadı. Mesafe ve süre tahminidir.');
      if (!offline && prompt.trim()) {
        try {
          const response = await api<{ text: string }>('/v1/journey/planner', {
            method: 'POST',
            signal,
            body: { city, request: prompt, stops: stops.map((s) => s.name) },
            timeoutMs: 22000,
          });
          guide.push(response.text);
        } catch {
          guide.push('Yapay zekâ servisi kullanılamadı. Aşağıdaki plan cihazda hesaplandı.');
        }
      }
      if (signal.aborted) return;
      const data = {
        at: Date.now(),
        mode,
        places: pool.slice(0, 180),
        stops,
        guide,
        map: draw(points, route?.coordinates ?? points, roads),
        km: route ? route.distanceMeters / 1000 : plan.totalKm,
        minutes: route ? Math.round(route.durationSeconds / 60) + plan.stops.reduce((sum, stop) => sum + stop.visitMin, 0) : plan.totalMin,
      };
      if (offline) save(data);
      else set(data);
      status(offline ? 'Paket bu cihazda kullanılabilir.' : '');
    } catch (e) {
      if (!signal.aborted) status(e instanceof Error ? e.message : 'Paket oluşturulamadı.');
    } finally {
      if (running.current === c) {
        running.current = null;
        waiting(false);
      }
    }
  }
  const data = offline ? saved : draft;
  function planTrip() {
    if (!data) return;
    registerPlaces(data.stops);
    const today = new Date();
    const id = createTrip({
      title: city + ' keşfi',
      destination: city,
      destinationPoint: province.point,
      startDate: new Date(+today - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10),
      color: '#6544B7',
      dayCount: 1,
    });
    updateTrip(id, (t) => ({ ...t, days: [{ note: data.guide.join('\n'), placeIds: data.stops.map((s) => s.id) }] }));
    Alert.alert('Geziler’e eklendi', city + ' keşfi');
  }
  return (
    <>
      <Panel title={city + (offline ? ' · Çevrimdışı rehber' : ' · 6 saatlik keşif')}>
        <Tabs items={['Yaya', 'Araç']} value={mode} onChange={(v) => choose(v as PlanMode)} />
        <Tabs items={['Karışık', 'Tarih', 'Doğa']} value={interest} onChange={(v) => pick(v as PlanInterest)} />
        {offline ? (
          <Copy>
            Merkezdeki ana yollar, yer rehberi ve bir hazır rota cihazında saklanır. Yeni güzergâhlar için internet
            gerekir.
          </Copy>
        ) : (
          <>
            <Field value={prompt} onChangeText={ask} placeholder="Yapay zekâya sor · isteğe bağlı" maxLength={260} />
            <Copy>Soru yazarsan şehir ve durak adlarıyla birlikte planlama servisine gönderilir.</Copy>
          </>
        )}
        <Button
          disabled={busy || !loaded}
          icon={offline ? 'download-outline' : 'sparkles-outline'}
          title={offline ? (saved ? 'Paketi yenile' : 'Şehir paketini indir') : 'Günü planla'}
          onPress={() => void generate()}
        />
        {busy && (
          <Button
            light
            title="Vazgeç"
            onPress={() => {
              running.current?.abort();
              status('');
            }}
          />
        )}
        {!!msg && <Copy>{msg}</Copy>}
      </Panel>
      {data && (
        <Panel title={data.mode + ' · ≈ ' + data.km.toLocaleString('tr-TR', {maximumFractionDigits:1}) + ' km · ' + Math.floor(data.minutes/60) + ' sa ' + data.minutes%60 + ' dk'}>
          {data.guide.map((s) => (
            <Copy key={s}>{s}</Copy>
          ))}
          <WebView
            source={{ html: data.map }}
            javaScriptEnabled={false}
            originWhitelist={['*']}
            style={{ height: 235 }}
          />
          <Copy>1 · Şehir merkezi · © OpenStreetMap contributors</Copy>
          {data.stops.map((s, i) => (
            <Text key={s.id} style={styles.text}>
              {i + 2} · {s.name}
            </Text>
          ))}
          <Button title="Gezilerime ekle" icon="add-circle-outline" onPress={planTrip} />
          {offline && (
            <>
              <Copy>
                {data.places.length} yer · {new Date(data.at).toLocaleDateString('tr-TR')}
              </Copy>
              <Copy>{(regionalFoods[city] ?? []).join(' · ')}</Copy>
              <Field value={search} onChangeText={query} placeholder="İndirilen yerlerde ara" />
              {data.places
                .filter((p) => p.name.toLocaleLowerCase('tr').includes(search.toLocaleLowerCase('tr')))
                .slice(0, 12)
                .map((p) => (
                  <Copy key={p.id}>
                    {p.name} · {p.description || p.typeLabel || p.category}
                  </Copy>
                ))}
              <Button
                light
                disabled={busy}
                title="Paketi cihazdan kaldır"
                onPress={() => {
                  save(null);
                  status('');
                }}
              />
            </>
          )}
        </Panel>
      )}
    </>
  );
}
