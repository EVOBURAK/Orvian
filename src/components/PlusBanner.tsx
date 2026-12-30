import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, Text, View } from 'react-native';
import { usePremium } from '../context/PremiumContext';
import type { PlusFeature, QuotaFeature } from '../data/plus';
import { currentLocale, t, tn } from '../i18n';
import { haptics } from '../services/haptics';
import { openPlus, usePlusLeft } from '../services/plusGate';
import { PlusBadge, plusCover } from './PlusBadge';
import { Pressable } from './Pressable';
import { travel } from './TravelUI';

/** "14 Ocak'a kadar" gibi tek satırlık üyelik durumu. */
export function membershipText({ until, renews }: { until?: number; renews: boolean }) {
  if (!until) return t('Üyeliğin etkin');
  const date = new Date(until).toLocaleDateString(currentLocale(), { day: 'numeric', month: 'long', year: 'numeric' });
  return t(renews ? 'Üyeliğin etkin · {date} tarihinde yenilenir' : 'Üyeliğin etkin · {date} tarihinde biter', { date });
}

/** Orvian Plus kartı: Ayarlar'da üyelik durumu, Profil'de (`invite`) yalnız üye olmayana davet. Üyelik ekranları kapalıysa görünmez. */
export function PlusBanner({ invite = false }: { invite?: boolean }) {
  const { active, shown, membership } = usePremium();
  if (active ? invite : !shown) return null;
  return <Pressable accessibilityRole="button" onPress={() => { haptics.selection(); openPlus(); }} style={({ pressed }) => pressed && styles.pressed}>
    <LinearGradient colors={plusCover} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.banner}>
      <PlusBadge size={34} />
      <View style={styles.copy}>
        <Text style={styles.title}>Orvian Plus</Text>
        <Text style={styles.detail}>{active ? membershipText(membership) : t('Altın rozet, yeni haritalar, sınırsız garaj')}</Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color="#FFFFFF" />
    </LinearGradient>
  </Pressable>;
}

const quotaText: Record<QuotaFeature, string> = {
  ask: 'Bu hafta {n} ücretsiz soru hakkın kaldı',
  roadTime: 'Bu hafta {n} ücretsiz hesap hakkın kaldı',
  bestTime: 'Bu hafta {n} ücretsiz hesap hakkın kaldı',
  newTrip: 'Bu ay {n} ücretsiz gezi planın kaldı',
  fills: 'Bu ay {n} ücretsiz dolum hakkın kaldı',
};
/** Ücretsiz hesapta kalan hak; işin düğmesinin yanında durur, dolmadan haber verir. Plus'ta görünmez. */
export function PlusQuota({ feature }: { feature: QuotaFeature }) {
  const left = usePlusLeft(feature);
  if (left === undefined) return null;
  return <Pressable accessibilityRole="button" accessibilityHint={t('Orvian Plus’ı incele')} onPress={() => { haptics.selection(); openPlus(left ? 'page' : feature); }}
    hitSlop={10} style={({ pressed }) => [styles.quota, pressed && styles.pressed]}>
    <PlusBadge size={15} />
    <Text style={styles.quotaText}>{left ? tn(quotaText[feature], left) : t('Ücretsiz hakkın doldu')}</Text>
  </Pressable>;
}
/** Yalnız Plus'ta olan işin düğmesinin altında durur: dokunmadan önce ne olduğunu söyler. Sınır uygulanmıyorsa görünmez. */
export function PlusOnly({ feature }: { feature: PlusFeature }) {
  const { limited } = usePremium();
  if (!limited) return null;
  return <Pressable accessibilityRole="button" accessibilityHint={t('Orvian Plus’ı incele')} onPress={() => openPlus(feature)} hitSlop={10}
    style={({ pressed }) => [styles.quota, pressed && styles.pressed]}>
    <PlusBadge size={15} />
    <Text style={styles.quotaText}>{t('Orvian Plus üyelerine özel')}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', alignItems: 'center', gap: 13, padding: 16, borderRadius: 26, borderCurve: 'continuous' },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: travel.inverse, fontSize: 18, lineHeight: 23, fontWeight: '800', letterSpacing: -0.3 },
  detail: { color: '#D6E4FB', fontSize: 14, lineHeight: 19 },
  quota: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 5 },
  quotaText: { color: travel.muted, fontSize: 13.5, lineHeight: 18, fontWeight: '600', flexShrink: 1 },
  pressed: { opacity: 0.75 },
});
