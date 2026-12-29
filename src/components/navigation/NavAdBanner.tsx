import { useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '../Pressable';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useCampaigns } from '../../data/houseAds';
import { t } from '../../i18n';
import { countSponsor } from '../../services/sponsorStats';
import { haptics } from '../../services/haptics';
import { useExternalLink } from '../ExternalLinkDialog';
import { Rise } from '../motion';
import { NavGlass } from './NavGlass';
import { useNavigationPalette } from './navTheme';

/*
 * DURAKTA KÜÇÜK REKLAM (15 Aralık 2026, kullanıcı: "araba durunca bazen reklam göstersin, alttaki panelin üstünde ufak
 * bir banner"). Güvenlik: yalnız araç en az 5 sn durunca (kırmızı ışık, trafik) belirir, araç kıpırdayınca (≥ 6 km/sa)
 * ya da 14 sn sonra kendiliğinden kalkar; iki gösterim arasında en az 4 dk. Ses yok, titreşim yok. Kampanya sunucudan
 * (bölgeye göre), yoksa Orvian'ın kendi "reklam ver" kartı.
 */
const STOP_MS = 5_000, SHOW_MS = 14_000, GAP_MS = 240_000;
let lastShown = 0;
let rotation = 0;

export function NavAdBanner({ stopped, province }: { stopped: boolean; province?: string }) {
  const nav = useNavigationPalette();
  const ads = useCampaigns(true, province);
  const requestLink = useExternalLink();
  const [shown, setShown] = useState<number | undefined>(undefined);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    if (!stopped) { setShown(undefined); return undefined; }
    if (Date.now() - lastShown < GAP_MS || !ads.length) return undefined;
    const timer = setTimeout(() => {
      lastShown = Date.now();
      setShown(rotation++ % ads.length);
      clearTimeout(hideTimer.current);
      hideTimer.current = setTimeout(() => setShown(undefined), SHOW_MS);
    }, STOP_MS);
    return () => clearTimeout(timer);
  }, [stopped, ads.length]);
  useEffect(() => () => clearTimeout(hideTimer.current), []);
  const ad = shown === undefined ? undefined : ads[shown % ads.length];
  const shownId = ad?.id;
  useEffect(() => { if (shownId) countSponsor(shownId, 'view'); }, [shownId]);
  if (!ad) return null;
  return <Rise><View style={[styles.banner, { borderColor: nav.hairline }]}>
    <NavGlass radius={18} />
    <Pressable accessibilityRole="link" accessibilityLabel={t('Reklam') + ': ' + ad.title} style={styles.body}
      onPress={() => { haptics.selection(); setShown(undefined); countSponsor(ad.id, 'web'); requestLink(ad.url); }}>
      <Image source={ad.source} style={styles.art} resizeMode="cover" accessible={false} />
      <View style={styles.text}>
        <View style={styles.row}>
          <Text style={[styles.tag, { color: nav.secondary, borderColor: nav.hairline }]}>{t('Reklam')}</Text>
          <Text numberOfLines={1} style={[styles.title, { color: nav.label }]}>{ad.title}</Text>
        </View>
        <Text numberOfLines={1} style={[styles.subtitle, { color: nav.secondary }]}>{ad.subtitle}</Text>
      </View>
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={t('Reklamı kapat')} hitSlop={10} style={styles.close}
      onPress={() => { haptics.selection(); setShown(undefined); }}>
      <Ionicons name="close" size={17} color={nav.secondary} />
    </Pressable>
  </View></Rise>;
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', alignItems: 'center', minHeight: 58, borderRadius: 18, borderCurve: 'continuous', borderWidth: 1,
    overflow: 'hidden', paddingLeft: 7, paddingRight: 4 },
  body: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7 },
  art: { width: 44, height: 44, borderRadius: 11 },
  text: { flex: 1, minWidth: 0, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tag: { fontSize: 10, fontWeight: '800', borderWidth: 1, borderRadius: 5, paddingHorizontal: 4, paddingVertical: 1, overflow: 'hidden' },
  title: { flex: 1, fontSize: 14, fontWeight: '800' },
  subtitle: { fontSize: 12, fontWeight: '600' },
  close: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
});
