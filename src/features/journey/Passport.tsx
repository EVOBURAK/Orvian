import { provincesFromPoints } from '../../services/timelineImport';
import { useMemo, useState } from 'react';
import { type DimensionValue, Share, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { WebView } from 'react-native-webview';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { provinces } from '../../data/provinces';
import { provinceShape } from '../../data/provinceLocation';
import { cityForPlace } from '../../data/cityBadges';
import { places } from '../../data/places';
import { useDiscovery } from '../../context/DiscoveryContext';
import { useDriveLog } from '../../services/driveLog';
import { Scout } from '../../components/AnimatedArtwork';
import { regionalFoods } from '../guide';
import { useStored } from '../storage';
import { Button, Copy, Panel, Tabs, styles } from './UI';
import { CityPicker } from './UI';

function atlas(cities: Set<number>, plate: number) {
  const shapes = provinces.map((p) => {
    const shape = provinceShape(p.plate);
    const path =
      shape?.rings
        .map(
          (r) =>
            r
              .map(([x, y], i) => (i ? 'L' : 'M') + Math.round((x - 25) * 40) + ' ' + Math.round((43 - y) * 52))
              .join('') + 'Z',
        )
        .join('') ?? '';
    return (
      '<path d="' +
      path +
      '" fill="' +
      (cities.has(p.plate) ? '#7149CD' : '#EAE6F7') +
      '" stroke="' +
      (p.plate === plate ? '#DB6D21' : 'white') +
      '" stroke-width="' +
      (p.plate === plate ? 4 : 1.5) +
      '"/>'
    );
  });
  return {
    html:
      '<meta name="viewport" content="width=device-width"><body style="margin:0"><svg viewBox="0 0 808 392" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">' +
      shapes.join('') +
      '</svg></body>',
  };
}
export function Passport({
  owner,
  city,
  setCity,
  visited,
}: {
  owner: string;
  visited?: { plate: number }[];
  city: string;
  setCity: (s: string) => void;
}) {
  const { catalogPlaces, userPlaces, visitedPlaceIds, travelPoints } = useDiscovery();
  const [foods, set, loaded] = useStored<string[]>('atlas.foods.' + owner, []);
  const [gear, equip] = useStored<string>('atlas.gear.' + owner, 'Otomatik');
  const byCity = useMemo(() => {
    const all = new Map([...places, ...catalogPlaces, ...userPlaces].map((p) => [p.id, p]));
    const counts = new Map<number, number>();
    const timeline = visited ? undefined : provincesFromPoints(travelPoints);
    for (const p of visited ?? provinces.filter(p => timeline?.has(p.name))) counts.set(p.plate, 0);
    for (const id of new Set(visitedPlaceIds)) {
      const place = all.get(id);
      if (!place) continue;
      const plate = cityForPlace(place)?.plate;
      if (plate)
        counts.set(plate, (counts.get(plate) ?? 0) + Number(['Tarih', 'Mimari miras'].includes(place.category)));
    }
    return counts;
  }, [visitedPlaceIds, catalogPlaces, userPlaces, visited, travelPoints]);
  const selected = provinces.find((p) => p.name === city)!;
  const source = useMemo(() => atlas(new Set(byCity.keys()), selected.plate), [byCity, selected.plate]);
  const meals = [...new Set([...(regionalFoods[city] ?? []), ...(city === 'Manisa' ? ['Kula güveci'] : [])])];
  const tried = meals.filter((n) => foods.includes(city + '/' + n)).length;
  const history = byCity.get(selected.plate) ?? 0;
  const stages = [
    ['Kâşif', 0, 'wave', 'compass'],
    ['Fotoğrafçı', 3, 'camera', 'camera'],
    ['Dağcı', 10, 'summit', 'trail-sign'],
    ['Pilot', 25, 'flight', 'airplane'],
    ['Usta gezgin', 81, 'shield', 'trophy'],
  ] as const;
  const available = stages.filter((s) => s[1] <= byCity.size);
  const level = available.find((s) => s[0] === gear) ?? available[available.length - 1];
  const next = stages[available.length];
  return (
    <>
      <LinearGradient colors={['#EFE7FF', '#FFEDDF']} style={{ padding: 18, borderRadius: 26, gap: 8 }}>
        <View style={styles.row}>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={styles.title}>{byCity.size} / 81 il</Text>
            <Copy>
              {level[0]}
              {next ? ' · ' + (next[1] - byCity.size) + ' il sonra ' + next[0] : ''}
            </Copy>
          </View>
          <View>
            <Scout scene={level[2]} size={108} />
            <View
              style={{
                position: 'absolute',
                bottom: 3,
                right: 0,
                padding: 7,
                borderRadius: 18,
                backgroundColor: '#fff',
              }}
            >
              <Ionicons name={level[3]} color="#563098" size={20} />
            </View>
          </View>
        </View>
        {available.length > 1 && (
          <Tabs items={['Otomatik', ...available.map((s) => s[0])]} value={gear} onChange={equip} />
        )}
      </LinearGradient>
      <Panel title="Türkiye pasaportun">
        <WebView
          source={source}
          scrollEnabled={false}
          javaScriptEnabled={false}
          style={{ height: 151, backgroundColor: 'transparent' }}
          originWhitelist={['*']}
        />
        <Copy>Mor iller ziyaret ettiklerin. Turuncu sınır seçtiğin ili gösterir.</Copy>
        <CityPicker city={city} onChange={setCity} />
      </Panel>
      <Panel title={city + ' görevleri'}>
        <Copy>
          {history >= 5 ? '✓ ' : ''}Tarihî duraklar · {Math.min(history, 5)} / 5
        </Copy>
        <View style={{ height: 8, borderRadius: 4, backgroundColor: '#eeeaf9' }}>
          <View
            style={{
              borderRadius: 4,
              height: 8,
              width: (Math.min(5, history) * 20 + '%') as DimensionValue,
              backgroundColor: '#704BC7',
            }}
          />
        </View>
        {meals.length > 0 && (
          <Copy>
            Denediğin lezzetler · {tried} / {meals.length}
          </Copy>
        )}
        {meals.map((n) => {
          const k = city + '/' + n,
            has = foods.includes(k);
          return (
            <Button
              key={k}
              title={n}
              disabled={!loaded}
              light={!has}
              icon={has ? 'checkmark-circle' : 'restaurant-outline'}
              onPress={() => set((a) => (has ? a.filter((v) => v !== k) : [...a, k]))}
            />
          );
        })}
      </Panel>
    </>
  );
}
export function Recap() {
  const { trips } = useDiscovery(),
    { drives, loaded } = useDriveLog();
  const [year, set] = useState(String(new Date().getFullYear()));
  const rows = drives.filter((d) => String(new Date(d.startedAt).getFullYear()) === year);
  const years = [
    ...new Set([
      String(new Date().getFullYear()),
      ...drives.map((d) => String(new Date(d.startedAt).getFullYear())),
      ...trips.map((t) => t.startDate.slice(0, 4)),
    ]),
  ]
    .sort()
    .reverse();
  const km = rows.reduce((n, r) => n + r.meters, 0) / 1000;
  const best = rows.slice().sort((a, b) => b.meters - a.meters)[0];
  const facts = [
    km.toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' km yol',
    rows.length + ' yolculuk',
    trips.filter((t) => t.startDate.startsWith(year)).length + ' gezi planı',
    new Set(rows.map((d) => d.to)).size + ' farklı hedef',
  ];
  return (
    <>
      <Tabs value={year} onChange={set} items={years} />
      <LinearGradient colors={['#28154E', '#704AD4', '#CF6B83']} style={{ padding: 24, borderRadius: 28, gap: 18 }}>
        <Scout scene="journal" size={120} />
        <Text style={{ color: '#FFF', fontSize: 18, fontWeight: '600' }}>Orvian · {year}</Text>
        {facts.map((s, i) => (
          <Text key={i} style={{ fontSize: i ? 21 : 36, color: 'white', fontWeight: '800' }}>
            {s}
          </Text>
        ))}
        {best && <Text style={{ color: 'white' }}>En uzun yolun · {best.to}</Text>}
      </LinearGradient>
      <Copy>Bu cihazdaki son 200 yolculuk ve kayıtlı planların kullanılır.</Copy>
      <Button
        disabled={!loaded}
        title="Özetimi paylaş"
        icon="share-outline"
        onPress={() => void Share.share({ message: ['Orvian · ' + year, ...facts].join('\n') })}
      />
    </>
  );
}
