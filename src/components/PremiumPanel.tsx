import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { PurchasesPackage } from 'react-native-purchases';
import { useEffect, useState } from 'react';
import { Image, Linking, Platform, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable } from './Pressable';
import { usePremium } from '../context/PremiumContext';
import { spacing } from '../theme';
import { TravelButton, TravelPanel, travel } from './TravelUI';
import { LegalSheet } from './LegalSheet';
import type { LegalKind } from '../data/legal';
import { countLimits, dailyLimits, plannedPrices, plusDailyAsks, plusLooks } from '../data/plus';
import { carColors } from '../services/garage';
import { mapLooks } from './map/mapLooks';
import { PlusGift } from './PlusGift';
import { PlusShowcase } from './PlusShowcase';
import type { IconName } from '../icons';
import { PlusBadge, plusCover } from './PlusBadge';
import { membershipText } from './PlusBanner';

import { t, tn, tx } from '../i18n';
type Row = { icon: IconName; title: string; free: string; plus?: string };
/** Ücretsiz ile Plus'ın farkı; sayılar uygulanan sınırların kendisinden gelir (data/plus.ts). `plus` yoksa sınırsız. */
function comparison(): Array<{ title: string; rows: Row[] }> {
  const daily = (n: number) => t('Günde {n}', { n });
  const has = t('Var');
  return [
    { title: t('Plan ve yapay zekâ'), rows: [
      { icon: 'sparkles-outline', title: t('Orvian’a sor'), free: daily(dailyLimits.ask) },
      { icon: 'today-outline', title: t('Otomatik gün planı'), free: daily(dailyLimits.dayPlan) },
      { icon: 'alarm-outline', title: t('En iyi kalkış saati'), free: daily(dailyLimits.bestTime) },
      { icon: 'speedometer-outline', title: t('Yol süresi araçları'), free: daily(dailyLimits.roadTime) },
      { icon: 'briefcase-outline', title: t('Planlanan gezi'), free: String(countLimits.trips) },
      { icon: 'download-outline', title: t('Çevrimdışı bölge'), free: String(countLimits.offline) },
      { icon: 'document-text-outline', title: t('Gezi dosyası ve GPX'), free: '–', plus: has },
    ] },
    { title: t('Araç ve yol'), rows: [
      { icon: 'car-sport-outline', title: t('Garajdaki araç'), free: String(countLimits.garage) },
      { icon: 'water-outline', title: t('Yakıt defteri'), free: t('{n} dolum', { n: countLimits.fills }) },
      { icon: 'stats-chart-outline', title: t('Sürüş raporu ve tablo'), free: t('Bu ay'), plus: t('Hepsi') },
    ] },
    { title: t('Görünüm'), rows: [
      { icon: 'map-outline', title: t('Harita görünümü'), free: String(free(Object.keys(mapLooks), plusLooks.mapLook)), plus: String(Object.keys(mapLooks).length) },
      { icon: 'brush-outline', title: t('Araç rengi'), free: String(free(Object.keys(carColors), plusLooks.carColor)), plus: String(Object.keys(carColors).length) },
      { icon: 'color-palette-outline', title: t('Bütün kapak ve rota renkleri'), free: '–', plus: has },
    ] },
    { title: t('Topluluk'), rows: [
      { icon: 'checkmark-circle-outline', title: t('Mavi tik'), free: '–', plus: has },
      { icon: 'mic-outline', title: t('Sesli mesaj'), free: t('{n} dk', { n: 1 }), plus: t('{n} dk', { n: 3 }) },
      { icon: 'gift-outline', title: t('Arkadaşına 7 gün hediye'), free: '–', plus: t('Ayda 1') },
      { icon: 'eye-off-outline', title: t('Banner ve sesli reklam yok'), free: '–', plus: has },
    ] },
  ];
}
const free = (ids: string[], locked: (id: string) => boolean) => ids.filter((id) => !locked(id)).length;
const mascot = require('../../assets/experience/orvian-profile-mascot.webp');
const privacyUrl = process.env.EXPO_PUBLIC_VEYORA_PRIVACY_URL;
const termsUrl = process.env.EXPO_PUBLIC_VEYORA_TERMS_URL
  || (Platform.OS === 'ios' ? 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/' : undefined);

function periodLabel(period?: string | null) {
  const interval = /^P(\d+)([DWMY])$/.exec(period ?? '');
  if (!interval) return undefined;
  const [, amount, unit] = interval;
  const labels: Record<string, string> = { D: '{n} gün', W: '{n} hafta', M: '{n} ay', Y: '{n} yıl' };
  return tn(labels[unit], Number(amount));
}

/** Yıllık planın aylığa göre kazancı (yüzde); aylık plan yoksa ya da fark küçükse gösterilmez. */
function yearlySaving(plans: readonly PurchasesPackage[], plan: PurchasesPackage) {
  const monthly = plans.find((item) => item.product.subscriptionPeriod === 'P1M')?.product;
  const perMonth = plan.product.subscriptionPeriod === 'P1Y' ? plan.product.price / 12 : 0;
  if (!monthly || !perMonth || monthly.currencyCode !== plan.product.currencyCode) return undefined;
  const saving = Math.round((1 - perMonth / monthly.price) * 100);
  return saving >= 5 ? saving : undefined;
}

export function PremiumPanel() {
  const store = usePremium();
  const { loadPlans, status } = store;
  const [plans, setPlans] = useState<PurchasesPackage[]>();
  const [selectedId, setSelectedId] = useState<string>();
  const [plansError, setPlansError] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [retry, setRetry] = useState(0);
  const [legal, setLegal] = useState<LegalKind | null>(null);
  const sections = comparison();

  useEffect(() => {
    if (status !== 'ready') return;
    let current = true;
    setPlans(undefined);
    setPlansError(false);
    void loadPlans().then((items) => {
      if (!current) return;
      setPlans(items);
      setSelectedId(items.find((plan) => plan.product.subscriptionPeriod === 'P1M')?.identifier ?? items[0]?.identifier);
    }).catch(() => { if (current) setPlansError(true); });
    return () => { current = false; };
  }, [status, loadPlans, retry]);

  const selected = plans?.find((plan) => plan.identifier === selectedId);
  const period = periodLabel(selected?.product.subscriptionPeriod);

  async function buy() {
    if (!selected) return;
    setFeedback('');
    try {
      const active = await store.buy(selected);
      if (active === true) setFeedback('Orvian Plus etkin.');
      else if (active === false) setFeedback('Mağaza erişimi henüz doğrulamadı. Satın alımları geri yükleyebilirsin.');
    } catch {
      setFeedback('Satın alma tamamlanamadı. Mağaza bağlantını kontrol edip yeniden dene.');
    }
  }

  async function restore() {
    setFeedback('');
    try {
      const active = await store.restore();
      setFeedback(active ? 'Orvian Plus geri yüklendi.' : 'Bu mağaza hesabında etkin Orvian Plus aboneliği bulunamadı.');
    } catch {
      setFeedback('Satın alımlar geri yüklenemedi. Biraz sonra tekrar dene.');
    }
  }

  return <View style={styles.body}>
    <LinearGradient colors={plusCover} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.cover}>
      <View style={styles.copy}>
        <View style={styles.titleRow}>
          <Text accessibilityRole="header" style={styles.title}>Orvian Plus</Text>
          <PlusBadge size={27} />
        </View>
        <Text style={styles.subtitle}>{store.active ? membershipText(store.membership) : t('Haritanı giydir, garajını kur, sınırlara takılmadan gez.')}</Text>
      </View>
      <Image source={mascot} accessible={false} resizeMode="contain" style={styles.mascot} />
    </LinearGradient>
    <PlusShowcase />
    {store.active ? <PlusGift /> : null}
    <TravelPanel style={styles.table}>
      <View style={styles.row}>
        <View style={styles.copy} />
        <View style={styles.cell}><Text style={[styles.value, styles.head]}>{t('Ücretsiz')}</Text></View>
        <View style={[styles.cell, styles.plusCell, styles.plusTop]}><Text style={[styles.value, styles.plusValue]}>Plus</Text></View>
      </View>
      {sections.map((section, at) => <View key={section.title}>
        <View style={styles.row}>
          <Text style={styles.section}>{section.title}</Text>
          <View style={styles.cell} />
          <View style={[styles.cell, styles.plusCell]} />
        </View>
        {section.rows.map((row, index) => <View key={row.title} accessible style={styles.row}
          accessibilityLabel={row.title + '. ' + t('Ücretsiz') + ': ' + (row.free === '–' ? t('Yok') : row.free) + '. Plus: ' + (row.plus ?? t('Sınırsız'))}>
          <View style={styles.feature}>
            <Ionicons name={row.icon} size={19} color={travel.pine} />
            <Text style={[styles.label, styles.shrink]}>{row.title}</Text>
          </View>
          <View style={styles.cell}><Text style={styles.value}>{row.free}</Text></View>
          <View style={[styles.cell, styles.plusCell, at === sections.length - 1 && index === section.rows.length - 1 && styles.plusBottom]}>
            <Text style={[styles.value, styles.plusValue]}>{row.plus ?? t('Sınırsız')}</Text>
          </View>
        </View>)}
      </View>)}
    </TravelPanel>
    <Text style={styles.status}>{t('Harita, arama, rota, navigasyon, yol uyarıları, mesajlar ve acil durum araçları herkese ücretsiz ve sınırsız.')}</Text>

    {store.active ? <TravelButton secondary icon="settings-outline" title={t('Üyeliği yönet')}
      onPress={() => { void store.manage().catch(() => setFeedback('Üyelik ayarları açılamadı. Mağaza hesabını kontrol et.')); }} />
    : status === 'preview' ? <>
      <View style={styles.plans}>
        {plannedPrices.map((plan) => <View key={plan.id} accessible style={[styles.plan, plan.id === 'P1Y' && styles.planSelected]}>
          <Ionicons name={plan.id === 'P1Y' ? 'star' : 'calendar-outline'} size={21} color={travel.pine} />
          <View style={styles.copy}>
            <Text style={styles.label}>{t(plan.title)}</Text>
            {'monthly' in plan ? <Text style={styles.status}>{t('ayda {price}', { price: plan.monthly })}</Text> : null}
          </View>
          <View style={styles.cost}>
            <Text style={styles.price}>{plan.price}</Text>
            {'saving' in plan ? <Text style={styles.saving}>{t('%{n} kazanç', { n: plan.saving })}</Text> : null}
          </View>
        </View>)}
      </View>
      <TravelButton title={t('Çok yakında')} icon="time-outline" disabled onPress={() => undefined} />
      <Text style={styles.status}>{t('Orvian Plus çok yakında açılıyor. O güne kadar bütün özellikler herkese ücretsiz ve sınırsız.')}</Text>
    </>
    : status === 'error' ? <TravelButton secondary title={t('Mağazaya yeniden bağlan')} icon="refresh" onPress={store.reconnect} />
    : plansError ? <TravelButton secondary title={t('Planları yeniden yükle')} icon="refresh" onPress={() => setRetry((value) => value + 1)} />
    : !plans ? <Text accessibilityLiveRegion="polite" style={styles.status}>{t('Mağaza planları yükleniyor…')}</Text>
    : plans.length === 0 ? <Text style={styles.status}>{t('Mağazada şu anda bir abonelik planı bulunamadı.')}</Text>
    : <>
      <View style={styles.plans}>
        {plans.map((plan) => {
          const checked = selectedId === plan.identifier;
          const saving = yearlySaving(plans, plan);
          return <Pressable key={plan.identifier} accessibilityRole="radio" accessibilityState={{ checked, disabled: store.busy }}
            disabled={store.busy} style={[styles.plan, checked && styles.planSelected]} onPress={() => setSelectedId(plan.identifier)}>
            <Ionicons name={checked ? 'radio-button-on' : 'radio-button-off'} size={21} color={travel.ink} />
            <View style={styles.copy}>
              <Text style={styles.label}>{plan.product.title}</Text>
              <Text style={styles.status}>{[periodLabel(plan.product.subscriptionPeriod) ?? t('Abonelik'),
                plan.product.subscriptionPeriod === 'P1Y' && plan.product.pricePerMonthString ? t('ayda {price}', { price: plan.product.pricePerMonthString }) : ''].filter(Boolean).join(' · ')}</Text>
            </View>
            <View style={styles.cost}>
              <Text style={styles.price}>{plan.product.priceString}</Text>
              {saving ? <Text style={styles.saving}>{t('%{n} kazanç', { n: saving })}</Text> : null}
            </View>
          </Pressable>;
        })}
      </View>
      <TravelButton title={t('Abone ol')} icon="arrow-forward" busy={store.busy} disabled={!selected} onPress={() => { void buy(); }} />
      {selected ? <Text style={styles.status}>{period ? selected.product.priceString + ' / ' + period + '. ' : ''}{t(selected.product.defaultOption?.isPrepaid ? 'Ön ödemeli plan otomatik yenilenmez.' : 'Abonelik iptal edilene kadar yenilenir.')} {t('Üyeliğini mağaza hesabından yönetebilirsin.')}</Text> : null}
    </>}
    {status === 'ready' ? <TravelButton secondary title={t('Satın alımları geri yükle')} icon="refresh" disabled={store.busy} onPress={() => { void restore(); }} /> : null}
    {feedback ? <Text accessibilityLiveRegion="polite" style={styles.status}>{tx(feedback)}</Text> : null}
    <Text style={styles.status}>{t('Sınırsız kullanım kötüye kullanıma karşı korunur: Orvian’a günde en çok {n} soru sorulabilir. Mavi tik üyeliği gösterir, kimlik doğrulaması değildir.', { n: plusDailyAsks })}</Text>
    <View style={styles.links}>
      <PolicyLink label={t('Kullanım koşulları')} url={termsUrl} onPress={() => setLegal('terms')} />
      <PolicyLink label={t('Gizlilik')} url={privacyUrl} onPress={() => setLegal('privacy')} />
    </View>
    <LegalSheet kind={legal} onClose={() => setLegal(null)} />
  </View>;
}

/** Dış adres tanımlıysa onu, değilse uygulama içindeki tam metni açar. */
function PolicyLink({ label, url, onPress }: { label: string; url?: string; onPress: () => void }) {
  return <Pressable accessibilityRole="link" hitSlop={8} onPress={() => { if (url) void Linking.openURL(url).catch(() => undefined); else onPress(); }}>
    <Text style={styles.link}>{tx(label)}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  body: { gap: spacing.md, paddingBottom: spacing.md },
  cover: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 20, paddingRight: 10, paddingVertical: 14, borderRadius: 30, borderCurve: 'continuous' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { color: travel.inverse, fontSize: 27, lineHeight: 33, fontWeight: '800', letterSpacing: -0.7, flexShrink: 1 },
  subtitle: { color: '#D6E4FB', fontSize: 16, lineHeight: 22 },
  mascot: { width: 104, height: 104 },
  table: { paddingLeft: 15, paddingRight: 8, paddingVertical: 8, borderRadius: 26 },
  row: { flexDirection: 'row', alignItems: 'stretch', gap: 6, minHeight: 42 },
  feature: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 5 },
  section: { flex: 1, minWidth: 0, alignSelf: 'flex-end', paddingTop: 14, paddingBottom: 3, color: travel.muted, fontSize: 13, lineHeight: 17, fontWeight: '700' },
  shrink: { flexShrink: 1 },
  cell: { width: 82, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  value: { color: travel.muted, fontSize: 14, lineHeight: 18, textAlign: 'center' },
  head: { color: travel.ink, fontWeight: '800' },
  plusCell: { backgroundColor: travel.mint },
  plusValue: { color: travel.pine, fontWeight: '800' },
  plusTop: { borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  plusBottom: { borderBottomLeftRadius: 16, borderBottomRightRadius: 16 },
  copy: { flex: 1, minWidth: 0, gap: 3 },
  label: { color: travel.ink, fontSize: 15, fontWeight: '700' },
  status: { color: travel.muted, fontSize: 13, lineHeight: 18 },
  plans: { gap: spacing.xs },
  plan: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderWidth: 1, borderColor: travel.line,
    backgroundColor: travel.surface, borderRadius: 23, borderCurve: 'continuous', padding: spacing.md },
  planSelected: { backgroundColor: travel.mint, borderColor: travel.accent },
  cost: { maxWidth: '38%', alignItems: 'flex-end', gap: 3 },
  price: { color: travel.ink, fontSize: 15, fontWeight: '700', textAlign: 'right' },
  saving: { color: '#0E6B50', fontSize: 12.5, lineHeight: 16, fontWeight: '800' },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, paddingVertical: spacing.xs },
  link: { color: travel.ink, fontSize: 13, textDecorationLine: 'underline' },
});
