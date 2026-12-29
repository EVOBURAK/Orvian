import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { dual } from '../../appearance/darkColors';
import { useDiscovery } from '../../context/DiscoveryContext';
import { useSocial } from '../../context/SocialContext';
import { geoRegions, provinces } from '../../data/provinces';
import { t, tn, tx } from '../../i18n';
import { ltr } from '../../i18n/direction';
import type { IconName } from '../../icons';
import { Alert } from '../../services/appAlert';
import { haptics } from '../../services/haptics';
import type { SocialPerson } from '../../services/social/api';
import { duelOf, refreshVisits, startSharing, stopSharing, useVisits } from '../../services/social/visits';
import type { FriendVisits, VisitPayload } from '../../services/social/visits';
import { CountUp } from '../Flourish';
import { liquid } from '../liquid';
import { Pressable } from '../Pressable';
import { ProvinceMap } from '../profile/ProvinceMap';
import { TabEmpty } from '../profile/ProfileParts';
import { Sheet } from '../Sheet';
import { TravelButton, travel } from '../TravelUI';
import { useKeepMounted } from '../useKeepMounted';
import { openMemory, draftOf, flushDrafts, saveDraft } from './chat/memory';
import { PeopleSheet, PersonAvatar } from './PeopleSheet';
import { useMyVisits } from './VisitSync';

/*
 * İL KAPIŞMASI (30 Aralık 2026): iki arkadaşın il haritası yan yana, altında tek haritada kimin nereye gittiği.
 * Paylaşım kişinin kendi düğmesiyle açılır ve karşılıklıdır (services/social/visits). Açık değilken burada yalnız ne
 * paylaşılacağı anlatılır.
 */
const mineInk = dual('#7149CD', '#A585FF');
const theirInk = dual('#E0660F', '#FF9A4D');
const bothInk = dual('#148574', '#4FD1BD');
const lockedInk = dual('#DDD5F0', '#352A54');
const provinceNames = new Map(provinces.map((item) => [item.plate, item.name]));

type Rival = { person: SocialPerson; visits: FriendVisits };
function useRivals(): Rival[] {
  const { friends: people } = useSocial();
  const { friends } = useVisits();
  return useMemo(() => friends.flatMap((visits) => {
    const person = people.find((item) => item.id === visits.id);
    return person ? [{ person, visits }] : [];
  }).sort((a, b) => b.visits.plates.length - a.visits.plates.length || a.person.name.localeCompare(b.person.name)), [friends, people]);
}

/** Profil › Harita'daki giriş satırı. Sunucu özelliği bilmiyorsa ya da oturum yoksa çizilmez. */
export function DuelCard({ count }: { /** Kendi il sayın. */ count: number }) {
  const social = useSocial();
  const visits = useVisits();
  const rivals = useRivals();
  const [open, setOpen] = useState(false);
  const mounted = useKeepMounted(open);
  if (social.status !== 'ready' || visits.status === 'missing') return null;
  const ahead = visits.mine ? [...rivals].reverse().find((item) => item.visits.plates.length > count) : undefined;
  const detail = !visits.mine ? visits.sharing ? tn('{n} arkadaşın kapışmaya hazır', visits.sharing) : t('Arkadaşınla haritalarınızı yan yana koy')
    : ahead ? tn('{name} senden {n} il önde', ahead.visits.plates.length - count, { name: ahead.person.name })
      : !rivals.length ? t('Arkadaşların katılınca burada görünür') : rivals.some((item) => item.visits.plates.length === count) ? t('Zirveyi paylaşıyorsun') : t('Zirvede sen varsın');
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={t('İl kapışması') + ', ' + detail} onPress={() => { haptics.selection(); setOpen(true); }}
      style={({ pressed }) => [styles.entry, pressed && styles.pressed]}>
      <View style={styles.entryIcon}>
        <View style={[styles.entryDot, { backgroundColor: mineInk }]} /><View style={[styles.entryDot, styles.entryDotNext, { backgroundColor: theirInk }]} />
      </View>
      <View style={styles.flex}>
        <Text style={styles.entryTitle}>{t('İl kapışması')}</Text>
        <Text style={styles.soft}>{detail}</Text>
      </View>
      <Ionicons name="chevron-forward" size={19} color={travel.faint} />
    </Pressable>
    {mounted ? <ProvinceDuelSheet visible={open} onClose={() => setOpen(false)} /> : null}
  </>;
}

/** `friendId` verilirse doğrudan o arkadaşla açılır (kişi profilinden). */
export function ProvinceDuelSheet({ visible, friendId, onClose }: { visible: boolean; friendId?: string; onClose: () => void }) {
  const social = useSocial();
  const visits = useVisits();
  const rivals = useRivals();
  const collect = useMyVisits();
  const { visitedPlaceIds, travelPoints } = useDiscovery();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const me = useMemo(() => visible ? collect() : { plates: [], places: [] }, [collect, visible, visitedPlaceIds, travelPoints]);
  const [chosen, choose] = useState<string | undefined>(friendId);
  const [busy, setBusy] = useState(false);
  const [people, setPeople] = useState(false);
  const [chat, setChat] = useState<SocialPerson>();
  const Chat = useKeepMounted(!!chat) ? (require('./FriendChatSheet') as typeof import('./FriendChatSheet')).FriendChatSheet : null;
  useEffect(() => { if (visible) { choose(friendId); void refreshVisits(true); } }, [friendId, visible]);
  const rival = visits.mine ? rivals.find((item) => item.person.id === chosen) : undefined;

  async function join() {
    setBusy(true);
    try { await startSharing(collect()); haptics.success(); }
    catch (problem) { Alert.alert(t('Olmadı'), problem instanceof Error ? tx(problem.message) : t('Tekrar dene.')); }
    finally { setBusy(false); }
  }
  /** Mesaj hazır yazılır, göndermek kişinin elinde. */
  function invite(person: SocialPerson) {
    haptics.selection();
    if (social.me) openMemory(social.me.id);
    if (!draftOf(person.id)) { saveDraft(person.id, t('İl kapışması yapalım mı? Ben {n} ildeyim. Orvian’da Profil › İl kapışması’ndan katıl.', { n: me.plates.length })); flushDrafts(); }
    setChat(person);
  }

  const waiting = social.friends.filter((person) => !rivals.some((item) => item.person.id === person.id));
  const body = !visits.mine
    ? visits.status === 'loading' || visits.status === 'idle' ? <ActivityIndicator color={travel.pine} style={styles.spinner} />
      : visits.status === 'ready' ? <Join me={me} sharing={visits.sharing} busy={busy} onJoin={() => { void join(); }} />
        : <TabEmpty icon="cloud-offline-outline" title={t(visits.status === 'missing' ? 'İl kapışması henüz açılmadı' : 'Bağlantı kurulamadı')} body={t('Biraz sonra yeniden dene.')}
          action={t('Tekrar dene')} actionIcon="refresh" onAction={() => { void refreshVisits(true); }} />
    : rival ? <Duel key={rival.person.id} me={me} rival={rival} />
      : <Board me={me} rivals={rivals} waiting={waiting} onChoose={(id) => { haptics.selection(); choose(id); }} onInvite={invite} onAddFriend={() => setPeople(true)} />;

  return <Sheet title={t('İl kapışması')} visible={visible} onClose={onClose} onBack={rival && !friendId ? () => choose(undefined) : undefined} appearance="minimal" swipeToClose>
    {body}
    {people ? <PeopleSheet visible startWithSearch onClose={() => setPeople(false)} /> : null}
    {Chat && chat ? <Chat visible friend={chat} onClose={() => setChat(undefined)} /> : null}
  </Sheet>;
}

function Join({ me, sharing, busy, onJoin }: { me: VisitPayload; sharing: number; busy: boolean; onJoin: () => void }) {
  return <View style={styles.page}>
    <MapBox>{(width) => <ProvinceMap open={me.plates} width={width} ink={{ locked: lockedInk, open: mineInk, selected: mineInk }} />}</MapBox>
    <Text accessibilityRole="header" style={styles.big}>{t('Kim daha çok ili gezdi?')}</Text>
    <Text style={styles.lead}>{sharing ? tn('{n} arkadaşın kapışmaya hazır. Katılınca haritalarınız yan yana gelir.', sharing) : t('Sen katıl, arkadaşlarını çağır; haritalarınız yan yana gelsin.')}</Text>
    <View style={styles.panel}>
      <Point icon="people-outline" text={t('Yalnız arkadaşların görür: açtığın iller, gittiğin yerler ve hangi ay gittiğin. Bu bilgi yer kartlarında da çıkar.')} />
      <Point icon="lock-closed-outline" text={t('Görünmeyenler: anlık konumun, gün ve saat, kendi eklediğin yerler.')} />
      <Point icon="swap-horizontal-outline" text={t('Karşılıklıdır: katılmazsan sen de arkadaşlarınınkini göremezsin. İstediğin an kapatırsın, sunucudan silinir.')} />
    </View>
    <TravelButton title={t('Paylaş ve kapış')} icon="people" busy={busy} onPress={onJoin} />
  </View>;
}

function Point({ icon, text }: { icon: IconName; text: string }) {
  return <View style={styles.point}><Ionicons name={icon} size={21} color={travel.pine} /><Text style={styles.pointText}>{text}</Text></View>;
}

/** Sıralama: sen ve paylaşan arkadaşların, il sayısına göre. Altta henüz katılmayanlar. */
function Board({ me, rivals, waiting, onChoose, onInvite, onAddFriend }: {
  me: VisitPayload; rivals: Rival[]; waiting: SocialPerson[]; onChoose: (id: string) => void; onInvite: (person: SocialPerson) => void; onAddFriend: () => void;
}) {
  const social = useSocial();
  const { profilePhotoUri } = useDiscovery();
  const rows = [
    ...rivals.map(({ person, visits }) => ({ id: person.id, name: person.name, avatar: person.avatar, count: visits.plates.length, self: false })),
    { id: '', name: t('Sen'), avatar: profilePhotoUri ?? social.me?.avatar, count: me.plates.length, self: true },
  ].sort((a, b) => b.count - a.count || Number(b.self) - Number(a.self));
  const top = Math.max(1, rows[0].count);
  return <View style={styles.page}>
    <View style={styles.list}>
      {rows.map((row, index) => {
        // Eşit sayıda il, aynı sıra.
        const place = rows.findIndex((item) => item.count === row.count) + 1;
        const content = <>
          <Text style={[styles.rank, place === 1 && styles.rankTop]}>{place}</Text>
          <PersonAvatar name={row.self ? social.me?.name ?? row.name : row.name} avatar={row.avatar} size={44} />
          <View style={styles.flex}>
            <View style={styles.rowTop}>
              <Text style={styles.name} numberOfLines={1}>{row.name}</Text>
              <Text style={styles.count}>{row.count}<Text style={styles.of}> {t('il')}</Text></Text>
            </View>
            <View style={styles.rail}><View style={[styles.railFill, { width: `${row.count / top * 100}%`, backgroundColor: row.self ? mineInk : theirInk }]} /></View>
          </View>
          {row.self ? <View style={styles.chevron} /> : <Ionicons name="chevron-forward" size={18} color={travel.faint} style={styles.chevron} />}
        </>;
        const style = [styles.row, index > 0 && styles.divider];
        return row.self ? <View key="me" accessible accessibilityLabel={place + '. ' + row.name + ', ' + tn('{n} il', row.count)} style={style}>{content}</View>
          : <Pressable key={row.id} accessibilityRole="button" accessibilityLabel={place + '. ' + row.name + ', ' + tn('{n} il', row.count)} onPress={() => onChoose(row.id)}
            style={({ pressed }) => [style, pressed && styles.pressed]}>{content}</Pressable>;
      })}
    </View>
    {waiting.length ? <>
      <Text accessibilityRole="header" style={styles.heading}>{t('Henüz katılmadı')}</Text>
      <View style={styles.list}>
        {waiting.slice(0, 30).map((person, index) => <View key={person.id} style={[styles.row, index > 0 && styles.divider]}>
          <PersonAvatar name={person.name} avatar={person.avatar} size={40} />
          <Text style={[styles.name, styles.flex]} numberOfLines={1}>{person.name}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={person.name + ', ' + t('Çağır')} onPress={() => onInvite(person)} style={({ pressed }) => [styles.invite, pressed && styles.pressed]}>
            <Text style={styles.inviteText}>{t('Çağır')}</Text>
          </Pressable>
        </View>)}
      </View>
    </> : null}
    {!rivals.length && !waiting.length ? <Text style={styles.lead}>{t('Kapışmak için önce bir arkadaş ekle.')}</Text> : null}
    <TravelButton secondary title={t('Arkadaş ekle')} icon="person-add-outline" onPress={onAddFriend} />
    <StopSharing />
  </View>;
}

function StopSharing() {
  function ask() {
    Alert.alert(t('Paylaşım kapatılsın mı?'), t('İllerin ve ziyaretlerin sunucudan silinir. Sen de arkadaşlarınınkini göremezsin.'), [
      { text: t('Vazgeç'), style: 'cancel' },
      { text: t('Paylaşımı kapat'), style: 'destructive', onPress: () => { void stopSharing().then(() => haptics.success()).catch((problem: unknown) => Alert.alert(t('Olmadı'), problem instanceof Error ? tx(problem.message) : t('Tekrar dene.'))); } },
    ]);
  }
  return <Pressable accessibilityRole="button" onPress={ask} style={({ pressed }) => [styles.stop, pressed && styles.pressed]}>
    <Text style={styles.stopText}>{t('Ziyaretlerimi paylaşmayı kapat')}</Text>
  </Pressable>;
}

type Group = 'both' | 'mine' | 'theirs';
function Duel({ me, rival }: { me: VisitPayload; rival: Rival }) {
  const social = useSocial();
  const { profilePhotoUri } = useDiscovery();
  const { fontScale } = useWindowDimensions();
  const duel = useMemo(() => duelOf(me, rival.visits), [me, rival.visits]);
  const [group, setGroup] = useState<Group>(duel.onlyTheirs.length ? 'theirs' : duel.both.length ? 'both' : 'mine');
  const name = rival.person.name;
  const gap = duel.mine.length - duel.theirs.length;
  const result = gap === 0 ? t('Berabere') : gap > 0 ? tn('{n} il öndesin', gap) : tn('{name} {n} il önde', -gap, { name });
  const lists: Record<Group, number[]> = { both: duel.both, mine: duel.onlyMine, theirs: duel.onlyTheirs };
  const groups: { id: Group; label: string; color: string }[] = [
    { id: 'mine', label: t('Yalnız sen'), color: mineInk }, { id: 'both', label: t('İkiniz de'), color: bothInk }, { id: 'theirs', label: t('Yalnız {name}', { name }), color: theirInk },
  ];
  return <View style={styles.page}>
    <View style={styles.sides}>
      <Side name={t('Sen')} face={social.me?.name ?? ''} avatar={profilePhotoUri ?? social.me?.avatar} plates={duel.mine} color={mineInk} leads={gap > 0} />
      <Side name={name} face={name} avatar={rival.person.avatar} plates={duel.theirs} color={theirInk} leads={gap < 0} />
    </View>
    <Text accessibilityRole="header" style={styles.result}>{result}</Text>

    <View style={styles.panel}>
      <MapBox>{(width) => <View accessible accessibilityLabel={groups.map((item) => item.label + ' ' + lists[item.id].length).join(', ')}>
        <ProvinceMap open={duel.onlyMine} width={width} ink={{ locked: lockedInk, open: mineInk, selected: mineInk }}
          layers={[{ plates: duel.both, color: bothInk }, { plates: duel.onlyTheirs, color: theirInk }]} />
      </View>}</MapBox>
      <View style={[styles.legend, fontScale > 1.3 && styles.legendTall]}>
        {groups.map((item) => {
          const selected = item.id === group;
          return <Pressable key={item.id} accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={item.label + ', ' + tn('{n} il', lists[item.id].length)}
            onPress={() => { haptics.selection(); setGroup(item.id); }} style={[styles.legendItem, fontScale > 1.3 && styles.legendWide, selected && styles.legendOn]}>
            <View style={styles.legendTop}><View style={[styles.dot, { backgroundColor: item.color }]} /><Text style={styles.legendCount}>{lists[item.id].length}</Text></View>
            <Text style={styles.legendText} numberOfLines={2}>{item.label}</Text>
          </Pressable>;
        })}
      </View>
      <Text style={styles.names}>{lists[group].length ? lists[group].map((plate) => tx(provinceNames.get(plate) ?? '')).join(' · ') : t('Burada henüz il yok.')}</Text>
    </View>

    <Text accessibilityRole="header" style={styles.heading}>{t('Bölge bölge')}</Text>
    <View style={styles.list}>
      {geoRegions.map((region, index) => {
        const inside = provinces.filter((item) => item.region === region).map((item) => item.plate);
        const [mine, theirs] = [duel.mine, duel.theirs].map((plates) => inside.filter((plate) => plates.includes(plate)).length);
        return <View key={region} accessible accessibilityLabel={tx(region) + ', ' + t('Sen') + ' ' + mine + ', ' + name + ' ' + theirs} style={[styles.region, index > 0 && styles.divider]}>
          <View style={styles.regionHead}>
            <Text style={[styles.regionCount, { color: mineInk }]}>{mine}</Text>
            <Text style={styles.regionName}>{tx(region)}</Text>
            <Text style={[styles.regionCount, styles.regionEnd, { color: theirInk }]}>{theirs}</Text>
          </View>
          <View style={styles.bars}>
            <View style={[styles.bar, styles.barStart]}><View style={[styles.barFill, { width: `${mine / inside.length * 100}%`, backgroundColor: mineInk }]} /></View>
            <View style={styles.bar}><View style={[styles.barFill, { width: `${theirs / inside.length * 100}%`, backgroundColor: theirInk }]} /></View>
          </View>
        </View>;
      })}
    </View>
    {duel.places ? <View style={styles.common}>
      <Ionicons name="footsteps" size={20} color={bothInk} />
      <Text style={styles.pointText}>{tn('İkiniz de aynı {n} yere gittiniz.', duel.places)}</Text>
    </View> : null}
  </View>;
}

/** Yan yana iki haritadan biri. */
function Side({ name, face, avatar, plates, color, leads }: { name: string; face: string; avatar?: string | null; plates: number[]; color: string; leads: boolean }) {
  return <View accessible accessibilityLabel={name + ', ' + plates.length + ' ' + t('/ 81 il')} style={[styles.side, leads && { borderColor: color }]}>
    <View style={styles.sideHead}>
      <PersonAvatar name={face || name} avatar={avatar} size={34} />
      <Text style={[styles.sideName, styles.flex]} numberOfLines={1}>{name}</Text>
      {leads ? <Ionicons name="trophy" size={17} color={color} /> : null}
    </View>
    <CountUp value={plates.length} style={[styles.score, { color }]} format={(n) => ltr(String(n))} />
    <MapBox>{(width) => <ProvinceMap open={plates} width={width} ink={{ locked: lockedInk, open: color, selected: color }} />}</MapBox>
  </View>;
}

function MapBox({ children }: { children: (width: number) => ReactNode }) {
  const [width, setWidth] = useState(0);
  return <View style={styles.map} onLayout={(event) => setWidth(Math.floor(event.nativeEvent.layout.width))}>{width ? children(width) : null}</View>;
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.65 },
  page: { gap: 14, paddingBottom: 20 },
  spinner: { paddingVertical: 60 },
  entry: { minHeight: 82, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 14, borderRadius: 26, borderCurve: 'continuous', backgroundColor: travel.surface, borderWidth: 1, borderColor: travel.line },
  entryIcon: { width: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  entryDot: { width: 30, height: 30, borderRadius: 15 },
  entryDotNext: { marginStart: -11, borderWidth: 3, borderColor: travel.surface, width: 34, height: 34, borderRadius: 17 },
  entryTitle: { color: travel.ink, fontSize: 18, lineHeight: 24, fontWeight: '800', letterSpacing: -0.4 },
  soft: { color: travel.muted, fontSize: 15, lineHeight: 20 },
  map: { alignItems: 'center', alignSelf: 'stretch', minHeight: 40 },
  big: { color: travel.ink, fontSize: 28, lineHeight: 34, fontWeight: '900', letterSpacing: -0.9, marginTop: 4 },
  lead: { color: travel.muted, fontSize: 16, lineHeight: 23 },
  panel: { borderRadius: 28, borderCurve: 'continuous', padding: 16, gap: 14, backgroundColor: travel.surface, borderWidth: 1, borderColor: travel.line },
  point: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  pointText: { flex: 1, minWidth: 0, color: travel.ink, fontSize: 15, lineHeight: 21, fontWeight: '500' },
  list: { borderRadius: 26, borderCurve: 'continuous', paddingHorizontal: 14, backgroundColor: travel.surface, borderWidth: 1, borderColor: travel.line },
  row: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 10 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: travel.line },
  rank: { minWidth: 22, color: travel.muted, fontSize: 17, lineHeight: 22, fontWeight: '800', textAlign: 'center', fontVariant: ['tabular-nums'] },
  rankTop: { color: theirInk, fontSize: 21, lineHeight: 26, fontWeight: '900' },
  rowTop: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  name: { flexShrink: 1, color: travel.ink, fontSize: 16, lineHeight: 21, fontWeight: '700' },
  count: { color: travel.ink, fontSize: 19, lineHeight: 24, fontWeight: '900', fontVariant: ['tabular-nums'] },
  of: { color: travel.muted, fontSize: 14, fontWeight: '600' },
  rail: { height: 7, borderRadius: 4, overflow: 'hidden', backgroundColor: dual('#E9E3F6', '#2E2449'), marginTop: 6 },
  railFill: { height: 7, borderRadius: 4 },
  chevron: { width: 18 },
  invite: { ...liquid.quiet, minHeight: 44, minWidth: 74, paddingHorizontal: 16, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  inviteText: { color: travel.pine, fontSize: 15, lineHeight: 20, fontWeight: '700' },
  heading: { color: travel.ink, fontSize: 20, lineHeight: 26, fontWeight: '800', letterSpacing: -0.5, marginTop: 6 },
  stop: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  stopText: { color: travel.muted, fontSize: 15, lineHeight: 20, fontWeight: '600', textAlign: 'center' },
  sides: { flexDirection: 'row', gap: 10 },
  side: { flex: 1, minWidth: 0, borderRadius: 26, borderCurve: 'continuous', padding: 12, gap: 4, backgroundColor: travel.surface, borderWidth: 2, borderColor: travel.line },
  sideHead: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  sideName: { color: travel.ink, fontSize: 15, lineHeight: 20, fontWeight: '700' },
  score: { fontSize: 46, lineHeight: 52, fontWeight: '900', letterSpacing: -2, fontVariant: ['tabular-nums'] },
  result: { color: travel.ink, fontSize: 24, lineHeight: 30, fontWeight: '900', letterSpacing: -0.7, textAlign: 'center' },
  legend: { flexDirection: 'row', gap: 8 },
  legendTall: { flexDirection: 'column' },
  legendItem: { flex: 1, minWidth: 0, minHeight: 62, padding: 10, borderRadius: 18, borderCurve: 'continuous', borderWidth: 1.5, borderColor: travel.line, gap: 2 },
  legendWide: { flex: 0 },
  legendOn: { borderColor: travel.pine, backgroundColor: travel.mint },
  legendTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  legendCount: { color: travel.ink, fontSize: 19, lineHeight: 24, fontWeight: '900', fontVariant: ['tabular-nums'] },
  legendText: { color: travel.muted, fontSize: 13, lineHeight: 17, fontWeight: '600' },
  names: { color: travel.ink, fontSize: 15, lineHeight: 22, fontWeight: '600' },
  region: { paddingVertical: 12, gap: 7 },
  regionHead: { flexDirection: 'row', alignItems: 'center' },
  regionName: { flex: 1, minWidth: 0, color: travel.ink, fontSize: 15, lineHeight: 20, fontWeight: '700', textAlign: 'center' },
  regionCount: { width: 34, fontSize: 18, lineHeight: 23, fontWeight: '900', fontVariant: ['tabular-nums'] },
  regionEnd: { textAlign: 'right' },
  bars: { flexDirection: 'row', gap: 4 },
  bar: { flex: 1, height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: dual('#E9E3F6', '#2E2449') },
  barStart: { alignItems: 'flex-end' },
  barFill: { height: 8, borderRadius: 4 },
  common: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 22, borderCurve: 'continuous', backgroundColor: travel.mint },
});
