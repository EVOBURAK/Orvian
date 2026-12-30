import { useCallback, useEffect, useState } from 'react';
import { Image, Keyboard, StyleSheet, Text, View } from 'react-native';
import { countLimits, dailyLimits, type PlusFeature } from '../../data/plus';
import { t } from '../../i18n';
import { haptics } from '../../services/haptics';
import { plusHosts } from '../../services/plusGate';
import { PlusBadge } from '../PlusBadge';
import { Pressable } from '../Pressable';
import { TravelButton, travel } from '../TravelUI';
import { GateCard } from './GateCard';

/*
 * PLUS KARTI: ücretsiz sınır dolunca alttan açılır (services/plusGate.ts). Önce ne olduğunu ve ücretsiz ne yapılabileceğini
 * söyler, "incele" deyince aynı kartta üyelik sayfası açılır. Üyelik sayfası uygulamanın her yerinde bu karttır (`openPlus()`).
 */
const copy: Record<PlusFeature, { title: string; n?: number; detail: string }> = {
  ask: { title: 'Bugünkü {n} ücretsiz sorunu kullandın', n: dailyLimits.ask, detail: 'Hakkın yarın yenilenir. Beklemeden sormak için Orvian Plus’a geç.' },
  dayPlan: { title: 'Bugünkü {n} ücretsiz planını kullandın', n: dailyLimits.dayPlan, detail: 'Hakkın yarın yenilenir. Rotayı kendin çizmek her zaman ücretsiz.' },
  roadTime: { title: 'Bugünkü {n} ücretsiz hesabını kullandın', n: dailyLimits.roadTime, detail: 'Hakkın yarın yenilenir. Rota ve navigasyon her zaman ücretsiz.' },
  bestTime: { title: 'Bugünkü {n} ücretsiz hesabını kullandın', n: dailyLimits.bestTime, detail: 'Hakkın yarın yenilenir. Yol boyu hava ve uyarılar her zaman ücretsiz.' },
  trips: { title: 'Ücretsiz hesapta {n} gezi planlanır', n: countLimits.trips, detail: 'Biten geziler sayılmaz. Yenisi için birini sil ya da Orvian Plus’a geç.' },
  offline: { title: 'Ücretsiz hesapta {n} bölge indirilir', n: countLimits.offline, detail: 'Yeni bölge için eskisini sil ya da Orvian Plus’a geç.' },
  garage: { title: 'Ücretsiz hesapta garajda {n} araç durur', n: countLimits.garage, detail: 'Bütün araçlarını ayrı ayrı izlemek için Orvian Plus’a geç.' },
  fills: { title: 'Ücretsiz hesapta {n} dolum kaydedilir', n: countLimits.fills, detail: 'Yakıt defterinin tamamı Orvian Plus’ta.' },
  report: { title: 'Bütün yolculukların bir arada', detail: 'Geçmiş ayların raporu ve tablo dosyası Orvian Plus’ta.' },
  voice: { title: 'Ücretsiz hesapta sesli mesaj 1 dakika', detail: 'Orvian Plus’ta 3 dakikaya kadar konuşabilirsin.' },
  files: { title: 'Gezini dosya olarak al', detail: 'Plan dosyası ve GPX durakları Orvian Plus’ta.' },
  looks: { title: 'Bu görünüm Orvian Plus’ta', detail: 'Üyelikle bütün haritalar, araç renkleri, kapaklar ve rota renkleri açılır.' },
};
const mascot = require('../../../assets/experience/orvian-profile-mascot.webp');

export function PlusGateHost() {
  const [feature, setFeature] = useState<PlusFeature | 'page'>();
  useEffect(() => plusHosts.add((next) => { Keyboard.dismiss(); haptics.selection(); setFeature(next); }), []);
  const close = useCallback(() => setFeature(undefined), []);
  return feature ? <PlusCard key={feature} feature={feature} onClosed={close} /> : null;
}

function PlusCard({ feature, onClosed }: { feature: PlusFeature | 'page'; onClosed: () => void }) {
  const [plans, setPlans] = useState(feature === 'page');
  const text = copy[feature === 'page' ? 'looks' : feature];
  const title = t(text.title, text.n === undefined ? undefined : { n: text.n });
  // PremiumPanel yasal metinler için pencere açar; pencere de bu kartı içerir. Döngü olmasın diye gerekince yüklenir.
  const { PremiumPanel } = plans ? require('../PremiumPanel') as typeof import('../PremiumPanel') : {};
  return <GateCard key={plans ? 'sayfa' : 'kart'} full={plans} title={plans ? 'Orvian Plus' : title} onClosed={onClosed} footer={(close) => <>
    {plans ? null : <TravelButton title={t('Orvian Plus’ı incele')} onPress={() => { haptics.selection(); setPlans(true); }} />}
    <Pressable accessibilityRole="button" onPress={close} style={({ pressed }) => [styles.later, pressed && styles.pressed]}>
      <Text style={styles.laterText}>{t(plans ? 'Kapat' : 'Şimdi değil')}</Text>
    </Pressable>
  </>}>
    {PremiumPanel ? <View style={styles.panel}><PremiumPanel /></View> : <>
      <View>
        <Image source={mascot} accessible={false} resizeMode="contain" style={styles.art} />
        <View pointerEvents="none" style={styles.badge}><PlusBadge size={44} /></View>
      </View>
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      <Text style={styles.detail}>{t(text.detail)}</Text>
    </>}
  </GateCard>;
}

const styles = StyleSheet.create({
  panel: { alignSelf: 'stretch', paddingTop: 8 },
  art: { width: 148, height: 132, marginTop: 4, marginBottom: 12 },
  badge: { position: 'absolute', right: 6, bottom: 12 },
  title: { color: travel.ink, fontSize: 25, lineHeight: 31, fontWeight: '800', letterSpacing: -0.6, textAlign: 'center' },
  detail: { color: travel.muted, fontSize: 16, lineHeight: 22, textAlign: 'center', marginTop: 6, maxWidth: 400 },
  later: { minHeight: 46, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  laterText: { color: travel.muted, fontSize: 16, fontWeight: '600' },
  pressed: { opacity: 0.6 },
});
