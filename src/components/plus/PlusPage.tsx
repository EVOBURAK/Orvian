import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import type { PurchasesPackage } from 'react-native-purchases';
import { Image, Linking, Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { isDark } from '../../appearance/appearance';
import { pin } from '../../appearance/darkColors';
import { useDiscovery } from '../../context/DiscoveryContext';
import { usePremium } from '../../context/PremiumContext';
import { useSocial } from '../../context/SocialContext';
import type { LegalKind } from '../../data/legal';
import { countLimits, groupsPerPerson, plannedPrices, plusDailyAsks, plusLooks, quotas, type QuotaFeature } from '../../data/plus';
import { t, tn, tx } from '../../i18n';
import { carColors } from '../../services/garage';
import { haptics } from '../../services/haptics';
import { plusMoments } from '../../services/plusGate';
import { GateCard } from '../account/GateCard';
import { JellyIcon } from '../JellyIcon';
import { LegalSheet } from '../LegalSheet';
import { mapLooks } from '../map/mapLooks';
import { PlusBadge } from '../PlusBadge';
import { membershipText } from '../PlusBanner';
import { PlusGift } from '../PlusGift';
import { Pressable } from '../Pressable';
import { TravelButton, travel } from '../TravelUI';
import { lookArt, plusPhotos } from './plusArt';
import { PlusChapters } from './PlusChapters';

/*
 * ORVIAN PLUS SAYFASI (30 Aralık 2026, ikinci tasarım; kullanıcı: "adam akıllı tasarla").
 * Fotoğraf kapak → denenebilen bölümler (PlusChapters) → planlar → karşılaştırma ve sorular. Abone ol düğmesi hep altta. Uygulamanın temasına uyar.
 * Üyede: üyelik kartı ve aylık hediye. Sayılar uygulanan sınırların kendisinden gelir (data/plus.ts).
 * Mağaza kuralı: ödenecek tutar en belirgin fiyat olmalı; aylığa bölünmüş tutar küçük yazılır.
 */
type Row = { title: string; free: string; plus?: string };
const NONE = '–';
const open = (ids: string[], locked: (id: string) => boolean) => ids.filter((id) => !locked(id)).length;

function comparison(): Array<{ title: string; rows: Row[] }> {
  const free = (feature: QuotaFeature) => t(quotas[feature].per === 'week' ? 'Haftada {n}' : 'Ayda {n}', { n: quotas[feature].n });
  const has = t('Var');
  return [
    { title: t('Plan ve yapay zekâ'), rows: [
      { title: t('Sana özel gün planı'), free: NONE, plus: has },
      { title: t('Yeni gezi planı'), free: free('newTrip') },
      { title: t('Aynı anda gezi'), free: String(countLimits.trips) },
      { title: t('Orvian’a sor'), free: free('ask') },
      { title: t('En iyi kalkış saati'), free: free('bestTime') },
      { title: t('Yol süresi araçları'), free: free('roadTime') },
      { title: t('Çevrimdışı bölge'), free: String(countLimits.offline) },
      { title: t('Gezi dosyası ve GPX'), free: NONE, plus: has },
    ] },
    { title: t('Araç ve yol'), rows: [
      { title: t('Garajdaki araç'), free: String(countLimits.garage) },
      { title: t('Yakıt defteri'), free: free('fills') },
      { title: t('Sürüş raporu ve tablo'), free: t('Bu ay'), plus: t('Hepsi') },
    ] },
    { title: t('Görünüm'), rows: [
      { title: t('Harita görünümü'), free: String(open(Object.keys(mapLooks), plusLooks.mapLook)), plus: String(Object.keys(mapLooks).length) },
      { title: t('Araç rengi'), free: String(open(Object.keys(carColors), plusLooks.carColor)), plus: String(Object.keys(carColors).length) },
      { title: t('Bütün kapak ve rota renkleri'), free: NONE, plus: has },
    ] },
    { title: t('Topluluk'), rows: [
      { title: t('Kendi grubunu kur'), free: NONE, plus: tn('{n} grup', groupsPerPerson) },
      { title: t('Plus rozeti'), free: NONE, plus: has },
      { title: t('Sesli mesaj'), free: t('{n} dk', { n: 1 }), plus: t('{n} dk', { n: 3 }) },
      { title: t('Arkadaşına 7 gün hediye'), free: NONE, plus: t('Ayda 1') },
      { title: t('Banner ve sesli reklam yok'), free: NONE, plus: has },
    ] },
  ];
}

const questions = [
  { ask: 'Ücretsiz deneme nasıl işliyor?', answer: 'İlk iki hafta bütün Plus özellikleri açık, ücret alınmaz. Bitmeden en az 24 saat önce iptal etmezsen seçtiğin plan başlar. Deneme her mağaza hesabında bir kez kullanılır.' },
  { ask: 'İstediğim zaman iptal edebilir miyim?', answer: 'Evet, mağaza hesabından. Ödediğin sürenin sonuna kadar üyeliğin açık kalır.' },
  { ask: 'Üyeliğim biterse kayıtlarım silinir mi?', answer: 'Hayır. Gezilerin, araçların ve grupların yerinde kalır. Yalnız yenisini eklerken ücretsiz sınırlar geçerli olur.' },
  { ask: 'Başka telefonumda da geçer mi?', answer: 'Evet. Orvian hesabınla giriş yapınca üyeliğin de gelir.' },
] as const;

const privacyUrl = process.env.EXPO_PUBLIC_VEYORA_PRIVACY_URL;
const termsUrl = process.env.EXPO_PUBLIC_VEYORA_TERMS_URL
  || (Platform.OS === 'ios' ? 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/' : undefined);

function periodLabel(period?: string | null) {
  const interval = /^P(\d+)([DWMY])$/.exec(period ?? '');
  if (!interval) return undefined;
  const labels: Record<string, string> = { D: '{n} gün', W: '{n} hafta', M: '{n} ay', Y: '{n} yıl' };
  return tn(labels[interval[2]], Number(interval[1]));
}

/** Ekranda gösterilen plan: mağazadan gelen ya da satış açılmadan önceki tanıtım fiyatı. */
type Plan = { id: string; title: string; price: string; monthly?: string; saving?: number; /** Bu kişiye açık ücretsiz deneme. */ trialDays?: number; item?: PurchasesPackage };

function storePlan(item: PurchasesPackage, all: readonly PurchasesPackage[], trials: Record<string, number>): Plan {
  const { product } = item;
  const yearly = product.subscriptionPeriod === 'P1Y';
  const month = all.find((other) => other.product.subscriptionPeriod === 'P1M')?.product;
  const saving = yearly && month && month.currencyCode === product.currencyCode ? Math.round((1 - product.price / 12 / month.price) * 100) : 0;
  return { id: item.identifier, item, price: product.priceString, saving: saving >= 5 ? saving : undefined, trialDays: trials[product.identifier],
    title: yearly ? t('Yıllık') : product.subscriptionPeriod === 'P1M' ? t('Aylık') : periodLabel(product.subscriptionPeriod) ?? product.title,
    monthly: yearly ? product.pricePerMonthString ?? undefined : undefined };
}

export function PlusPage({ onClosed }: { onClosed: () => void }) {
  const store = usePremium();
  const { loadPlans, loadTrials, status, active } = store;
  const { top } = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const cover = Math.min(Math.round(height * 0.62), 620);
  /** Kapak fotoğrafı yukarı kaydı: durum çubuğu sayfanın renginde yazılır. */
  const [past, setPast] = useState(false);
  const [items, setItems] = useState<PurchasesPackage[]>();
  const [trials, setTrials] = useState<Record<string, number>>({});
  const [selectedId, setSelectedId] = useState<string>();
  const [plansError, setPlansError] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [retry, setRetry] = useState(0);
  const [legal, setLegal] = useState<LegalKind | null>(null);
  const [compare, setCompare] = useState(false);

  useEffect(() => {
    if (status !== 'ready' || active) return undefined;
    let current = true;
    setItems(undefined);
    setPlansError(false);
    void loadPlans().then(async (list) => {
      const free = await loadTrials(list);
      if (!current) return;
      setTrials(free);
      // Yıllık solda ve seçili gelir; ödenecek tutar düğmenin üstünde de yazar.
      const sorted = [...list].sort((a, b) => Number(b.product.subscriptionPeriod === 'P1Y') - Number(a.product.subscriptionPeriod === 'P1Y'));
      setItems(sorted);
      setSelectedId(sorted[0]?.identifier);
    }).catch(() => { if (current) setPlansError(true); });
    return () => { current = false; };
  }, [active, status, loadPlans, loadTrials, retry]);

  // Satış uygulama açıkken başlamış olabilir: "yakında" yazan sayfa her açılışında mağazaya bir kez daha sorar.
  const { reconnect } = store;
  const waiting = useRef(status === 'preview');
  useEffect(() => { if (waiting.current) reconnect(); }, [reconnect]);

  const preview = status === 'preview';
  const plans: Plan[] | undefined = preview
    ? plannedPrices.map((plan) => ({ ...plan, title: t(plan.title) }))
    : items?.map((item) => storePlan(item, items, trials));
  const chosen = plans?.find((plan) => plan.id === (selectedId ?? plans[0]?.id));
  const period = chosen?.item?.product.subscriptionPeriod;
  // "₺599,99 / yıl": düğmede hep ödenecek tutar yazar.
  const billed = !chosen ? '' : period === 'P1Y' ? t('{price} / yıl', { price: chosen.price }) : period === 'P1M' ? t('{price} / ay', { price: chosen.price })
    : [chosen.price, periodLabel(period)].filter(Boolean).join(' / ');

  const trial = chosen?.trialDays;
  // Denemede düğmenin hemen üstünde ne zaman ne kadar ödeneceği yazar: tutar, süreden daha belirgin.
  const later = trial ? tn('İlk {n} gün ücretsiz, sonra {price}', trial, { price: billed }) : '';

  async function buy() {
    if (!chosen?.item) return;
    setFeedback('');
    try {
      const bought = await store.buy(chosen.item);
      if (bought === true) { setFeedback('Orvian Plus etkin.'); plusMoments.show('welcome'); }
      else if (bought === false) setFeedback('Mağaza erişimi henüz doğrulamadı. Satın alımları geri yükleyebilirsin.');
    } catch { setFeedback('Satın alma tamamlanamadı. Mağaza bağlantını kontrol edip yeniden dene.'); }
  }
  async function restore() {
    setFeedback('');
    try {
      setFeedback(await store.restore() ? 'Orvian Plus geri yüklendi.' : 'Bu mağaza hesabında etkin Orvian Plus aboneliği bulunamadı.');
    } catch { setFeedback('Satın alımlar geri yüklenemedi. Biraz sonra tekrar dene.'); }
  }

  const footer = active ? <TravelButton secondary title={t('Üyeliği yönet')}
    onPress={() => { void store.manage().catch(() => setFeedback('Üyelik ayarları açılamadı. Mağaza hesabını kontrol et.')); }} />
    : preview ? <>{later ? <Text style={styles.due}>{later}</Text> : null}<TravelButton title={t('Çok yakında')} disabled onPress={() => undefined} /><Text style={styles.small}>{t('Orvian Plus çok yakında açılıyor. O güne kadar bütün özellikler herkese ücretsiz ve sınırsız.')}</Text></>
      : status === 'error' ? <TravelButton secondary title={t('Mağazaya yeniden bağlan')} onPress={store.reconnect} />
        : plansError ? <TravelButton secondary title={t('Planları yeniden yükle')} onPress={() => setRetry((value) => value + 1)} />
          : !plans ? <TravelButton title={t('Mağaza planları yükleniyor…')} disabled busy onPress={() => undefined} />
            : !chosen ? <Text style={styles.small}>{t('Mağazada şu anda bir abonelik planı bulunamadı.')}</Text>
              : <>
                {later ? <Text style={styles.due}>{later}</Text> : null}
                <TravelButton title={trial ? t('Ücretsiz dene') : t('Abone ol') + ' · ' + billed} busy={store.busy} onPress={() => { haptics.selection(); void buy(); }} />
                <Text style={styles.small}>{trial ? t('Deneme bitmeden en az 24 saat önce iptal edersen ücret alınmaz.') : null} {t(chosen.item?.product.defaultOption?.isPrepaid ? 'Ön ödemeli plan otomatik yenilenmez.' : 'Abonelik iptal edilene kadar yenilenir.')} {t('Üyeliğini mağaza hesabından yönetebilirsin.')}</Text>
              </>;

  return <GateCard full title="Orvian Plus" onClosed={onClosed} statusBar={past && !isDark() ? 'dark' : 'light'}
    onScroll={({ nativeEvent }) => { const next = nativeEvent.contentOffset.y > cover - top - 40; if (next !== past) setPast(next); }} footer={(close) => <>
      <View style={styles.footer}>
        {feedback ? <Text accessibilityLiveRegion="polite" style={styles.feedback}>{tx(feedback)}</Text> : null}
        {footer}
      </View>
      {past ? <View pointerEvents="none" style={[styles.status, { height: top + 6 }]} /> : null}
      <Pressable accessibilityRole="button" accessibilityLabel={t('Kapat')} onPress={close} hitSlop={8} style={[styles.close, { top: top + 8 }]}>
        <Ionicons name="close" size={23} color="#FFFFFF" />
      </Pressable>
    </>}>
    <View style={{ height: cover }}>
      <Image source={plusPhotos.hero} accessible={false} fadeDuration={0} resizeMode="cover" style={styles.photo} />
      <LinearGradient pointerEvents="none" colors={[pin('#04101F73'), pin('#04101F00'), pin('#04101F1F'), pin('#04101FD9')]} locations={[0, 0.24, 0.5, 1]} style={styles.photo} />
      <View style={styles.cover}>
        <View style={styles.brand}>
          <Text accessibilityRole="header" style={styles.brandText}>Orvian Plus</Text>
          <PlusBadge size={34} />
        </View>
        <Text style={styles.lead}>{t(active ? 'Her şey açık. İyi yolculuklar!' : 'Haritanı seç, garajını doldur, istediğin kadar plan yap.')}</Text>
      </View>
    </View>
    <View style={styles.sheet}>
      <View style={styles.body}>
        {active ? <><MemberCard /><PlusGift /></> : null}
        <PlusChapters />

        {active || !plans?.length ? null : <View style={styles.block} accessibilityRole="radiogroup">
          <Text accessibilityRole="header" style={styles.heading}>{t('Planını seç')}</Text>
          {plans.map((plan) => {
            const on = plan.id === chosen?.id;
            return <Pressable key={plan.id} accessibilityRole="radio" accessibilityState={{ checked: on, disabled: store.busy }} disabled={store.busy}
              accessibilityLabel={[plan.title, plan.price, plan.trialDays ? tn('{n} gün ücretsiz', plan.trialDays) : '', plan.saving ? t('%{n} kazanç', { n: plan.saving }) : ''].filter(Boolean).join(', ')}
              onPress={() => { haptics.selection(); setSelectedId(plan.id); }} style={[styles.plan, on && styles.planOn]}>
              <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={27} color={on ? travel.accent : travel.faint} />
              <View style={styles.planWords}>
                <View style={styles.planTop}>
                  <Text style={styles.planTitle}>{plan.title}</Text>
                  {plan.saving ? <View style={styles.saving}><Text style={styles.savingText}>{t('%{n} kazanç', { n: plan.saving })}</Text></View> : null}
                </View>
                <Text style={styles.monthly}>{plan.monthly ? t('ayda {price}', { price: plan.monthly }) : t('Her ay yenilenir')}</Text>
                {plan.trialDays ? <Text style={styles.trial}>{tn('{n} gün ücretsiz', plan.trialDays)}</Text> : null}
              </View>
              <Text style={styles.price} numberOfLines={1}>{plan.price}</Text>
            </Pressable>;
          })}
        </View>}

        <View style={styles.panel}>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: compare }} motion="none" onPress={() => { haptics.selection(); setCompare((value) => !value); }} style={styles.question}>
            <Text style={styles.ask}>{t('Ücretsiz ile karşılaştır')}</Text>
            <Ionicons name={compare ? 'chevron-up' : 'chevron-down'} size={20} color={travel.faint} />
          </Pressable>
          {compare ? <Comparison /> : null}
          {questions.map((item) => <Question key={item.ask} ask={t(item.ask)} answer={t(item.answer)} />)}
        </View>

        <View style={styles.block}>
          <View style={styles.free}>
            <JellyIcon name="Navigation" size={36} autoPlay delay={900} />
            <Text style={styles.freeText}>{t('Harita, arama, rota, navigasyon, yol uyarıları, mesajlar ve acil durum araçları herkese ücretsiz ve sınırsız.')}</Text>
          </View>
          <Text style={styles.small}>{t('Sınırsız kullanım kötüye kullanıma karşı korunur: Orvian’a günde en çok {n} soru sorulabilir. Plus rozeti üyeliği gösterir, kimlik doğrulaması değildir.', { n: plusDailyAsks })}</Text>
          <View style={styles.links}>
            {status === 'ready' ? <Link label={t('Satın alımları geri yükle')} onPress={() => { if (!store.busy) void restore(); }} /> : null}
            <Link label={t('Kullanım koşulları')} url={termsUrl} onPress={() => setLegal('terms')} />
            <Link label={t('Gizlilik')} url={privacyUrl} onPress={() => setLegal('privacy')} />
          </View>
        </View>
      </View>
    </View>
    <LegalSheet kind={legal} onClose={() => setLegal(null)} />
  </GateCard>;
}

function Comparison() {
  return <View style={styles.table}>
    <View style={styles.row}>
      <View style={styles.label} />
      <Text style={[styles.cell, styles.cellHead]}>{t('Ücretsiz')}</Text>
      <Text style={[styles.cell, styles.cellPlus]}>Plus</Text>
    </View>
    {comparison().map((section) => <View key={section.title}>
      <Text style={styles.section}>{section.title}</Text>
      {section.rows.map((row) => <View key={row.title} accessible style={styles.row}
        accessibilityLabel={row.title + '. ' + t('Ücretsiz') + ': ' + (row.free === NONE ? t('Yok') : row.free) + '. Plus: ' + (row.plus ?? t('Sınırsız'))}>
        <Text style={styles.label}>{row.title}</Text>
        <Text style={styles.cell}>{row.free}</Text>
        <Text style={[styles.cell, styles.cellPlus]}>{row.plus ?? t('Sınırsız')}</Text>
      </View>)}
    </View>)}
  </View>;
}

function Question({ ask, answer }: { ask: string; answer: string }) {
  const [shown, setShown] = useState(false);
  return <View style={styles.divided}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: shown }} motion="none" onPress={() => { haptics.selection(); setShown((value) => !value); }} style={styles.question}>
      <Text style={styles.ask}>{ask}</Text>
      <Ionicons name={shown ? 'chevron-up' : 'chevron-down'} size={20} color={travel.faint} />
    </Pressable>
    {shown ? <Text style={styles.answer}>{answer}</Text> : null}
  </View>;
}

/** Üyelik kartı: kişinin adı ve üyeliğin bitişi. */
function MemberCard() {
  const { membership } = usePremium();
  const { me } = useSocial();
  const { profileName } = useDiscovery();
  return <View style={styles.member}>
    <Image source={lookArt.gece.map} accessible={false} fadeDuration={0} resizeMode="cover" style={styles.photo} />
    <LinearGradient pointerEvents="none" colors={[pin('#0A1A3CF2'), pin('#123F8FB8'), pin('#1D7FE066')]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.photo} />
    <View style={styles.memberTop}>
      <Text style={styles.memberBrand}>Orvian Plus</Text>
      <PlusBadge size={34} />
    </View>
    <View>
      <Text style={styles.memberName} numberOfLines={1}>{me?.name || profileName || t('Gezgin')}</Text>
      <Text style={styles.memberUntil}>{membershipText(membership)}</Text>
    </View>
  </View>;
}

/** Dış adres tanımlıysa onu, değilse uygulama içindeki tam metni açar. */
function Link({ label, url, onPress }: { label: string; url?: string; onPress: () => void }) {
  return <Pressable accessibilityRole="link" hitSlop={8} onPress={() => { if (url) void Linking.openURL(url).catch(() => undefined); else onPress(); }}>
    <Text style={styles.link}>{label}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  photo: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, width: 'auto', height: 'auto' },
  cover: { flex: 1, width: '100%', maxWidth: 600, alignSelf: 'center', justifyContent: 'flex-end', gap: 6, paddingHorizontal: 24, paddingBottom: 58 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandText: { color: pin('#FFFFFF'), fontSize: 42, lineHeight: 50, fontWeight: '800', letterSpacing: -1.4 },
  lead: { color: pin('#F1F6FC'), fontSize: 19, lineHeight: 26, fontWeight: '500', maxWidth: 420 },
  sheet: { marginTop: -32, borderTopLeftRadius: 32, borderTopRightRadius: 32, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: travel.background },
  body: { width: '100%', maxWidth: 600, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 20, gap: 34 },
  block: { gap: 12 },
  heading: { color: travel.ink, fontSize: 25, lineHeight: 31, fontWeight: '800', letterSpacing: -0.6, paddingHorizontal: 4 },
  plan: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 84, paddingHorizontal: 16, paddingVertical: 14, borderRadius: 26, borderCurve: 'continuous', borderWidth: 2, borderColor: travel.line, backgroundColor: travel.surface },
  planOn: { borderColor: travel.accent },
  planWords: { flex: 1, minWidth: 0, gap: 2 },
  planTop: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, rowGap: 4 },
  planTitle: { color: travel.ink, fontSize: 18, lineHeight: 24, fontWeight: '700' },
  monthly: { color: travel.muted, fontSize: 14.5, lineHeight: 20 },
  price: { color: travel.ink, fontSize: 25, lineHeight: 32, fontWeight: '800', letterSpacing: -0.6 },
  saving: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 11, backgroundColor: pin('#FFB02E') },
  savingText: { color: pin('#2A1B00'), fontSize: 13, lineHeight: 17, fontWeight: '800' },
  panel: { borderRadius: 26, borderCurve: 'continuous', borderWidth: 1, borderColor: travel.line, backgroundColor: travel.surface, paddingHorizontal: 16 },
  divided: { borderTopWidth: 1, borderTopColor: travel.line },
  question: { minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 12 },
  ask: { flex: 1, color: travel.ink, fontSize: 16.5, lineHeight: 22, fontWeight: '700' },
  answer: { color: travel.muted, fontSize: 15.5, lineHeight: 22, paddingBottom: 16 },
  table: { paddingBottom: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 38 },
  section: { color: travel.faint, fontSize: 13.5, lineHeight: 18, fontWeight: '700', paddingTop: 14, paddingBottom: 4 },
  label: { flex: 1, minWidth: 0, color: travel.ink, fontSize: 15, lineHeight: 20 },
  cell: { width: 78, color: travel.faint, fontSize: 14, lineHeight: 18, textAlign: 'center' },
  cellHead: { color: travel.muted, fontWeight: '700' },
  cellPlus: { color: travel.pine, fontWeight: '800' },
  free: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: 4 },
  freeText: { flex: 1, color: travel.ink, fontSize: 15.5, lineHeight: 22 },
  due: { color: travel.ink, fontSize: 16, lineHeight: 21, fontWeight: '700', textAlign: 'center' },
  trial: { color: travel.accent, fontSize: 14.5, lineHeight: 20, fontWeight: '700' },
  small: { color: travel.muted, fontSize: 13, lineHeight: 18, textAlign: 'center' },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 18, rowGap: 10, paddingVertical: 6 },
  link: { color: travel.pine, fontSize: 14.5, lineHeight: 20, fontWeight: '600' },
  footer: { width: '100%', maxWidth: 600, alignSelf: 'center', gap: 8, paddingHorizontal: 20, paddingTop: 12, backgroundColor: travel.background, borderTopWidth: 1, borderTopColor: travel.line },
  feedback: { color: travel.ink, fontSize: 15, lineHeight: 20, fontWeight: '600', textAlign: 'center' },
  status: { position: 'absolute', left: 0, right: 0, top: 0, backgroundColor: travel.background },
  close: { position: 'absolute', end: 16, width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: pin('#0B1220B3'), borderWidth: 1, borderColor: pin('#FFFFFF33') },
  member: { height: 204, borderRadius: 30, borderCurve: 'continuous', overflow: 'hidden', padding: 20, justifyContent: 'space-between', backgroundColor: pin('#0A1A3C') },
  memberTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  memberBrand: { color: pin('#FFFFFF'), fontSize: 20, lineHeight: 26, fontWeight: '800', letterSpacing: -0.4 },
  memberName: { color: pin('#FFFFFF'), fontSize: 26, lineHeight: 33, fontWeight: '800', letterSpacing: -0.6 },
  memberUntil: { color: pin('#D6E4FB'), fontSize: 15, lineHeight: 20 },
});
