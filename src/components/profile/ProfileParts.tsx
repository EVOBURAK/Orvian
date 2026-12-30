import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { GroupTopic } from '../../data/groupTopics';
import { t } from '../../i18n';
import type { IconName } from '../../icons';
import { haptics } from '../../services/haptics';
import { liquid } from '../liquid';
import { Pressable } from '../Pressable';
import { Scene } from '../Scene';
import { SlidingSelection } from '../SlidingSelection';
import { TravelButton, travel } from '../TravelUI';
import { JellyGlyph } from '../JellyIcon';

const { ink, muted, line } = travel;

/** Bölüm sekmeleri: simge ve altında kısa ad, seçilinin altında kayan çizgi. */
export function ProfileTabs<T extends string>({ items, value, accent, onChange }: {
  items: readonly { id: T; label: string; icon: IconName; iconOn: IconName }[]; value: T; accent: string; onChange: (next: T) => void;
}) {
  return <View style={styles.tabs} accessibilityRole="tablist">
    {items.map(({ id, label, icon, iconOn }) => {
      const selected = id === value;
      return <Pressable key={id} accessibilityRole="tab" accessibilityLabel={t(label)} accessibilityState={{ selected }}
        onPress={() => { if (!selected) haptics.selection(); onChange(id); }} style={styles.tab}>
        {selected ? <JellyGlyph name={iconOn} size={20} color={accent} autoPlay /> : <Ionicons name={icon} size={23} color={travel.faint} />}
        <Text style={[styles.tabText, selected && { color: accent, fontWeight: '800' }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{t(label)}</Text>
      </Pressable>;
    })}
    <SlidingSelection rail count={items.length} index={items.findIndex(({ id }) => id === value)} />
  </View>;
}

/** Sekme içindeki bölüm başlığı; sağında en çok bir eylem. */
export function SectionHeader({ title, note, action, icon, onAction }: { title: string; note?: string; action?: string; icon?: IconName; onAction?: () => void }) {
  return <View style={styles.header}>
    <Text accessibilityRole="header" style={styles.title}>{title}{note ? <Text style={styles.note}>{'  ' + note}</Text> : null}</Text>
    {action && onAction ? <Pressable accessibilityRole="button" accessibilityLabel={title + ', ' + action} hitSlop={6}
      onPress={() => { haptics.selection(); onAction(); }} style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
      {icon ? <Ionicons name={icon} size={17} color={travel.pine} /> : null}
      <Text style={styles.actionText}>{action}</Text>
    </Pressable> : null}
  </View>;
}

/** Boş bölüm: ne olduğunu söyler ve en çok bir eylem sunar. */
export function TabEmpty({ icon, scene, title, body, action, actionIcon, onAction }: {
  icon: IconName; scene?: GroupTopic; title: string; body: string; action?: string; actionIcon?: IconName; onAction?: () => void;
}) {
  return <View style={styles.empty}>
    {scene ? <Scene of={scene} /> : <View style={styles.emptyIcon}><JellyGlyph name={icon} size={30} color={travel.pine} /></View>}
    <Text accessibilityRole="header" style={styles.emptyTitle}>{title}</Text>
    <Text style={styles.emptyBody}>{body}</Text>
    {action && onAction ? <TravelButton title={action} icon={actionIcon} onPress={onAction} style={styles.emptyAction} /> : null}
  </View>;
}

/** Tek satırlık giriş kartı (pasaport gibi). */
export function EntryRow({ image, title, detail, onPress }: { image: ReactNode; title: string; detail: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={title + ', ' + detail} onPress={() => { haptics.selection(); onPress(); }}
    style={({ pressed }) => [styles.entry, pressed && styles.pressed]}>
    <View style={styles.entryImage}>{image}</View>
    <View style={styles.flex}>
      <Text style={styles.entryTitle}>{title}</Text>
      <Text style={styles.entryDetail}>{detail}</Text>
    </View>
    <Ionicons name="chevron-forward" size={19} color="#65567C" />
  </Pressable>;
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0, gap: 3 },
  pressed: { opacity: 0.65 },
  tabs: { flexDirection: 'row', marginTop: 18, borderBottomWidth: 1, borderColor: line },
  tab: { flex: 1, minWidth: 0, minHeight: 60, paddingTop: 7, paddingBottom: 10, paddingHorizontal: 2, alignItems: 'center', justifyContent: 'center', gap: 3 },
  tabText: { color: muted, fontSize: 12.5, lineHeight: 17, fontWeight: '600', textAlign: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 44 },
  title: { flexShrink: 1, color: ink, fontSize: 20, lineHeight: 26, fontWeight: '800', letterSpacing: -0.5 },
  note: { color: travel.faint, fontSize: 15, fontWeight: '700', letterSpacing: 0 },
  action: { ...liquid.quiet, flexShrink: 0, minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 14, borderRadius: 19 },
  actionText: { color: travel.pine, fontSize: 14, lineHeight: 18, fontWeight: '700' },
  empty: { alignItems: 'center', paddingHorizontal: 12, paddingTop: 26, paddingBottom: 12 },
  emptyIcon: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.mint, marginBottom: 14 },
  emptyTitle: { color: ink, fontSize: 21, lineHeight: 27, fontWeight: '800', letterSpacing: -0.5, textAlign: 'center' },
  emptyBody: { color: muted, fontSize: 15.5, lineHeight: 22, textAlign: 'center', marginTop: 5, maxWidth: 310 },
  emptyAction: { marginTop: 18, paddingHorizontal: 24 },
  // JourneyLink kartıyla aynı ölçüler: pasaport ve meydan okuması alt alta tek dil konuşur.
  entry: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 24, borderCurve: 'continuous', backgroundColor: '#FFFFFFED', borderWidth: 1, borderColor: '#E7E2F5' },
  entryImage: { width: 44, height: 44, borderRadius: 16, borderCurve: 'continuous', backgroundColor: '#F1EDFF', alignItems: 'center', justifyContent: 'center' },
  entryTitle: { color: ink, fontSize: 16, fontWeight: '800' },
  entryDetail: { color: muted, fontSize: 13, lineHeight: 18 },
});
