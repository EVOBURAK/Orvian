import { Ionicons } from '@react-native-vector-icons/ionicons';
import { memo, useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { usePremium } from '../../context/PremiumContext';
import { groupTopics, topicIds, type GroupTopic } from '../../data/groupTopics';
import { normalizeSearch } from '../../data/searchCatalog';
import { t, tn, tx } from '../../i18n';
import { Alert } from '../../services/appAlert';
import { haptics } from '../../services/haptics';
import { groupAbout, groupName, setMembership, type Group, type useGroups } from '../../services/social/groups';
import { PlusCorner } from '../PlusBadge';
import { Pressable } from '../Pressable';
import { travel } from '../TravelUI';
import { GroupCard, GroupRow } from './GroupParts';
import { JellyIcon } from '../JellyIcon';

const FEW = 6;

/** Akış › Gruplar: üyesi olduğun gruplar, konuya göre keşif ve grup kurma. Altında grupların paylaşımları akar. */
export const GroupsPanel = memo(function GroupsPanel({ mine, groups, failed, load, query, onOpen, onCreate }: Pick<ReturnType<typeof useGroups>, 'mine' | 'groups' | 'failed' | 'load'> & {
  query: string; onOpen: (group: Group) => void; onCreate: () => void;
}) {
  const { limited } = usePremium();
  const [topic, setTopic] = useState<GroupTopic>();
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState<string>();
  const words = useMemo(() => normalizeSearch(query).split(' ').filter(Boolean), [query]);
  const matches = useCallback((group: Group) => {
    if (!words.length) return true;
    const text = normalizeSearch([groupName(group), groupAbout(group), group.city, t(groupTopics[group.topic as GroupTopic]?.label ?? '')].filter(Boolean).join(' '));
    return words.every((word) => text.includes(word));
  }, [words]);
  const own = useMemo(() => (mine ?? []).filter(matches), [matches, mine]);
  const found = useMemo(() => (groups ?? []).filter((group) => (!topic || group.topic === topic) && matches(group)), [groups, matches, topic]);
  const topics = useMemo(() => topicIds.filter((id) => groups?.some((group) => group.topic === id)), [groups]);
  const join = useCallback((group: Group) => {
    haptics.light();
    setBusy(group.id);
    setMembership(group.id, !group.role).then((next) => {
      haptics.success();
      if (next?.role === 'pending') Alert.alert(t('İstek gönderildi'), t('Yönetici onaylayınca haber vereceğiz.'));
    }).catch((problem: unknown) => Alert.alert(t('Olmadı'), problem instanceof Error ? tx(problem.message) : t('Tekrar dene.'))).finally(() => setBusy(undefined));
  }, []);

  if (!mine) return failed ? <Pressable accessibilityRole="button" onPress={() => { void load(); }} style={styles.retry}>
    <Ionicons name="cloud-offline-outline" size={19} color={travel.pine} /><Text style={styles.retryText}>{t('Gruplar yüklenemedi · Tekrar dene')}</Text>
  </Pressable> : <ActivityIndicator accessibilityLabel={t('Yükleniyor…')} color={travel.pine} style={styles.loading} />;
  const shown = all || words.length || topic ? found : found.slice(0, FEW);
  return <View style={styles.panel}>
    {own.length ? <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.title}>{t('Grupların')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.rail}>
        {own.map((group) => <GroupCard key={group.id} group={group} onOpen={onOpen} />)}
      </ScrollView>
    </View> : null}
    {!words.length ? <Pressable accessibilityRole="button" onPress={() => { haptics.selection(); onCreate(); }} style={({ pressed }) => [styles.create, pressed && styles.pressed]}>
      <View style={styles.createIcon}><JellyIcon name="Plus" size={36} />{limited ? <PlusCorner /> : null}</View>
      <View style={styles.flex}>
        <Text style={styles.createTitle}>{t('Kendi grubunu kur')}</Text>
        <Text style={styles.createText}>{t('Ekibini topla, buluşma günü belirle.')}</Text>
      </View>
      <Ionicons name="chevron-forward" size={19} color={travel.muted} />
    </Pressable> : null}
    {groups?.length ? <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.title}>{own.length ? t('Yeni gruplar keşfet') : t('Sana göre bir grup bul')}</Text>
      {!words.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.topics} accessibilityRole="tablist">
        {topics.map((id) => {
          const selected = id === topic;
          return <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected }} accessibilityLabel={t(groupTopics[id].label)} onPress={() => { haptics.selection(); setTopic(selected ? undefined : id); }}
            style={({ pressed }) => [styles.topic, pressed && styles.pressed]}>
            <View style={[styles.topicRing, selected && styles.topicRingOn]}><Image source={groupTopics[id].small} resizeMode="cover" fadeDuration={0} accessible={false} style={styles.topicArt} /></View>
            <Text style={[styles.topicText, selected && styles.topicTextOn]} numberOfLines={2}>{t(groupTopics[id].label)}</Text>
          </Pressable>;
        })}
      </ScrollView> : null}
      <View style={styles.list}>{shown.map((group) => <GroupRow key={group.id} group={group} busy={busy === group.id} onOpen={onOpen} onJoin={join} />)}</View>
      {!shown.length ? <Text style={styles.none}>{t('Bu aramaya uyan grup yok.')}</Text> : null}
      {shown.length < found.length ? <Pressable accessibilityRole="button" onPress={() => { haptics.selection(); setAll(true); }} style={({ pressed }) => [styles.all, pressed && styles.pressed]}>
        <Text style={styles.allText}>{tn('{n} grup daha göster', found.length - shown.length)}</Text>
      </Pressable> : null}
    </View> : null}
  </View>;
});

const styles = StyleSheet.create({
  panel: { gap: 22, paddingBottom: 6 },
  section: { gap: 14 },
  title: { color: travel.ink, fontSize: 22, lineHeight: 28, fontWeight: '800', letterSpacing: -0.5 },
  bleed: { marginHorizontal: -16 },
  rail: { gap: 12, paddingHorizontal: 16 },
  topics: { gap: 6, paddingHorizontal: 12 },
  topic: { width: 78, alignItems: 'center', gap: 6 },
  topicRing: { padding: 3, borderRadius: 34, borderWidth: 2.5, borderColor: 'transparent' },
  topicRingOn: { borderColor: travel.pine },
  topicArt: { width: 58, height: 58, borderRadius: 29 },
  topicText: { color: travel.muted, fontSize: 12.5, lineHeight: 16, fontWeight: '600', textAlign: 'center' },
  topicTextOn: { color: travel.pine, fontWeight: '800' },
  list: { gap: 17 },
  none: { color: travel.muted, fontSize: 15, lineHeight: 21, textAlign: 'center', paddingVertical: 14 },
  all: { minHeight: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 23, backgroundColor: travel.mint },
  allText: { color: travel.pine, fontSize: 15, fontWeight: '800' },
  create: { flexDirection: 'row', alignItems: 'center', gap: 13, padding: 14, borderRadius: 26, borderCurve: 'continuous', backgroundColor: travel.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  createIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.mint },
  createTitle: { color: travel.ink, fontSize: 17, lineHeight: 22, fontWeight: '800', letterSpacing: -0.2 },
  createText: { color: travel.muted, fontSize: 14, lineHeight: 19 },
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.68 },
  retry: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, borderRadius: 20, backgroundColor: travel.mint },
  retryText: { flexShrink: 1, color: travel.ink, fontSize: 15, fontWeight: '700' },
  loading: { paddingVertical: 44 },
});
