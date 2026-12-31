import { useCallback, useEffect, useState } from 'react';
import { Image, Keyboard, StyleSheet, Text, View } from 'react-native';
import { countLimits, quotas, quotaText, type PlusFeature, type QuotaFeature } from '../../data/plus';
import { currentLocale, t, tn } from '../../i18n';
import { isNavigationRunning } from '../../navigation/chrome';
import { haptics } from '../../services/haptics';
import { showNotice } from '../../services/inAppNotice';
import { openPlus, plusHosts, plusMoments, plusSpent, renewsOn, type PlusMomentKind } from '../../services/plusGate';
import { PlusBadge } from '../PlusBadge';
import { Pressable } from '../Pressable';
import { TravelButton, travel } from '../TravelUI';
import { GateCard } from './GateCard';

/*
 * PLUS KARTI: ücretsiz sınır dolunca alttan açılır (services/plusGate.ts). Önce ne olduğunu ve ücretsiz ne yapılabileceğini
 * söyler, "incele" deyince aynı kartta üyelik sayfası açılır. Üyelik sayfası uygulamanın her yerinde bu karttır (`openPlus()`).
 */
const copy: Record<PlusFeature, { title: string; n?: number; detail: string }> = {
  ask: { title: 'Bu haftaki {n} ücretsiz sorunu kullandın', n: quotas.ask.n, detail: 'Beklemeden sormak için Orvian Plus’a geç.' },
  newTrip: { title: 'Bu ayki {n} ücretsiz gezi planını kullandın', n: quotas.newTrip.n, detail: 'Orvian Plus’ta istediğin kadar gezi planlarsın. Var olan gezilerin açık kalır.' },
  prep: { title: 'Gezi hazırlığı', detail: 'Bavulunu hazırla, günlük bütçeni hesapla.' },
  dayPlan: { title: 'Sana özel gün planı Orvian Plus’ta', detail: 'Gününü zevkine, saatine ve yola göre Orvian dizer. Rotayı kendin çizmek her zaman ücretsiz.' },
  roadTime: { title: 'Bu haftaki {n} ücretsiz hesabını kullandın', n: quotas.roadTime.n, detail: 'Rota ve navigasyon her zaman ücretsiz.' },
  bestTime: { title: 'Bu haftaki {n} ücretsiz hesabını kullandın', n: quotas.bestTime.n, detail: 'Yol boyu hava ve uyarılar her zaman ücretsiz.' },
  trips: { title: 'Ücretsiz hesapta {n} gezi planlanır', n: countLimits.trips, detail: 'Biten geziler sayılmaz. Yenisi için birini sil ya da Orvian Plus’a geç.' },
  offline: { title: 'Ücretsiz hesapta {n} bölge indirilir', n: countLimits.offline, detail: 'Yeni bölge için eskisini sil ya da Orvian Plus’a geç.' },
  garage: { title: 'Ücretsiz hesapta garajda {n} araç durur', n: countLimits.garage, detail: 'Bütün araçlarını ayrı ayrı izlemek için Orvian Plus’a geç.' },
  carDetails: { title: 'Aracının motoru Orvian Plus’ta', detail: 'Motor tipi, hacim, vites ve gerçek tüketiminle hesaplanır; LPG’li araçta gaz ve benzin ayrı. Ücretsiz hesapta ortalama araç kullanılır.' },
  fills: { title: 'Bu ayki {n} ücretsiz dolumunu yazdın', n: quotas.fills.n, detail: 'Orvian Plus’ta her dolumu yazarsın. Yazdıkların yerinde kalır.' },
  report: { title: 'Bütün yolculukların bir arada', detail: 'Geçmiş ayların raporu ve tablo dosyası Orvian Plus’ta.' },
  voice: { title: 'Ücretsiz hesapta sesli mesaj 1 dakika', detail: 'Orvian Plus’ta 3 dakikaya kadar konuşabilirsin.' },
  files: { title: 'Gezini dosya olarak al', detail: 'Plan dosyası ve GPX durakları Orvian Plus’ta.' },
  groups: { title: 'Grup kurmak Orvian Plus’ta', detail: 'Gruplara katılmak, yazmak ve buluşmalara gitmek herkese ücretsiz.' },
  looks: { title: 'Bu görünüm Orvian Plus’ta', detail: 'Üyelikle bütün haritalar, araç renkleri, kapaklar ve rota renkleri açılır.' },
};
const mascot = require('../../../assets/experience/orvian-profile-mascot.webp');

export function PlusGateHost() {
  const [feature, setFeature] = useState<PlusFeature | 'page'>();
  const [moment, setMoment] = useState<PlusMomentKind>();
  useEffect(() => plusHosts.add((next) => { Keyboard.dismiss(); haptics.selection(); setFeature(next); }), []);
  useEffect(() => plusSpent.add(warnQuota), []);
  useEffect(() => plusMoments.add((next) => { Keyboard.dismiss(); setMoment(next); }), []);
  const close = useCallback(() => setFeature(undefined), []);
  // Kutlama bitince üyelik sayfası da kapanmış olur: kişi doğruca uygulamaya döner. İptalde sayfa altta kalır.
  const closeMoment = useCallback(() => { setMoment((kind) => { if (kind === 'welcome') setFeature(undefined); return undefined; }); }, []);
  return <>
    {feature ? <PlusCard key={feature} feature={feature} onClosed={close} /> : null}
    {moment ? <Moment key={moment} kind={moment} onClosed={closeMoment} /> : null}
  </>;
}

/** Ekran ancak gerektiğinde yüklenir (PlusPage ile aynı sebep: açılışı ağırlaştırmasın, içe aktarma döngüsü olmasın). */
function Moment(props: { kind: PlusMomentKind; onClosed: () => void }) {
  const { PlusMoment } = require('../plus/PlusMoment') as typeof import('../plus/PlusMoment');
  return <PlusMoment {...props} />;
}

/** "5 Ocak Pazartesi" */
const renewDate = (feature: keyof typeof quotas) => renewsOn(feature).toLocaleDateString(currentLocale(), { day: 'numeric', month: 'long', weekday: 'long' });

/** Hak azalınca üstten kısa bir uyarı: kaç tane kaldığı ve ne zaman yenileneceği. Önce işin sonucu ekrana gelir, kapanan pencere kapanır. */
function warnQuota({ feature, left }: { feature: QuotaFeature; left: number }) {
  setTimeout(() => {
    if (isNavigationRunning()) return;
    const { title, n } = copy[feature];
    showNotice({ id: ['plus', feature, renewsOn(feature).getTime(), left].join(':'), plus: true,
      title: left ? tn(quotaText[feature], left) : t(title, { n: n ?? 0 }),
      detail: t('Ücretsiz hakkın yenilenir: {date}', { date: renewDate(feature) }),
      onPress: () => openPlus(left ? 'page' : feature) });
  }, 900);
}

function PlusCard({ feature, onClosed }: { feature: PlusFeature | 'page'; onClosed: () => void }) {
  const [plans, setPlans] = useState(feature === 'page');
  const text = copy[feature === 'page' ? 'looks' : feature];
  const title = t(text.title, text.n === undefined ? undefined : { n: text.n });
  // Sayfa yasal metinler için pencere açar; pencere de bu kartı içerir. Döngü olmasın diye gerekince yüklenir.
  if (plans) {
    const { PlusVitrin } = require('../plus/vitrin/PlusVitrin') as typeof import('../plus/vitrin/PlusVitrin');
    return <PlusVitrin key="sayfa" onClosed={onClosed} />;
  }
  return <GateCard title={title} onClosed={onClosed} footer={(close) => <>
    <TravelButton title={t('Orvian Plus’ı incele')} onPress={() => { haptics.selection(); setPlans(true); }} />
    <Pressable accessibilityRole="button" onPress={close} style={({ pressed }) => [styles.later, pressed && styles.pressed]}>
      <Text style={styles.laterText}>{t('Şimdi değil')}</Text>
    </Pressable>
  </>}>
    <View>
      <Image source={mascot} accessible={false} resizeMode="contain" style={styles.art} />
      <View pointerEvents="none" style={styles.badge}><PlusBadge size={44} /></View>
    </View>
    <Text accessibilityRole="header" style={styles.title}>{title}</Text>
    <Text style={styles.detail}>{t(text.detail)}</Text>
    {feature in quotas ? <Text style={styles.renews}>{t('Ücretsiz hakkın yenilenir: {date}', { date: renewDate(feature as keyof typeof quotas) })}</Text> : null}
  </GateCard>;
}

const styles = StyleSheet.create({
  art: { width: 148, height: 132, marginTop: 4, marginBottom: 12 },
  badge: { position: 'absolute', right: 6, bottom: 12 },
  title: { color: travel.ink, fontSize: 25, lineHeight: 31, fontWeight: '800', letterSpacing: -0.6, textAlign: 'center' },
  detail: { color: travel.muted, fontSize: 16, lineHeight: 22, textAlign: 'center', marginTop: 6, maxWidth: 400 },
  renews: { color: travel.ink, fontSize: 15, lineHeight: 21, fontWeight: '600', textAlign: 'center', marginTop: 10 },
  later: { minHeight: 46, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  laterText: { color: travel.muted, fontSize: 16, fontWeight: '600' },
  pressed: { opacity: 0.6 },
});
