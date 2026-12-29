import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useCallback, useEffect, useState } from 'react';
import { Image, Keyboard, StyleSheet, Text, View } from 'react-native';
import type { ImageSourcePropType } from 'react-native';
import { t } from '../../i18n';
import type { IconName } from '../../icons';
import { accountHosts, onAccountGate, openAccountScreen } from '../../services/accountGate';
import type { AccountFeature } from '../../services/accountGate';
import { haptics } from '../../services/haptics';
import { Pressable } from '../Pressable';
import { TravelButton, travel } from '../TravelUI';
import { GateCard } from './GateCard';

/*
 * HESAP KARTI: hesap isteyen bir işe üye olmadan dokununca alttan açılır; ne işe yaradığını söyler, girişe götürür.
 */
const art = {
  explorer: require('../../../assets/experience/orvian-profile-mascot.webp'),
  trips: require('../../../assets/experience/orvian-trips-mascot.webp'),
  passport: require('../../../assets/experience/orvian-passport-clay.webp'),
  planner: require('../../../assets/experience/veroya-trips-planner.webp'),
  swallow: require('../../../assets/experience/orvian-feed-swallow.webp'),
  arrival: require('../../../assets/experience/orvian-arrival.webp'),
  assistant: require('../../../assets/animations/guide/compass-still.webp'),
  tools: require('../../../assets/animations/guide/tools-still.webp'),
} satisfies Record<string, ImageSourcePropType>;

const copy: Record<AccountFeature, { art: keyof typeof art; title: string; detail: string }> = {
  save: { art: 'planner', title: 'Beğendiğin yerleri sakla', detail: 'Kaydettiklerin hesabında durur, yeni telefonunda da seni bekler.' },
  visited: { art: 'passport', title: 'Gittiğin yerleri pasaportuna işle', detail: 'Her ziyaret bir damga, her şehir bir rozet olur.' },
  plan: { art: 'trips', title: 'Gününü Orvian planlasın', detail: 'Durakları seçer, gerçek yol süresine göre sıraya koyar.' },
  trips: { art: 'trips', title: 'Gezilerini burada planla', detail: 'Gün gün planla, arkadaşlarınla birlikte düzenle.' },
  assistant: { art: 'assistant', title: "Orvian'a sor", detail: 'Aklındaki geziyi yaz; plan, güzergâh ve yer önerisi gelsin.' },
  navigation: { art: 'arrival', title: 'Üç yolculuğunu tamamladın', detail: 'Navigasyona devam etmek için hesabını aç, ücretsiz.' },
  offline: { art: 'planner', title: 'Bölgeyi telefonuna indir', detail: 'İnternetin çekmediği yerde de yerler ve fotoğraflar yanında olsun.' },
  spots: { art: 'arrival', title: 'Ev, iş ve park yerin hazır dursun', detail: 'Tek dokunuşla yol tarifi al, aracını nereye bıraktığını unutma.' },
  ar: { art: 'explorer', title: 'Yönünü kamerada gör', detail: 'Yürürken oklar sokağın üstünde belirir.' },
  tools: { art: 'tools', title: 'Gezgin araçlarını aç', detail: 'Sesli rehber, altın saat, cep sözlüğü ve daha fazlası.' },
  share: { art: 'swallow', title: 'Kendi keşfini paylaş', detail: 'Bulduğun yeri fotoğrafıyla ekle, gezginler görsün.' },
  journey: { art: 'passport', title: '81 ili gezmeye başla', detail: 'Görevler, şehir rozetleri ve yıllık özetin seni bekliyor.' },
  profile: { art: 'explorer', title: 'Gezgin profilini oluştur', detail: 'Adını, fotoğrafını ve kapağını seç; gezdikçe pasaportun dolsun.' },
};
const benefits: { icon: IconName; text: string }[] = [
  { icon: 'cloud-done-outline', text: 'Kayıtların ve gezilerin yedeklenir' },
  { icon: 'sparkles-outline', text: 'Orvian’a sor, gününü planlat' },
  { icon: 'people-outline', text: 'Arkadaşlarını ekle, herkes aynı planı görsün.' },
];

onAccountGate(() => { Keyboard.dismiss(); haptics.selection(); });

export function AccountGateHost() {
  const [feature, setFeature] = useState<AccountFeature>();
  useEffect(() => accountHosts.add(setFeature), []);
  const close = useCallback(() => setFeature(undefined), []);
  return feature ? <AccountCard key={feature} feature={feature} onClosed={close} /> : null;
}

function AccountCard({ feature, onClosed }: { feature: AccountFeature; onClosed: () => void }) {
  const text = copy[feature];
  return <GateCard title={t(text.title)} onClosed={onClosed} footer={(close) => <>
    <TravelButton title={t('Giriş yap ya da hesap aç')} onPress={() => { haptics.selection(); openAccountScreen(); }} />
    <Pressable accessibilityRole="button" onPress={close} style={({ pressed }) => [styles.later, pressed && styles.pressed]}>
      <Text style={styles.laterText}>{t('Şimdi değil')}</Text>
    </Pressable>
  </>}>
    <Image source={art[text.art]} accessible={false} resizeMode="contain" style={styles.art} />
    <Text accessibilityRole="header" style={styles.title}>{t(text.title)}</Text>
    <Text style={styles.detail}>{t(text.detail)}</Text>
    <View style={styles.benefits}>
      {benefits.map((item) => <View key={item.icon} style={styles.benefit}>
        <View style={styles.icon}><Ionicons name={item.icon} size={18} color={travel.pine} /></View>
        <Text style={styles.benefitText}>{t(item.text)}</Text>
      </View>)}
    </View>
  </GateCard>;
}

const styles = StyleSheet.create({
  art: { width: 148, height: 132, marginTop: 4, marginBottom: 10 },
  title: { color: travel.ink, fontSize: 26, lineHeight: 32, fontWeight: '800', letterSpacing: -0.7, textAlign: 'center' },
  detail: { color: travel.muted, fontSize: 16, lineHeight: 22, textAlign: 'center', marginTop: 6, maxWidth: 400 },
  benefits: { alignSelf: 'stretch', gap: 10, marginTop: 20, padding: 16, borderRadius: 24, borderCurve: 'continuous', backgroundColor: travel.ice },
  benefit: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: { width: 34, height: 34, borderRadius: 12, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  benefitText: { flex: 1, color: travel.ink, fontSize: 15, lineHeight: 20, fontWeight: '600' },
  later: { minHeight: 46, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  laterText: { color: travel.muted, fontSize: 16, fontWeight: '600' },
  pressed: { opacity: 0.6 },
});
