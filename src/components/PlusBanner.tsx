import { LinearGradient } from 'expo-linear-gradient';
import { Image, StyleSheet, Text, View } from 'react-native';
import { dual, pin } from '../appearance/darkColors';
import { usePremium } from '../context/PremiumContext';
import { quotaText, type PlusFeature, type QuotaFeature } from '../data/plus';
import { currentLocale, t, tn } from '../i18n';
import { isRTL } from '../i18n/direction';
import { haptics } from '../services/haptics';
import { openPlus, usePlusLeft } from '../services/plusGate';
import { PlusBadge } from './PlusBadge';
import { deep, scenes } from './plus/vitrin/look';
import { useTrialDays } from './plus/vitrin/PlusSpot';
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
  const { active, shown, limited, membership } = usePremium();
  const days = useTrialDays(limited);
  if (active ? invite : !shown) return null;
  return <Pressable accessibilityRole="button" onPress={() => { haptics.selection(); openPlus(); }} style={({ pressed }) => [styles.banner, pressed && styles.pressed]}>
    <View style={styles.bannerArt}><Image source={scenes.cover} accessible={false} fadeDuration={0} resizeMode="cover" style={styles.bannerImage} /></View>
    <LinearGradient pointerEvents="none" colors={[deep.page, pin('#082D39E6'), deep.clear]} locations={[0, 0.48, 0.92]} start={{ x: isRTL ? 1 : 0, y: 0 }} end={{ x: isRTL ? 0 : 1, y: 0 }} style={StyleSheet.absoluteFill} />
    <View style={styles.copy}>
      <View style={styles.brand}><PlusBadge size={20} /><Text style={styles.title}>Orvian Plus</Text></View>
      <Text style={styles.detail}>{active ? membershipText(membership) : t('Sınırsız plan, kendi motorunla yakıt hesabı, yeni haritalar')}</Text>
      {active ? null : <View style={styles.cta}><Text style={styles.ctaText} numberOfLines={1} adjustsFontSizeToFit>{days ? tn('{n} gün ücretsiz dene', days) : t('Orvian Plus’ı incele')}</Text></View>}
    </View>
  </Pressable>;
}

/** Ücretsiz hesapta kalan hak; işin düğmesinin yanında durur, dolmadan haber verir. Plus'ta görünmez. */
export function PlusQuota({ feature }: { feature: QuotaFeature }) {
  const left = usePlusLeft(feature);
  if (left === undefined) return null;
  return <Pressable accessibilityRole="button" accessibilityHint={t('Orvian Plus’ı incele')} onPress={() => { haptics.selection(); openPlus(left ? 'page' : feature); }}
    hitSlop={10} style={({ pressed }) => [styles.quota, pressed && styles.pressed]}>
    <PlusBadge size={15} />
    <Text style={[styles.quotaText, left <= 1 && styles.quotaLow]}>{left ? tn(quotaText[feature], left) : t('Ücretsiz hakkın doldu')}</Text>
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
  banner: { minHeight: 132, justifyContent: 'center', borderRadius: 28, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: deep.page },
  /** Çizim sağ yarıda, konusu ortada: metnin altına girmez. */
  bannerArt: { position: 'absolute', end: 0, top: 0, bottom: 0, width: '52%', overflow: 'hidden' },
  bannerImage: { width: '100%', height: undefined, aspectRatio: 2 / 3, marginTop: '-10%' },
  copy: { width: '66%', gap: 4, paddingVertical: 16, paddingStart: 18 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  title: { flexShrink: 1, color: deep.ink, fontSize: 19, lineHeight: 24, fontWeight: '800', letterSpacing: -0.3 },
  detail: { color: deep.soft, fontSize: 14, lineHeight: 19 },
  cta: { alignSelf: 'flex-start', maxWidth: '100%', minHeight: 34, justifyContent: 'center', marginTop: 7, paddingHorizontal: 14, borderRadius: 17, backgroundColor: deep.gold },
  ctaText: { color: deep.onGold, fontSize: 14, lineHeight: 18, fontWeight: '800' },
  quota: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 5 },
  quotaText: { color: travel.muted, fontSize: 13.5, lineHeight: 18, fontWeight: '600', flexShrink: 1 },
  /** Son hak ya da dolmuş hak: göze çarpar. */
  quotaLow: { color: dual('#B4470B', '#FFB27A') },
  pressed: { opacity: 0.75 },
});
