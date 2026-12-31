import { PlusAction, PlusBenefits, PlusHero, PlusIcon, ink, muted, paper, rule } from './PlusIdentity';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import type { PurchasesPackage } from 'react-native-purchases';
import { Linking, Platform, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dual, pin } from '../../appearance/darkColors';
import { useDiscovery } from '../../context/DiscoveryContext';
import { usePremium } from '../../context/PremiumContext';
import { useSocial } from '../../context/SocialContext';
import type { LegalKind } from '../../data/legal';
import { countLimits, groupsPerPerson, plusDailyAsks, plusLooks, quotas, type QuotaFeature } from '../../data/plus';
import { t, tn, tx } from '../../i18n';
import { carColors } from '../../services/garage';
import { haptics } from '../../services/haptics';
import { plusMoments } from '../../services/plusGate';
import { GateCard } from '../account/GateCard';
import { LegalSheet } from '../LegalSheet';
import { mapLooks } from '../map/mapLooks';
import { membershipText } from '../PlusBanner';
import { PlusGift } from '../PlusGift';
import { Pressable } from '../Pressable';
import { TravelButton, travel } from '../TravelUI';
import { PlusChapters } from './PlusChapters';

// Ücretler ve deneme hakkı mağazadan alınır.
type Row = { title: string; free: string; plus?: string };
const NONE = '–';
const open = (ids: string[], locked: (id: string) => boolean) => ids.filter((id) => !locked(id)).length;

function comparison(): Array<{ title: string; rows: Row[] }> {
  const free = (feature: QuotaFeature) => t(quotas[feature].per === 'week' ? 'Haftada {n}' : 'Ayda {n}', { n: quotas[feature].n });
  const has = t('Var');
  return [
    { title: t('Plan ve yapay zekâ'), rows: [
      { title: t('Sana özel gün planı'), free: NONE, plus: has },
      { title: t('Akıllı bavul listesi'), free: NONE, plus: has },
      { title: t('Gezi bütçesi'), free: NONE, plus: has },
      { title: t('Yeni gezi planı'), free: free('newTrip') },
      { title: t('Aynı anda gezi'), free: String(countLimits.trips) },
      { title: t('Orvian’a sor'), free: free('ask'), plus: tn('Günde {n}', plusDailyAsks) },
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

/** Ekranda gösterilen plan: mağazadan gelen güncel fiyat. */
type Plan = { id: string; title: string; price: string; monthly?: string; saving?: number; /** Bu kişiye açık ücretsiz deneme. */ trialDays?: number; item?: PurchasesPackage };

function storePlan(item: PurchasesPackage, all: readonly PurchasesPackage[], trials: Record<string, number>): Plan {
  const { product } = item;
  const yearly = product.subscriptionPeriod === 'P1Y';
  const month = all.find((other) => other.product.subscriptionPeriod === 'P1M')?.product;
  const saving = yearly && month && month.price > 0 && product.price > 0 && month.currencyCode === product.currencyCode ? Math.round((1 - product.price / 12 / month.price) * 100) : 0;
  return { id: item.identifier, item, price: product.priceString, saving: saving >= 5 ? saving : undefined, trialDays: trials[product.identifier],
    title: yearly ? t('Yıllık') : product.subscriptionPeriod === 'P1M' ? t('Aylık') : periodLabel(product.subscriptionPeriod) ?? product.title,
    monthly: yearly ? product.pricePerMonthString ?? undefined : undefined };
}

export function PlusPage({ onClosed }: { onClosed: () => void }) {
  const store = usePremium();
  const { loadPlans, loadTrials, status, active } = store;
  const { top } = useSafeAreaInsets();
  const { height, width, fontScale } = useWindowDimensions();
  const stack = width < 300 || fontScale > 1.24;
  const compact = height < 710;
  const wide = width > 620;
  const heroHeight = compact ? 148 : Math.min(350, Math.max(174, Math.min(width * .56, height * .31), top + 132));
  const [detail, setDetail] = useState<'compare' | 'look' | 'faq'>();
  const [items, setItems] = useState<PurchasesPackage[]>();
  const [trials, setTrials] = useState<Record<string, number>>({});
  const [selectedId, setSelectedId] = useState<string>();
  const [plansError, setPlansError] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [retry, setRetry] = useState(0);
  const [legal, setLegal] = useState<LegalKind | null>(null);


  useEffect(() => {
    if (status !== 'ready' || active) return undefined;
    let current = true;
    setItems(undefined);
    setPlansError(false);
    void loadPlans().then(async (list) => {
      const free = await loadTrials(list);
      if (!current) return;
      setTrials(free);
      // Yıllık üstte ve seçili gelir; ödenecek tutar düğmenin üstünde de yazar.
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
  const plans: Plan[] | undefined = preview ? undefined : items?.map((item) => storePlan(item, items, trials));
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
    : preview ? <><TravelButton title={t('Çok yakında')} disabled onPress={() => undefined} /><Text style={styles.small}>{t('Orvian Plus çok yakında açılıyor. O güne kadar bütün özellikler herkese ücretsiz ve sınırsız.')}</Text></>
      : status === 'error' ? <TravelButton secondary title={t('Mağazaya yeniden bağlan')} onPress={store.reconnect} />
        : plansError ? <TravelButton secondary title={t('Planları yeniden yükle')} onPress={() => setRetry((value) => value + 1)} />
          : !plans ? <TravelButton title={t('Mağaza planları yükleniyor…')} disabled busy onPress={() => undefined} />
            : !chosen ? <Text style={styles.small}>{t('Mağazada şu anda bir abonelik planı bulunamadı.')}</Text>
              : <>
                {later ? <Text style={styles.due}>{later}</Text> : null}
                <PlusAction label={trial ? t('Ücretsiz dene') : t('Abone ol') + ' · ' + billed} busy={store.busy} onPress={() => { haptics.selection(); void buy(); }} />
                <Text style={styles.small}>{trial ? t('Deneme bitmeden en az 24 saat önce iptal edersen ücret alınmaz.') : null} {t(chosen.item?.product.defaultOption?.isPrepaid ? 'Ön ödemeli plan otomatik yenilenmez.' : 'Abonelik iptal edilene kadar yenilenir.')} {t('Üyeliğini mağaza hesabından yönetebilirsin.')}</Text>
              </>;

  const sections = [
    ['compare', 'compare', t('Ücretsiz ile karşılaştır')],
    ['look', 'look', t('Harita görünümü') + ' · ' + t('Araç rengi')],
    ['faq', 'faq', t('Sık sorulan sorular')],
  ] as const;
  return <GateCard full title="Orvian Plus" onClosed={onClosed} statusBar="light" surface={paper} footer={(close) => <>
    <View style={[styles.footer, { maxHeight: Math.max(125, height * .39) }]}>
      <ScrollView bounces={false} contentContainerStyle={styles.actions}>
        {feedback ? <Text accessibilityLiveRegion="polite" style={styles.feedback}>{tx(feedback)}</Text> : null}
        {footer}
      </ScrollView>
    </View>
    <LinearGradient pointerEvents="none" colors={[pin('#07142CF0'), pin('#07142C00')]} style={[styles.status, { height: top + 16 }]} />
    <Pressable accessibilityRole="button" accessibilityLabel={t('Kapat')} onPress={close} hitSlop={6} style={[styles.close, { top: top + 4, end: 16 }]}>
      <Ionicons name="close" size={22} color={pin('#FFFFFF')} />
    </Pressable>
  </>}>
    <PlusHero height={heroHeight} wide={wide} inset={Math.max(0, top - 18)} />
    <View style={styles.sheet}>
      <View style={[styles.body, compact && { gap: 9, paddingTop: 12, paddingHorizontal: 14 }]}>
        {active ? <><MemberCard /><PlusGift /></> : null}
        <PlusBenefits compact={compact} />
        {active || !plans?.length ? null : <View style={styles.plans} accessibilityRole="radiogroup" accessibilityLabel={t('Planını seç')}>
          {plans.map((plan) => {
              const on = plan.id === chosen?.id;
              return <Pressable key={plan.id} accessibilityRole="radio" accessibilityState={{ checked: on, disabled: store.busy }} disabled={store.busy}
                accessibilityLabel={[plan.title, plan.price, plan.trialDays ? tn('{n} gün ücretsiz', plan.trialDays) : '', plan.saving ? t('%{n} kazanç', { n: plan.saving }) : ''].filter(Boolean).join(', ')}
                onPress={() => { haptics.selection(); setSelectedId(plan.id); }} style={[styles.plan, compact && { minHeight: 46, paddingVertical: 7, paddingHorizontal: 10, gap: 7 }, on && styles.planOn]}>
                <View style={[styles.radio, on && styles.radioOn]}>{on ? <View style={styles.selected} /> : null}</View>
                <View style={[styles.planInner, stack && styles.stacked]}>
                  <View style={styles.planTop}>
                    <Text style={styles.planTitle}>{plan.title}</Text>
                    {plan.saving ? <View style={styles.saving}><Text style={styles.savingText}>{t('%{n} kazanç', { n: plan.saving })}</Text></View> : null}
                    {plan.trialDays && plans.some((other) => other.trialDays !== plan.trialDays) ? <Text style={styles.trial}>{tn('{n} gün ücretsiz', plan.trialDays)}</Text> : null}
                  </View>
                  <View style={[styles.amount, stack && { alignItems: 'flex-start' }]}>
                    <Text style={styles.price}>{plan.price}</Text>
                    {plan.monthly ? <Text style={styles.monthly}>{t('ayda {price}', { price: plan.monthly })}</Text> : null}
                  </View>
                </View>
              </Pressable>;
            })}
        </View>}
        <View style={styles.panel}>
          {sections.map(([key, icon, title], index) => {
            const shown = detail === key;
            return <View key={key} style={index ? styles.divided : undefined}>
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: shown }} motion="none" onPress={() => { haptics.selection(); setDetail(shown ? undefined : key); }} style={styles.question}>
                <PlusIcon name={icon} />
                <Text style={styles.ask}>{title}</Text>
                <Ionicons name={shown ? 'chevron-up' : 'chevron-down'} size={18} color={travel.muted} />
              </Pressable>
              {!shown ? null : key === 'look' ? <PlusChapters /> : key === 'compare' ? <>
                <Comparison />
                <Text style={styles.answer}>{t('Harita, arama, rota, navigasyon, yol uyarıları, mesajlar ve acil durum araçları herkese ücretsiz ve sınırsız.')}</Text>
                <Text style={styles.answer}>{t('Sınırsız kullanım kötüye kullanıma karşı korunur: Orvian’a günde en çok {n} soru sorulabilir. Plus rozeti üyeliği gösterir, kimlik doğrulaması değildir.', { n: plusDailyAsks })}</Text>
              </> : questions.filter((_, i) => i > 0 || trial === 14).map((item) => <Question key={item.ask} ask={t(item.ask)} answer={t(item.answer)} />)}
            </View>;
          })}
        </View>
        <View style={styles.links}>
          {status === 'ready' ? <Link label={t('Satın alımları geri yükle')} onPress={() => { if (!store.busy) void restore(); }} /> : null}
          <Link label={t('Kullanım koşulları')} url={termsUrl} onPress={() => setLegal('terms')} />
          <Link label={t('Gizlilik')} url={privacyUrl} onPress={() => setLegal('privacy')} />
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
    <Text style={styles.planTitle} numberOfLines={1}>{me?.name || profileName || t('Gezgin')}</Text>
    <Text style={styles.monthly}>{membershipText(membership)}</Text>
  </View>;
}

/** Dış adres tanımlıysa onu, değilse uygulama içindeki tam metni açar. */
function Link({ label, url, onPress }: { label: string; url?: string; onPress: () => void }) {
  return <Pressable accessibilityRole="link" style={{ minHeight: 44, justifyContent: 'center' }} onPress={() => { if (url) void Linking.openURL(url).catch(() => undefined); else onPress(); }}>
    <Text style={styles.link}>{label}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  sheet: { marginTop: -21, backgroundColor: paper, borderTopLeftRadius: 26, borderTopRightRadius: 26, borderCurve: 'continuous' },
  body: { width: '100%', maxWidth: 600, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 21, gap: 18 },
  plans: { gap: 9 },
  plan: { flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 60, paddingVertical: 11, paddingHorizontal: 14, borderWidth: 1.5, borderRadius: 18, borderCurve: 'continuous', borderColor: rule },
  planOn: { borderColor: dual('#B9822A','#EDBE69'), backgroundColor: dual('#FFF3D9','#2B2B2E') },
  radio: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: dual('#919AAB','#AFB6C2') },
  radioOn: { borderColor: ink },
  selected: { width: 11, height: 11, borderRadius: 6, backgroundColor: ink },
  planInner: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  stacked: { flexDirection: 'column', alignItems: 'stretch' },
  planTop: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  planTitle: { flexShrink: 1, fontWeight: '700', fontSize: 16, color: ink },
  amount: { flexShrink: 1, alignItems: 'flex-end', gap: 1 },
  price: { color: ink, fontSize: 18, letterSpacing: -.45, fontWeight: '800', fontVariant: ['tabular-nums'] },
  monthly: { color: muted, fontSize: 13, lineHeight: 17 },
  saving: { flexShrink: 1, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 7, backgroundColor: pin('#FFDB8C') },
  savingText: { color: pin('#553400'), fontSize: 12, lineHeight: 15, fontWeight: '700' },
  panel: { borderTopWidth: 1, borderTopColor: rule },
  divided: { borderTopWidth: 1, borderTopColor: rule },
  question: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 9 },
  ask: { flex: 1, color: ink, fontSize: 15.5, lineHeight: 22, fontWeight: '700' },
  answer: { color: muted, fontSize: 15.5, lineHeight: 22, paddingBottom: 16 },
  table: { paddingBottom: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 38 },
  section: { color: travel.faint, fontSize: 13.5, lineHeight: 18, fontWeight: '700', paddingTop: 14, paddingBottom: 4 },
  label: { flex: 1, minWidth: 0, color: ink, fontSize: 15, lineHeight: 20 },
  cell: { width: 78, color: travel.faint, fontSize: 14, lineHeight: 18, textAlign: 'center' },
  cellHead: { color: muted, fontWeight: '700' },
  cellPlus: { color: ink, fontWeight: '800' },
  actions: { gap: 7, paddingBottom: 2 },
  due: { color: ink, fontSize: 16, lineHeight: 21, fontWeight: '700', textAlign: 'center' },
  trial: { color: travel.accent, fontSize: 14.5, lineHeight: 20, fontWeight: '700' },
  small: { color: muted, fontSize: 13, lineHeight: 18, textAlign: 'center' },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 16 },
  link: { color: ink, fontSize: 14.5, lineHeight: 20, fontWeight: '600' },
  footer: { flexShrink: 0, width: '100%', maxWidth: 600, alignSelf: 'center', gap: 8, paddingHorizontal: 20, paddingTop: 12, backgroundColor: paper, borderTopWidth: 1, borderTopColor: rule },
  feedback: { color: ink, fontSize: 15, lineHeight: 20, fontWeight: '600', textAlign: 'center' },
  status: { position: 'absolute', left: 0, right: 0, top: 0 },
  close: { position: 'absolute', width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: pin('#0B1220B3'), borderWidth: 1, borderColor: pin('#FFFFFF33') },
  member: { gap: 4, paddingHorizontal: 5 },
});
