import { JellyIcon } from '../JellyIcon';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { usePremium } from '../../context/PremiumContext';
import { groupTopics, topicIds, type GroupTopic } from '../../data/groupTopics';
import { normalizeSearch } from '../../data/searchCatalog';
import { t, tn, tx } from '../../i18n';
import { Alert } from '../../services/appAlert';
import { haptics } from '../../services/haptics';
import { groupAbout, groupName, searchGroups, setMembership, type Group, type useGroups } from '../../services/social/groups';
import { PlusCorner } from '../PlusBadge';
import { Pressable } from '../Pressable';
import { travel } from '../TravelUI';
import { GroupCard, GroupRow } from './GroupParts';
import { LinearGradient } from 'expo-linear-gradient';
import { pin } from '../../appearance/darkColors';

const FEW = 6;

/** Akış › Gruplar: üyesi olduğun gruplar, konuya göre keşif ve grup kurma. Altında grupların paylaşımları akar. */
export const GroupsPanel = memo(function GroupsPanel({ mine, groups, failed, load, query, home, onOpen, onCreate }: Pick<ReturnType<typeof useGroups>, 'mine' | 'groups' | 'failed' | 'load'> & {
  query: string; home: string; onOpen: (group: Group) => void; onCreate: () => void;
}) {
  const { limited } = usePremium();
  const { width } = useWindowDimensions();
  const coverHeight = Math.max(136, (Math.min(690, width) - 32) * .4);
  const [topic, setTopic] = useState<GroupTopic>();
  const [limit, setLimit] = useState(FEW);
  const [filter, setFilter] = useState('all');
  const [remote, setRemote] = useState<{ key: string; rows: Group[] }>();
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const pending = useRef(new Set<string>());
  const term = query.trim();
  const overflow = (mine?.length ?? 0) + (groups?.length ?? 0) >= 120;
  // Yalnız ilk sayfa doluysa sunucuda ara. Yerel sonuçlar beklemeden görünür.
  useEffect(() => {
    setLimit(FEW);
    setRemote(undefined);
    if (!overflow || term.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void searchGroups(term, controller.signal).then((page) => {
        if (!controller.signal.aborted) setRemote({ key: term, rows: page.groups });
      }).catch(() => undefined);
    }, 320);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [overflow, term]);
  const words = useMemo(() => normalizeSearch(query).split(' ').filter(Boolean), [query]);
  const matches = useCallback((group: Group) => {
    if (!words.length) return true;
    const text = normalizeSearch([groupName(group), groupAbout(group), group.city, t(groupTopics[group.topic as GroupTopic]?.label ?? '')].filter(Boolean).join(' '));
    return words.every((word) => text.includes(word));
  }, [words]);
  const own = useMemo(() => (mine ?? []).filter(matches).sort((a, b) => (a.nextEvent ?? Infinity) - (b.nextEvent ?? Infinity)), [matches, mine]);
  const rows = useMemo(() => {
    const local = groups ?? [];
    if (remote?.key !== term) return local;
    const known = new Set([...local, ...(mine ?? [])].map((group) => group.id));
    return [...local, ...remote.rows.filter((group) => !known.has(group.id))];
  }, [remote, term, groups, mine]);
  const topics = useMemo(() => topicIds.filter((id) => rows.some((group) => group.topic === id)), [rows]);
  const canLocal = Boolean(home && rows.some((g) => g.city && normalizeSearch(g.city) === normalizeSearch(home)));
  const active = words.length || (filter === 'local' && !canLocal) ? 'all' : filter;
  const selectedTopic = !words.length && topic && topics.includes(topic) ? topic : undefined;
  const filters = [
    { id: 'all', label: t('Tümü'), icon: 'grid-outline' },
    ...(canLocal ? [{ id: 'local', label: home, icon: 'location-outline' as const }] : []),
    { id: 'events', label: t('Buluşmalar'), icon: 'calendar-outline' },
    { id: 'public', label: t('Açık'), icon: 'lock-open-outline' },
    { id: 'popular', label: t('Popüler'), icon: 'flame-outline' },
  ] as const;
  const found = useMemo(() => {
    const now = Date.now();
    const result = rows.filter((g) => (!selectedTopic || g.topic === selectedTopic) && matches(g)
      && (active !== 'local' || (g.city && normalizeSearch(g.city) === normalizeSearch(home)))
      && (active !== 'public' || g.open)
      && (active !== 'events' || (g.open && g.nextEvent && g.nextEvent > now)));
    if (active === 'events') result.sort((a, b) => a.nextEvent! - b.nextEvent!);
    if (active === 'popular') result.sort((a, b) => b.members - a.members);
    if (active === 'all' && !words.length) result.sort((a, b) => Number(Boolean(b.open && b.nextEvent)) - Number(Boolean(a.open && a.nextEvent)));
    return result;
  }, [rows, matches, selectedTopic, active, home, words]);
  const join = useCallback((group: Group) => {
    if (group.role || pending.current.has(group.id)) return;
    pending.current.add(group.id);
    setBusy(new Set(pending.current));
    haptics.light();
    setMembership(group.id, !group.role).then((next) => {
      haptics.success();
      if (next?.role === 'pending') Alert.alert(t('İstek gönderildi'), t('Yönetici onaylayınca haber vereceğiz.'));
    }).catch((problem: unknown) => Alert.alert(t('Olmadı'), problem instanceof Error ? tx(problem.message) : t('Tekrar dene.'))).finally(() => { pending.current.delete(group.id); setBusy(new Set(pending.current)); });
  }, []);

  if (!mine) return failed ? <Pressable accessibilityRole="button" onPress={() => { void load(); }} style={styles.retry}>
    <Ionicons name="cloud-offline-outline" size={19} color={travel.pine} /><Text style={styles.retryText}>{t('Gruplar yüklenemedi · Tekrar dene')}</Text>
  </Pressable> : <ActivityIndicator accessibilityLabel={t('Yükleniyor…')} color={travel.pine} style={styles.loading} />;
  const shown = found.slice(0, limit);
  return <View style={styles.panel}>
    {!words.length ? <Pressable accessibilityRole="button" accessibilityLabel={t('Kendi grubunu kur')} onPress={() => { haptics.selection(); onCreate(); }} style={({ pressed }) => [styles.create, { minHeight: coverHeight }, pressed && styles.pressed]}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Image source={require('../../../assets/groups/editorial/galata.webp')} style={styles.image} accessible={false} fadeDuration={0} />
        <LinearGradient colors={[pin('#092940'), pin('#092940F5'), pin('#09294000')]} locations={[0, .43, .72]} start={{x:0,y:0}} end={{x:1,y:0}} style={StyleSheet.absoluteFill} />
      </View>
      <Text style={[styles.createTitle, width >= 600 && styles.tabletTitle]}>{t('Kendi grubunu kur')}</Text>
      <View style={styles.createIcon}><JellyIcon name="Plus" size={30} /></View>
      {limited ? <View style={styles.badge}><PlusCorner /></View> : null}
    </Pressable> : null}
    {own.length ? <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.title}>{t('Grupların')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.rail}>
        {own.map((group) => <GroupCard key={group.id} group={group} onOpen={onOpen} />)}
      </ScrollView>
    </View> : null}
    {(words.length ? found.length || !own.length : rows.length) ? <View style={styles.section}>
      <View style={styles.heading}>
        <Text accessibilityRole="header" style={styles.title}>{words.length ? t('Gruplar') : own.length ? t('Yeni gruplar keşfet') : t('Sana göre bir grup bul')}</Text>
      </View>
      {!words.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.filters}>
        {filters.map(({ id, label, icon }) => <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: active === id }}
          onPress={() => { haptics.selection(); setFilter(id); setLimit(FEW); }} style={[styles.filter, active === id && styles.chosen]}>
          <Ionicons name={icon} size={17} color={active === id ? travel.pine : travel.muted} />
          <Text style={[styles.filterText, active === id && styles.activeLabel]}>{label}</Text>
        </Pressable>)}
      </ScrollView> : null}
      {!words.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.topics} accessibilityRole="tablist">
        {topics.map((id) => {
          const selected = id === selectedTopic;
          return <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected }} accessibilityLabel={t(groupTopics[id].label)} onPress={() => { haptics.selection(); setLimit(FEW); setTopic(selected ? undefined : id); }}
            style={({ pressed }) => [styles.topic, pressed && styles.pressed]}>
            <View style={[styles.topicRing, selected && styles.topicRingOn]}><Image source={groupTopics[id].small} resizeMode="cover" fadeDuration={0} accessible={false} style={styles.topicArt} /></View>
            <Text style={[styles.topicText, selected && styles.topicTextOn]} numberOfLines={2}>{t(groupTopics[id].label)}</Text>
          </Pressable>;
        })}
      </ScrollView> : null}
      <View style={styles.list}>{shown.map((group) => <GroupRow key={group.id} group={group} busy={busy.has(group.id)} onOpen={onOpen} onJoin={join} />)}</View>
      {!shown.length && !(words.length && own.length) ? <View>
        <Text style={styles.none}>{t(active === 'events' ? 'Buluşma bulunamadı.' : 'Bu aramaya uyan grup yok.')}</Text>
        {active !== 'all' || selectedTopic ? <Pressable accessibilityRole="button" style={styles.all} onPress={() => { setTopic(undefined); setFilter('all'); setLimit(FEW); }}>
          <Text style={styles.allText}>{t('Tümü')}</Text>
        </Pressable> : null}
      </View> : null}
      {shown.length < found.length ? <Pressable accessibilityRole="button" onPress={() => { haptics.selection(); setLimit(limit + FEW); }} style={({ pressed }) => [styles.all, pressed && styles.pressed]}>
        <Text style={styles.allText}>{tn('{n} grup daha göster', Math.min(FEW, found.length - shown.length))}</Text>
      </Pressable> : null}
    </View> : null}
  </View>;
});

const styles = StyleSheet.create({
  panel: { gap: 22, paddingBottom: 6 },
  section: { gap: 14 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  title: { flexShrink: 1, color: travel.ink, fontSize: 22, lineHeight: 28, fontWeight: '800', letterSpacing: -0.5 },
  bleed: { marginHorizontal: -16 },
  rail: { gap: 12, paddingHorizontal: 16 },
  topics: { gap: 6, paddingHorizontal: 12 },
  topic: { width: 72, alignItems: 'center', gap: 6 },
  topicRing: { padding: 3, borderRadius: 34, borderWidth: 2.5, borderColor: 'transparent' },
  topicArt: { width: 54, height: 54, borderRadius: 27 },
  topicRingOn: { borderColor: travel.pine },
  topicText: { color: travel.muted, fontSize: 12.5, lineHeight: 16, fontWeight: '600', textAlign: 'center' },
  topicTextOn: { color: travel.pine, fontWeight: '800' },
  list: { gap: 11 },
  none: { color: travel.muted, fontSize: 15, lineHeight: 21, textAlign: 'center', paddingVertical: 14 },
  all: { minHeight: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 23, backgroundColor: travel.mint },
  allText: { color: travel.pine, fontSize: 15, fontWeight: '800' },
  create: { overflow: 'hidden', borderRadius: 26, borderCurve: 'continuous', padding: 16, justifyContent: 'center', gap: 8, backgroundColor: pin('#092940'), direction: 'ltr' },
  image: { position: 'absolute', right: 0, top: 0, bottom: 0, width: '55%', height: 'auto' },
  badge: { position: 'absolute', right: 10, top: 10, width: 22, height: 22, borderRadius: 12, backgroundColor: pin('#092940') },
  createIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: pin('#FFFFFFEB') },
  createTitle: { color: pin('#FFEFCE'), fontSize: 19, lineHeight: 23, letterSpacing: -.45, fontWeight: '800', width: '53%' },
  tabletTitle: { fontSize: 26, lineHeight: 31 },
  filters: { paddingHorizontal: 16, gap: 7 },
  filter: { borderRadius: 23, minHeight: 44, paddingHorizontal: 14, alignItems: 'center', flexDirection: 'row', gap: 6, backgroundColor: travel.surface, borderWidth: 1, borderColor: travel.line },
  chosen: { backgroundColor: travel.mint, borderColor: travel.pine },
  filterText: { color: travel.ink, fontWeight: '700', fontSize: 14 },
  activeLabel: { color: travel.pine },
  pressed: { opacity: 0.68 },
  retry: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, borderRadius: 20, backgroundColor: travel.mint },
  retryText: { flexShrink: 1, color: travel.ink, fontSize: 15, fontWeight: '700' },
  loading: { paddingVertical: 44 },
});
