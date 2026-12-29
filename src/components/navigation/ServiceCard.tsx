import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '../Pressable';
import { formatDistance } from '../../i18n/routeUnits';
import { haptics } from '../../services/haptics';
import { serviceMeta } from '../../services/roadServices';
import type { RoadService } from '../../services/roadServices';
import { colors, radius, spacing } from '../../theme';
import { Rise, SpringPressable } from '../motion';
import { TravelMaterial } from '../TravelUI';
import { ButtonMaterial } from '../Glass';
import { NavGlass } from './NavGlass';
import { NavigationAppearance } from './navTheme';
import type { NavPalette } from './navTheme';

import { t, tx } from '../../i18n';
/**
 * YOL ÜSTÜ HİZMET KARTI (1 Aralık 2026): haritada ya da panelde bir benzinliğe, lokantaya, mola yerine veya şarj
 * noktasına dokununca açılır (eskiden harita yalnız oraya kayıyordu, hiçbir seçenek yoktu).
 *  - Ne olduğu: marka/ad, tür, "12 km ileride · yoldan 300 m", yakıt türleri, açılış saatleri, mutfak.
 *  - Ne yapılır: Durak ekle (navigasyonda rota hemen yeniden hesaplanır), Buraya git (planlamada varış olur),
 *    telefonu varsa Ara.
 */
export function ServiceCard({ service, added, along, palette, onAdd, onDestination, onClose }: {
  service: RoadService; added: boolean; along?: number;
  /** Navigasyonda panellerin renkleri; planlamada boş (arayüzün kendi camı ve renkleri). */
  palette?: NavPalette;
  onAdd: () => void; onDestination?: () => void; onClose: () => void;
}) {
  const meta = serviceMeta[service.kind];
  const ahead = along === undefined ? undefined : service.alongMeters - along;
  const where = [
    ahead === undefined ? undefined : ahead < -50 ? t('Geride kaldı') : ahead < 150 ? t('Şimdi yanında') : t('{d} ileride', { d: formatDistance(ahead) }),
    service.offsetMeters > 60 ? t('yoldan {d}', { d: formatDistance(service.offsetMeters) }) : t('yol kenarında'),
  ].filter(Boolean).join(' · ');
  const facts = [
    service.fuels?.length ? service.fuels.map((fuel) => t(fuel)).join(', ') : undefined,
    service.cuisine ? service.cuisine + (service.local ? ' · ' + t('yöresel') : '') : service.local ? t('Yöresel lezzet') : undefined,
    service.openingHours ? (service.openingHours === '24/7' ? t('7/24 açık') : service.openingHours) : undefined,
  ].filter(Boolean) as string[];
  const ink = { color: palette?.label ?? colors.ink }, muted = { color: palette?.secondary ?? colors.muted };
  const soft = { backgroundColor: palette?.raised ?? colors.paperDeep };
  const onMain = palette?.onBlue ?? colors.onDark;
  const title = service.brand && service.brand !== service.name ? service.brand : service.name;
  const subtitle = service.brand && service.brand !== service.name ? service.name : meta.label;

  return <Rise><View style={styles.card} accessibilityLiveRegion="polite">
    {palette ? <NavigationAppearance.Provider value={palette}><NavGlass radius={radius.xl} /></NavigationAppearance.Provider> : <TravelMaterial radius={radius.xl} floating />}
    <View style={styles.head}>
      <View style={[styles.icon, { backgroundColor: meta.color }]}><Ionicons name={meta.icon} size={22} color={colors.onDark} /></View>
      <View style={styles.flex}>
        <Text style={[styles.title, ink]} numberOfLines={1}>{tx(title)}</Text>
        <Text style={[styles.sub, muted]} numberOfLines={1}>{tx(subtitle)}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Kartı kapat')} hitSlop={10} onPress={onClose} style={[styles.close, soft]}>
        <Ionicons name="close" size={18} color={muted.color} />
      </Pressable>
    </View>
    <View style={styles.whereRow}>
      <Ionicons name="navigate-circle" size={16} color={ink.color} />
      <Text style={[styles.where, ink]} numberOfLines={1}>{tx(where)}</Text>
    </View>
    {facts.length ? <View style={styles.facts}>{facts.map((fact) => <Text key={fact} style={[styles.fact, ink, soft]} numberOfLines={1}>{tx(fact)}</Text>)}</View> : null}
    <View style={styles.actions}>
      <SpringPressable accessibilityRole="button" accessibilityState={{ selected: added }} disabled={added}
        onPress={() => { haptics.success(); onAdd(); }} style={[styles.primary, palette && { backgroundColor: palette.blue }, added && styles.primaryDone]}>
        {palette ? null : <ButtonMaterial radius={16} live={!added} />}
        <Ionicons name={added ? 'checkmark' : 'add'} size={18} color={onMain} />
        <Text style={[styles.primaryText, { color: onMain }]}>{added ? t('Durak eklendi') : t('Durak ekle')}</Text>
      </SpringPressable>
      {onDestination ? <Pressable accessibilityRole="button" onPress={() => { haptics.selection(); onDestination(); }} style={[styles.secondary, soft]}>
        <Ionicons name="flag" size={16} color={ink.color} />
        <Text style={[styles.secondaryText, ink]}>{t('Buraya git')}</Text>
      </Pressable> : null}
      {service.phone ? <Pressable accessibilityRole="button" accessibilityLabel={t('Ara: {phone}', { phone: service.phone })}
        onPress={() => { void Linking.openURL('tel:' + service.phone!.replace(/[^\d+]/g, '')).catch(() => undefined); }} style={[styles.round, soft]}>
        <Ionicons name="call" size={17} color={ink.color} />
      </Pressable> : null}
    </View>
  </View></Rise>;
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  card: { padding: spacing.md, gap: 10, borderRadius: radius.xl, borderCurve: 'continuous', boxShadow: '0px 6px 22px #00000038' },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  icon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 18, fontWeight: '800' },
  sub: { fontSize: 13, fontWeight: '600', marginTop: 1 },
  close: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  whereRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  where: { flex: 1, fontSize: 15, fontWeight: '700' },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  fact: { overflow: 'hidden', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8, fontSize: 12, fontWeight: '600' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  primary: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 48, borderRadius: 16, borderCurve: 'continuous' },
  primaryDone: { opacity: 0.62 },
  primaryText: { fontSize: 16, fontWeight: '800' },
  secondary: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48, paddingHorizontal: 14, borderRadius: 16 },
  secondaryText: { fontSize: 15, fontWeight: '700' },
  round: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
