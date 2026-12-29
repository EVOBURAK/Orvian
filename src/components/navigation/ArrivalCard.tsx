import { Scout } from '../AnimatedArtwork';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '../Pressable';
import { formatDistance, formatDuration, speedUnit } from '../../i18n/routeUnits';
import { driveTotals, monthStart, useDriveLog } from '../../services/driveLog';
import { haptics } from '../../services/haptics';
import { useTrafficShare } from '../../services/traffic';
import { radius, spacing } from '../../theme';
import { Rise, SpringPressable } from '../motion';
import { NavSymbol } from './NavSymbol';
import { NavGlass } from './NavGlass';
import { navCard, navDay, navNight, navShadow, useNavigationPalette } from './navTheme';
import type { NavPalette } from './navTheme';

import { t, tn, tx } from '../../i18n';
/*
 * VARIŞ (1 Aralık 2026): üstte büyük "Vardın" kartı, altta yolculuk özeti ve eylemler:
 * gittim olarak işaretle (pasaport damgası), çevreyi keşfet (haritada Keşif'e geçer), bitir.
 */
type Props = {
  trip: { startedAt: number; travelledMeters: number };
  visited?: boolean;
  /** Kısa bilgi satırı (ör. araçla varınca "Park yerin kaydedildi"). */
  note?: string;
  /** Araçlı yolculuk: anonim trafik katkısı daha önce sorulmadıysa bir kez sorulur. */
  askTraffic?: boolean;
  onMarkVisited?: () => void;
  onExplore?: () => void;
  onWalkLastLeg?: () => void;
  onExit: () => void;
};

export function ArrivalBanner({ destination }: { destination: string }) {
  const nav = useNavigationPalette();
  const styles = arrivalStyles(nav);
  return <Rise><View style={styles.banner} accessibilityLiveRegion="polite" accessible accessibilityLabel={t('Vardın') + ': ' + destination}>
    <NavGlass radius={26} />
    <Scout scene="summit" size={56}/>
    <View style={styles.flex}>
      <Text style={styles.bannerTitle}>{t('Vardın')}</Text>
      <Text style={styles.bannerText} numberOfLines={2}>{tx(destination)}</Text>
    </View>
  </View></Rise>;
}

export function ArrivalCard({ trip, visited, note, askTraffic, onMarkVisited, onExplore, onWalkLastLeg, onExit }: Props) {
  const nav = useNavigationPalette();
  const styles = arrivalStyles(nav);
  // Süre varış anında donar: eskiden her çizimde Date.now() alınıyor, beklerken ortalama hız düşüyordu.
  const [arrivedAt] = useState(() => Date.now());
  const elapsed = Math.max(0, (arrivedAt - trip.startedAt) / 1000);
  const ink = nav.label;
  const muted = nav.secondary;
  const { drives } = useDriveLog();
  const month = driveTotals(drives, monthStart());
  return <Rise><View style={styles.card}>
    <NavGlass radius={27} />
    <Text accessibilityRole="header" style={[styles.title, { color: ink }]}>{t('Yolculuk özeti')}</Text>
    <View style={styles.stats}>
      <Stat label={t('Süre')} value={formatDuration(elapsed)} ink={ink} muted={muted} />
      <Stat label={t('Yol')} value={formatDistance(trip.travelledMeters)} ink={ink} muted={muted} />
      <Stat label={t('Ort. hız')} value={elapsed > 60 ? Math.round((trip.travelledMeters / elapsed) * 3.6) + ' ' + speedUnit() : '–'} ink={ink} muted={muted} />
    </View>
    {month.count > 1 ? <Text style={[styles.month, { color: muted }]}>{tn('Bu ay {n} yolculuk · {distance} · {duration}', month.count, { distance: formatDistance(month.meters), duration: formatDuration(month.seconds) })}</Text> : null}
    {note ? <View style={styles.note}>
      <View style={styles.noteBadge}><Text style={styles.noteBadgeText}>{t('P')}</Text></View>
      <Text style={[styles.noteText, { color: muted }]}>{tx(note)}</Text>
    </View> : null}
    {askTraffic ? <TrafficShareAsk /> : null}
    {onWalkLastLeg && <Pressable accessibilityRole="button" onPress={onWalkLastLeg} style={[styles.secondary, { flex: 0, minHeight: 46 }]}>
      <Ionicons name="walk-outline" size={20} color={nav.blue} />
      <Text style={styles.secondaryText}>{t('Park ettim · Yürüyerek devam et')}</Text>
    </Pressable>}
    <View style={styles.actions}>
      {onMarkVisited ? <Pressable accessibilityRole="button" accessibilityLabel={visited ? t('Gittim olarak işaretlendi') : t('Gittim olarak işaretle')} onPress={() => { haptics.selection(); onMarkVisited(); }}
        style={({ pressed }) => [styles.secondary, visited && styles.visited, pressed && styles.pressed]}>
        <Ionicons name={visited ? 'checkmark-circle' : 'flag-outline'} size={18} color={visited ? nav.green : nav.blue} />
        <Text style={styles.secondaryText}>{visited ? t('İşaretlendi') : t('Gittim')}</Text>
      </Pressable> : null}
      {onExplore ? <Pressable accessibilityRole="button" onPress={() => { haptics.selection(); onExplore(); }}
        style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}>
        <NavSymbol name="compass" size={18} color={nav.blue} />
        <Text style={styles.secondaryText}>{t('Çevreyi keşfet')}</Text>
      </Pressable> : null}
    </View>
    <SpringPressable accessibilityRole="button" onPress={() => { haptics.medium(); onExit(); }} style={styles.exit}>
      <Image source={require('../../../assets/animations/finish.png')} accessible={false} fadeDuration={0}
        style={{width:24,height:24,tintColor:nav.onBlue}}/>
      <Text style={styles.exitText}>{t('Bitir')}</Text>
    </SpringPressable>
  </View></Rise>;
}

/** Trafik katkısı izni: iki seçenek de aynı ağırlıkta, yanıt ne olursa olsun bir daha sorulmaz. */
function TrafficShareAsk() {
  const nav = useNavigationPalette();
  const styles = arrivalStyles(nav);
  const [share, setShare, loaded] = useTrafficShare();
  if (!loaded || share !== null) return null;
  const answer = (value: boolean) => { haptics.selection(); setShare(value); };
  return <View style={styles.ask}>
    <Text style={styles.askTitle}>{t('Trafiği birlikte görelim')}</Text>
    <Text style={styles.askText}>{t('Araç kullanırken yaklaşık konumun ve hızın, kimliğin olmadan trafik haritasına eklensin mi? Ayarlar’dan istediğin an kapatabilirsin.')}</Text>
    <View style={styles.actions}>
      {([[false, 'Şimdi değil'], [true, 'Katıl']] as const).map(([value, label]) => <Pressable key={label} accessibilityRole="button" onPress={() => answer(value)}
        style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}>
        <Text style={styles.secondaryText}>{t(label)}</Text>
      </Pressable>)}
    </View>
  </View>;
}

function Stat({ label, value, ink, muted }: { label: string; value: string; ink: string; muted: string }) {
  const styles = arrivalStyles(useNavigationPalette());
  return <View style={styles.stat}><Text style={[styles.statValue, { color: ink }]}>{tx(value)}</Text><Text style={[styles.statLabel, { color: muted }]}>{tx(label)}</Text></View>;
}

function makeStyles(nav: NavPalette) { return StyleSheet.create({
  month: { fontSize: 13, fontWeight: '600', textAlign: 'center', fontVariant: ['tabular-nums'] },
  note: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  noteBadge: { width: 24, height: 24, borderRadius: 7, backgroundColor: nav.raised, alignItems: 'center', justifyContent: 'center' },
  noteBadgeText: { color: nav.blue, fontSize: 14, fontWeight: '800' },
  noteText: { flex: 1, fontSize: 14, lineHeight: 19 },
  flex: { flex: 1, minWidth: 0 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 13, padding: 13, borderRadius: 26, borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth, borderColor: nav.hairline, overflow: 'hidden', ...navCard(nav) },
  bannerTitle: { color: nav.label, fontSize: 31, fontWeight: '900', letterSpacing: -0.9 },
  bannerText: { fontSize: 16, fontWeight: '600', color: nav.secondary, marginTop: 1 },
  card: { borderRadius: 27, borderCurve: 'continuous', padding: spacing.md, gap: spacing.sm, overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth, borderColor: nav.hairline, ...navCard(nav) },
  title: { fontSize: 17, fontWeight: '800' },
  stats: { flexDirection: 'row', paddingVertical: 9, borderRadius: 17, backgroundColor: nav.raised },
  stat: { flex: 1, alignItems: 'center' },
  statValue: { fontSize: 19, fontWeight: '800', fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 12, fontWeight: '600' },
  actions: { flexDirection: 'row', gap: spacing.xs },
  ask: { gap: 8, padding: 12, borderRadius: 17, borderCurve: 'continuous', backgroundColor: nav.raised },
  askTitle: { color: nav.label, fontSize: 15, fontWeight: '800' },
  askText: { color: nav.secondary, fontSize: 14, lineHeight: 19 },
  secondary: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 46, paddingHorizontal: 8, borderRadius: radius.pill, borderWidth: 1, borderColor: nav.hairline, backgroundColor: nav.raised },
  visited: { borderColor: nav.green },
  pressed: { backgroundColor: nav.pressed },
  secondaryText: { color: nav.label, fontSize: 14, fontWeight: '700', flexShrink: 1 },
  exit: { flexDirection:'row', gap:10, paddingHorizontal:12, minHeight: 52, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: nav.blue },
  exitText: { fontSize: 17, fontWeight: '800', color: nav.onBlue },
});
}

const dayStyles = makeStyles(navDay);
const nightStyles = makeStyles(navNight);
const arrivalStyles = (nav: NavPalette) => nav === navNight ? nightStyles : dayStyles;
