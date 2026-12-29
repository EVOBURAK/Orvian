import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Pressable } from '../components/Pressable';
import { Rise } from '../components/motion';
import { SpotPicker } from '../components/SpotPicker';
import { TravelButton, TravelIconButton, TravelPanel, travel } from '../components/TravelUI';
import { useDiscovery } from '../context/DiscoveryContext';
import { catalogPlace } from '../data/turkeyPlaces';
import type { Place } from '../data/places';
import type { IconName } from '../icons';
import { t, tx } from '../i18n';
import { haptics } from '../services/haptics';
import { canMeet, findMeetingPlaces, MEET_MAX_PEOPLE, type MeetBadge, type MeetOption, type MeetResult } from '../services/meetUp';
import { spotArea, type Spot } from '../services/placeNames';
import { placeLink, shareLink } from '../services/shareLinks';
import { PlusQuota } from '../components/PlusBanner';
import { countPlus, plusNeeded } from '../services/plusGate';
import { spotStop, startingRequest } from '../services/travelAssistant';
import { aboutTime, Note, SpotRow, useHere, useSpotNames } from './tripUI';

const TINTS = ['#5B3BC4', '#C24E17', '#15775B', '#2560B5', '#A8337F'] as const;
const BADGES: Record<MeetBadge, { icon: IconName; label: string }> = {
  best: { icon: 'star', label: 'Önerilen' }, fair: { icon: 'git-compare-outline', label: 'En adil' },
  short: { icon: 'speedometer-outline', label: 'Toplam yol en kısa' }, sights: { icon: 'camera-outline', label: 'Gezilecek yeri en çok' },
};
/** Haritaya gidip dönünce seçimler ve sonuç yerinde dursun (uygulama açık kaldıkça). */
const kept: { people?: Array<Spot | undefined>; found?: { people: Spot[]; result: MeetResult } } = {};

function Dot({ index, small }: { index: number; small?: boolean }) {
  return <View style={[s.dot, small && s.dotSmall, { backgroundColor: TINTS[index] }]}>
    <Text style={[s.dotText, small && s.dotTextSmall]}>{index + 1}</Text>
  </View>;
}

export function MeetUpTool({ onOpenPlace, onDirections }: { onOpenPlace?: (place: Place) => void; onDirections?: (target: { name: string; latitude: number; longitude: number }) => void }) {
  const { region, regionPoint } = useDiscovery();
  const { here } = useHere();
  const [people, setPeople] = useState<Array<Spot | undefined>>(() => kept.people ?? [here ?? startingRequest(region, regionPoint).city, undefined]);
  // Birinci kişi sensin: konum sonradan gelirse, dokunmadığın sürece bölgenin yerine geçer.
  const guessed = useRef(!kept.people && !here);
  useEffect(() => {
    if (!here || !guessed.current) return;
    guessed.current = false;
    setPeople((list) => [here, ...list.slice(1)]);
  }, [here]);
  const [found, setFound] = useState(kept.found);
  const [editing, setEditing] = useState(!kept.found);
  const [picking, setPicking] = useState<number | undefined>(() => kept.people ? undefined : 1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const task = useRef<AbortController | null>(null);
  useSpotNames();
  useEffect(() => () => task.current?.abort(), []);
  const chosen = people.flatMap((spot) => spot ?? []);
  const ready = canMeet(chosen);

  function change(next: Array<Spot | undefined>) {
    task.current?.abort();
    setBusy(false);
    setError('');
    if (next[0] !== people[0]) guessed.current = false;
    kept.people = next;
    kept.found = undefined;
    setPeople(next);
    setFound(undefined);
  }

  async function find() {
    if (plusNeeded('roadTime')) return;
    task.current?.abort();
    const controller = new AbortController();
    task.current = controller;
    guessed.current = false;
    haptics.medium();
    setPicking(undefined);
    setError('');
    setBusy(true);
    try {
      const result = await findMeetingPlaces(chosen, controller.signal);
      if (controller.signal.aborted) return;
      countPlus('roadTime');
      const next = { people: chosen, result };
      kept.found = next;
      setFound(next);
      setEditing(false);
      haptics.success();
    } catch {
      if (!controller.signal.aborted) setError(t('Hesaplanamadı. Biraz sonra tekrar dene.'));
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return <View style={s.stack}>
    {editing || !found ? <>
      <Text style={s.lead}>{t('Herkes nereden yola çıkıyor? Yolu en dengeli bölen yerleri gerçek yol süresiyle bulalım.')}</Text>
      <TravelPanel style={s.card}>
        {people.map((spot, index) => <View key={index} style={index > 0 && s.divided}>
          <SpotRow spot={spot} placeholder={t('Şehir, ilçe ya da semt seç')} lead={<Dot index={index} />} open={picking === index}
            onPress={() => setPicking(picking === index ? undefined : index)}
            onRemove={people.length > 2 ? () => { setPicking(undefined); change(people.filter((_, at) => at !== index)); } : undefined} />
          {picking === index ? <View style={s.picker}>
            <SpotPicker value={spot} here={here} onChange={(next) => {
              const list = people.map((item, at) => at === index ? next : item);
              change(list);
              haptics.selection();
              // Sıradaki boş satır kendiliğinden açılır.
              const empty = list.findIndex((item) => !item);
              setPicking(empty >= 0 ? empty : undefined);
            }} />
          </View> : null}
        </View>)}
        {people.length < MEET_MAX_PEOPLE ? <Pressable accessibilityRole="button" accessibilityLabel={t('Kişi ekle')} onPress={() => { haptics.light(); change([...people, undefined]); setPicking(people.length); }}
          style={({ pressed }) => [s.add, pressed && s.pressed]}>
          <Ionicons name="person-add-outline" size={18} color={travel.pine} />
          <Text style={s.addText}>{t('Kişi ekle')}</Text>
        </Pressable> : null}
      </TravelPanel>
      {chosen.length > 1 && !ready ? <Note icon="information-circle-outline">{t('Herkes aynı yerde görünüyor. Farklı bir yer seç.')}</Note> : null}
      <TravelButton icon="git-merge-outline" title={busy ? t('Yollar karşılaştırılıyor…') : t('Buluşma noktası bul')} busy={busy} disabled={!ready} onPress={() => { void find(); }} />
      <PlusQuota feature="roadTime" />
      {error ? <Text accessibilityLiveRegion="polite" style={s.error}>{error}</Text> : null}
    </> : <>
      <TravelPanel style={[s.card, s.summary]}>
        <View style={s.dots}>{found.people.map((spot, index) => <View key={spot.key + index} style={index > 0 && s.overlap}><Dot index={index} small /></View>)}</View>
        <Text style={s.summaryText} numberOfLines={2}>{found.people.map((spot) => tx(spot.name)).join(' · ')}</Text>
        <Pressable accessibilityRole="button" onPress={() => { haptics.selection(); setEditing(true); }} style={({ pressed }) => [s.edit, pressed && s.pressed]}>
          <Text style={s.addText}>{t('Değiştir')}</Text>
        </Pressable>
      </TravelPanel>
      {found.result.options.map((option, index) => <Rise key={option.spot.key} delay={index * 70}>
        <OptionCard option={option} people={found.people} main={index === 0} onOpenPlace={onOpenPlace} onDirections={onDirections} />
      </Rise>)}
      {!found.result.options.length ? <Note icon="alert-circle-outline">{t('Bu yerler arasında karayoluyla buluşulacak bir nokta bulunamadı.')}</Note>
        : <Note icon="car-outline">{found.result.roads ? t('Süreler araçla ve trafiksiz hesaplandı.')
          : t('Yol sunucusuna ulaşılamadı; süreler kuş uçuşu mesafeden tahmin edildi.')}</Note>}
    </>}
  </View>;
}

function OptionCard({ option, people, main, onOpenPlace, onDirections }: {
  option: MeetOption; people: Spot[]; main: boolean; onOpenPlace?: (place: Place) => void;
  onDirections?: (target: { name: string; latitude: number; longitude: number }) => void;
}) {
  const { spot, legs, longest, gap, badge } = option;
  const area = spot.kind === 'il' ? '' : spotArea(spot);
  const sights = option.sights.flatMap((index) => catalogPlace(index) ?? []);
  const open = onOpenPlace ? () => { haptics.light(); onOpenPlace(spotStop(spot).place); } : undefined;
  function share() {
    haptics.light();
    const lines = legs.map((leg, index) => (people[index].key === 'konum' ? t('Ben') : tx(people[index].name)) + ' ' + aboutTime(leg.seconds));
    void shareLink(placeLink({ name: tx(spot.name), subtitle: area || undefined, point: spot.point }), { title: t('Ortada buluşalım'), note: t('Ortada buluşalım: {place}', { place: tx(spot.name) }) + '\n' + lines.join('\n') });
  }
  return <TravelPanel style={[s.option, main && s.optionMain]}>
    <View style={s.head}>
      <Pressable accessibilityRole="button" accessibilityLabel={tx(spot.name) + ', ' + t('Haritada aç')} disabled={!open} onPress={open} style={({ pressed }) => [s.flex, pressed && s.pressed]}>
        {badge ? <View style={[s.badge, badge === 'best' && s.badgeBest]}>
          <Ionicons name={BADGES[badge].icon} size={12} color={badge === 'best' ? '#FFFFFF' : travel.pine} />
          <Text style={[s.badgeText, badge === 'best' && s.badgeTextBest]}>{t(BADGES[badge].label)}</Text>
        </View> : null}
        <Text style={[s.title, main && s.titleMain]} numberOfLines={2}>{tx(spot.name)}</Text>
        <Text style={s.area} numberOfLines={2}>{[area, gap < 8 * 60 ? t('Yollar neredeyse eşit') : t('Aradaki fark {time}', { time: aboutTime(gap) })].filter(Boolean).join(' · ')}</Text>
      </Pressable>
      {open ? <TravelIconButton icon="map-outline" animate={false} label={tx(spot.name) + ', ' + t('Haritada aç')} onPress={open} /> : null}
    </View>
    <View style={s.legs}>
      {legs.map((leg, index) => <View key={index} style={s.leg} accessible accessibilityLabel={tx(people[index].name) + ', ' + aboutTime(leg.seconds)}>
        <Dot index={index} small />
        <View style={s.flex}>
          <View style={s.legTop}>
            <Text style={s.legName} numberOfLines={1}>{tx(people[index].name)}</Text>
            <Text style={s.legTime}>{aboutTime(leg.seconds)}</Text>
          </View>
          <View style={s.track}><View style={[s.fill, { width: `${Math.max(3, leg.seconds / Math.max(1, longest) * 100)}%`, backgroundColor: TINTS[index] }]} /></View>
        </View>
      </View>)}
    </View>
    {sights.length ? <View style={s.sights}>
      <Text style={s.sightsLabel}>{t('Yakınında')}</Text>
      {sights.map((place) => <Pressable key={place.id} accessibilityRole="button" accessibilityLabel={tx(place.name) + ', ' + t('Haritada aç')} disabled={!onOpenPlace}
        onPress={() => { haptics.light(); onOpenPlace?.(place); }} style={({ pressed }) => [s.sight, pressed && s.pressed]}>
        <Text style={s.sightText} numberOfLines={1}>{tx(place.name)}</Text>
      </Pressable>)}
    </View> : null}
    <View style={s.actions}>
      {onDirections ? <TravelButton icon="navigate-outline" title={t('Yol tarifi')} secondary={!main} style={s.flex}
        onPress={() => { haptics.light(); onDirections({ name: spot.name, latitude: spot.point.latitude, longitude: spot.point.longitude }); }} /> : null}
      <TravelButton icon="share-outline" title={t('Paylaş')} secondary style={s.flex} onPress={share} />
    </View>
  </TravelPanel>;
}

const s = StyleSheet.create({
  stack: { gap: 13, paddingBottom: 18 },
  flex: { flex: 1, minWidth: 0 },
  lead: { fontSize: 15, lineHeight: 21, color: travel.muted, paddingHorizontal: 2 },
  card: { borderRadius: 24, paddingHorizontal: 13, paddingVertical: 5 },
  divided: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: travel.line },
  picker: { paddingBottom: 9 },
  add: { minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 9, paddingLeft: 5, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: travel.line },
  addText: { fontSize: 15, fontWeight: '700', color: travel.pine },
  pressed: { opacity: 0.6 },
  error: { fontSize: 14, lineHeight: 20, color: '#A3341F', paddingHorizontal: 4 },
  dot: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  dotSmall: { width: 22, height: 22, borderRadius: 11 },
  dotText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  dotTextSmall: { fontSize: 11 },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56 },
  dots: { flexDirection: 'row' },
  overlap: { marginLeft: -6 },
  summaryText: { flex: 1, minWidth: 0, fontSize: 14, lineHeight: 19, fontWeight: '600', color: travel.ink },
  edit: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 5 },
  option: { borderRadius: 24, padding: 15, gap: 13 },
  optionMain: { borderColor: '#BFAAF0', borderWidth: 1.5 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  badge: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 12, backgroundColor: travel.mint, marginBottom: 7 },
  badgeBest: { backgroundColor: travel.pine },
  badgeText: { fontSize: 12, fontWeight: '800', color: travel.pine },
  badgeTextBest: { color: '#FFFFFF' },
  title: { fontSize: 19, lineHeight: 24, fontWeight: '800', letterSpacing: -0.3, color: travel.ink },
  titleMain: { fontSize: 24, lineHeight: 29 },
  area: { fontSize: 13.5, lineHeight: 19, color: travel.muted, marginTop: 2 },
  legs: { gap: 10 },
  leg: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  legTop: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginBottom: 4 },
  legName: { flex: 1, minWidth: 0, fontSize: 14, fontWeight: '600', color: travel.ink },
  legTime: { fontSize: 14, fontWeight: '800', color: travel.ink, fontVariant: ['tabular-nums'] },
  track: { height: 7, borderRadius: 4, backgroundColor: travel.mint, overflow: 'hidden' },
  fill: { height: 7, borderRadius: 4 },
  sights: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  sightsLabel: { fontSize: 13, fontWeight: '700', color: travel.muted, marginRight: 2 },
  sight: { maxWidth: '100%', minHeight: 32, justifyContent: 'center', paddingHorizontal: 11, borderRadius: 16, backgroundColor: travel.subtle },
  sightText: { fontSize: 13, fontWeight: '600', color: travel.ink },
  actions: { flexDirection: 'row', gap: 9 },
});
