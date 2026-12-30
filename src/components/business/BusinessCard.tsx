import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect } from 'react';
import { Image, Linking, StyleSheet, Text, View } from 'react-native';
import { pin } from '../../appearance/darkColors';
import { t } from '../../i18n';
import type { IconName } from '../../icons';
import { haptics } from '../../services/haptics';
import { openWebUrl } from '../../services/safeUrl';
import { countSponsor } from '../../services/sponsorStats';
import { businessKind, type BusinessProfile } from '../../services/social/accounts';
import { liquid } from '../liquid';
import { AccountBadge } from '../PlusBadge';
import { Pressable } from '../Pressable';
import { TravelPanel, travel } from '../TravelUI';

export type BusinessTarget = { name: string; latitude: number; longitude: number };

/**
 * İşletme profilinin kartı (30 Aralık 2026): türü, tanıtımı, adresi, saatleri ve ulaşma düğmeleri. `memberId` verilirse
 * görülme ve dokunmalar sayılır (yalnız adet, kimin yaptığı gitmez); kendi profilinde ve önizlemede verilmez.
 */
export function BusinessCard({ business, plus, memberId, onDirections }: { business: BusinessProfile; plus?: boolean; memberId?: string; onDirections?: (target: BusinessTarget) => void }) {
  const kind = businessKind(business.kind);
  const { phone, url, point } = business;
  const count = (event: 'view' | 'route' | 'web' | 'call') => { if (memberId) countSponsor('biz-' + memberId, event); };
  useEffect(() => { if (memberId) countSponsor('biz-' + memberId, 'view'); }, [memberId]);
  const actions = [
    point && onDirections ? { icon: 'navigate' as IconName, label: t('Yol tarifi'), primary: true, run: () => { count('route'); onDirections({ name: business.name, ...point }); } } : undefined,
    phone ? { icon: 'call' as IconName, label: t('Ara'), run: () => { count('call'); void Linking.openURL('tel:' + phone.replace(/[^+\d]/g, '')).catch(() => undefined); } } : undefined,
    url ? { icon: 'globe-outline' as IconName, label: t('Web sitesi'), run: () => { count('web'); openWebUrl(url); } } : undefined,
  ].filter((item) => item !== undefined);
  return <TravelPanel style={styles.card}>
    <View style={styles.head}>
      {business.logo ? <Image source={{ uri: business.logo }} style={styles.logo} resizeMode="cover" accessible={false} />
        : <View style={styles.icon}><Ionicons name={kind.icon} size={24} color={travel.pine} /></View>}
      <View style={styles.flex}>
        <View style={styles.title}><Text accessibilityRole="header" style={styles.name}>{business.name}</Text><AccountBadge of={{ biz: business.kind, plus }} size={20} explain /></View>
        <Text style={styles.kind}>{t(kind.label)}</Text>
      </View>
    </View>
    {business.about ? <Text style={styles.about}>{business.about}</Text> : null}
    {business.address ? <Line icon="location-outline" text={business.address} /> : null}
    {business.hours ? <Line icon="time-outline" text={business.hours} /> : null}
    {actions.length ? <View style={styles.actions}>
      {actions.map((item) => <Pressable key={item.label} accessibilityRole="button" onPress={() => { haptics.light(); item.run(); }}
        style={({ pressed }) => [styles.action, item.primary ? liquid.primary : liquid.quiet, pressed && styles.pressed]}>
        <Ionicons name={item.icon} size={18} color={item.primary ? travel.inverse : travel.pine} />
        <Text style={[styles.actionText, item.primary && styles.inverse]} numberOfLines={2}>{item.label}</Text>
      </Pressable>)}
    </View> : null}
  </TravelPanel>;
}

function Line({ icon, text }: { icon: IconName; text: string }) {
  return <View style={styles.line}><Ionicons name={icon} size={18} color={travel.pine} /><Text style={styles.lineText}>{text}</Text></View>;
}

const styles = StyleSheet.create({
  card: { padding: 16, gap: 11, borderRadius: 26 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  logo: { width: 56, height: 56, borderRadius: 18, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line, backgroundColor: pin('#FFFFFF') },
  icon: { width: 50, height: 50, borderRadius: 17, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', backgroundColor: travel.mint },
  flex: { flex: 1, minWidth: 0 },
  title: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { flexShrink: 1, color: travel.ink, fontSize: 18, lineHeight: 23, fontWeight: '800', letterSpacing: -0.3 },
  kind: { color: travel.muted, fontSize: 14.5, lineHeight: 20, fontWeight: '600' },
  about: { color: travel.ink, fontSize: 15.5, lineHeight: 22 },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 9 },
  lineText: { flex: 1, color: travel.muted, fontSize: 15, lineHeight: 20 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 3 },
  action: { flex: 1, minHeight: 48, paddingHorizontal: 8, paddingVertical: 7, borderRadius: 24, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  actionText: { flexShrink: 1, color: travel.pine, fontSize: 15, lineHeight: 19, fontWeight: '700', textAlign: 'center' },
  inverse: { color: travel.inverse },
  pressed: { opacity: 0.67 },
});
