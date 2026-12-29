import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { ReactNode } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import type { ImageSourcePropType } from 'react-native';
import { useAuth } from '../../context/AuthContext';
import { t } from '../../i18n';
import type { IconName } from '../../icons';
import { haptics } from '../../services/haptics';
import { rootGlow } from '../screenGlow';
import { TravelButton, TravelMaterial, TravelScreen, travel } from '../TravelUI';

type Row = { icon: IconName; title: string; detail: string };
const pages: Record<'feed' | 'trips' | 'profile', { name: string; title: string; art: ImageSourcePropType; topColor: string; rows: Row[] }> = {
  feed: { name: 'Akış', title: 'Gezginlerin arasına katıl', art: require('../../../assets/experience/orvian-feed-swallow.webp'), topColor: '#F3F0FD', rows: [
    { icon: 'images-outline', title: 'Gönderiler', detail: 'Bulduğun yeri fotoğrafıyla ekle, gezginler görsün.' },
    { icon: 'chatbubbles-outline', title: 'Topluluk', detail: 'Gideceğin yeri orayı bilenlere sor.' },
    { icon: 'people-outline', title: 'Arkadaşlar', detail: 'Mesajlaş ve aynı geziyi birlikte planla.' },
  ] },
  trips: { name: 'Geziler', title: 'Gezilerini burada planla', art: require('../../../assets/experience/orvian-trips-mascot.webp'), topColor: '#F0EAFF', rows: [
    { icon: 'calendar-outline', title: 'Gün gün plan', detail: 'Durakları ekle, Orvian en uygun sıraya koysun.' },
    { icon: 'people-outline', title: 'Birlikte planla', detail: 'Arkadaşlarını ekle, herkes aynı planı görsün.' },
    { icon: 'sparkles-outline', title: "Orvian'a sor", detail: 'Kaç gün kalacağını yaz, planın hazır gelsin.' },
  ] },
  profile: { name: 'Profil', title: 'Gezgin profilini oluştur', art: require('../../../assets/experience/orvian-passport-clay.webp'), topColor: '#F0EAFF', rows: [
    { icon: 'ribbon-outline', title: 'Pasaport', detail: 'Her ziyaret bir damga, her şehir bir rozet olur.' },
    { icon: 'bookmark-outline', title: 'Kaydettiklerin', detail: 'Yerlerin, rotaların ve anıların tek yerde durur.' },
    { icon: 'cloud-done-outline', title: 'Yedek', detail: 'Telefonunu değiştirsen de gezilerin seninle gelir.' },
  ] },
};

/** Akış, Geziler ve Profil sekmesi, üye olmadan: bölümün ne sunduğunu söyler ve girişe götürür (services/accountGate.ts). */
export function GuestPage({ page, action }: { page: keyof typeof pages; action?: ReactNode }) {
  const { openSignIn } = useAuth();
  const { name, title, art, topColor, rows } = pages[page];
  return <TravelScreen title={t(name)} titleAfter={44} topColor={topColor} glow={rootGlow(page)} titleAction={action}>
    <View style={styles.page}>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={styles.screenTitle}>{t(name)}</Text>
        {action}
      </View>
      <View style={styles.card}>
        <TravelMaterial radius={28} />
        <Image source={art} accessible={false} resizeMode="contain" style={styles.artwork} />
        <Text accessibilityRole="header" style={styles.title}>{t(title)}</Text>
        <View style={styles.rows}>
          {rows.map((row) => <View key={row.title} style={styles.row}>
            <View style={styles.icon}><Ionicons name={row.icon} size={22} color={travel.pine} /></View>
            <View style={styles.copy}>
              <Text style={styles.rowTitle}>{t(row.title)}</Text>
              <Text style={styles.detail}>{t(row.detail)}</Text>
            </View>
          </View>)}
        </View>
        <TravelButton title={t('Giriş yap ya da hesap aç')} style={styles.button} onPress={() => { haptics.selection(); openSignIn(); }} />
      </View>
      <Text style={styles.note}>{t('Üye olmadan yerleri ve haritayı gezebilir, rota çıkarabilir ve üç yolculuk yapabilirsin.')}</Text>
    </View>
  </TravelScreen>;
}

const styles = StyleSheet.create({
  page: { gap: 14, paddingTop: 4 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 46 },
  screenTitle: { flex: 1, fontSize: 36, lineHeight: 42, fontWeight: '900', letterSpacing: -1.45, color: travel.ink, includeFontPadding: false },
  card: { padding: 20, borderRadius: 28, borderCurve: 'continuous', gap: 14 },
  artwork: { width: 138, height: 122, alignSelf: 'center' },
  title: { color: travel.ink, fontSize: 24, lineHeight: 29, fontWeight: '800', letterSpacing: -0.6, textAlign: 'center' },
  rows: { gap: 14, marginTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  icon: { width: 44, height: 44, borderRadius: 15, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', backgroundColor: travel.mint },
  copy: { flex: 1, gap: 1 },
  rowTitle: { color: travel.ink, fontSize: 16, lineHeight: 21, fontWeight: '700' },
  detail: { color: travel.muted, fontSize: 14, lineHeight: 19 },
  button: { marginTop: 6 },
  note: { color: travel.muted, fontSize: 13, lineHeight: 18, textAlign: 'center', paddingHorizontal: 18 },
});
