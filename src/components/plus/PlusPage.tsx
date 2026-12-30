import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import type { PurchasesPackage } from 'react-native-purchases';
import { ActivityIndicator, Linking, Platform, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { pin } from '../../appearance/darkColors';
import { PinnedStyles } from '../../appearance/pinned';
import { useDiscovery } from '../../context/DiscoveryContext';
import { usePremium } from '../../context/PremiumContext';
import { useSocial } from '../../context/SocialContext';
import type { JellyName } from '../../data/jelly';
import type { LegalKind } from '../../data/legal';
import { countLimits, dailyLimits, groupsPerPerson, plannedPrices, plusDailyAsks, plusLooks } from '../../data/plus';
import { t, tn, tx } from '../../i18n';
import { carColors } from '../../services/garage';
import { haptics } from '../../services/haptics';
import { GateCard } from '../account/GateCard';
import { JellyIcon } from '../JellyIcon';
import { LegalSheet } from '../LegalSheet';
import { mapLooks } from '../map/mapLooks';
import { PlusBadge, plusCover } from '../PlusBadge';
import { membershipText } from '../PlusBanner';
import { PlusGift } from '../PlusGift';
import { Pressable } from '../Pressable';
import { PlusScene, plusNight } from './PlusScene';

/*
 * ORVIAN PLUS SAYFASI (30 Aralık 2026, kullanıcı: "Plus ekranını daha iyi yap, farklı").
 * Yaşayan harita → üyelikle açılanlar (bugünkü sınır → Plus) → planlar → tam karşılaştırma → sorular. Abone ol düğmesi hep altta.
 * Üyede: üyelik kartı, aylık hediye ve açık olan her şey. Sayılar uygulanan sınırların kendisinden gelir (data/plus.ts).
 * Mağaza kuralı: ödenecek tutar en belirgin fiyat olmalı; aylığa bölünmüş tutar küçük yazılır.
 */
type Row = { title: string; free: string; plus?: string };
type Tile = Row & { jelly: JellyName };
const NONE = '–';
const open = (ids: string[], locked: (id: string) => boolean) => ids.filter((id) => !locked(id)).length;

function tiles(): Tile[] {
  const daily = (n: number) => t('Günde {n}', { n });
  return [
    { jelly: 'Agent', title: t('Orvian’a sor'), free: daily(dailyLimits.ask) },
    { jelly: 'Calendar', title: t('Otomatik gün planı'), free: daily(dailyLimits.dayPlan) },
    { jelly: 'Map', title: t('Harita görünümü'), free: String(open(Object.keys(mapLooks), plusLooks.mapLook)), plus: String(Object.keys(mapLooks).length) },
    { jelly: 'Car', title: t('Garajdaki araç'), free: String(countLimits.garage) },
    { jelly: 'Users', title: t('Kendi grubunu kur'), free: NONE, plus: tn('{n} grup', groupsPerPerson) },
    { jelly: 'Verified', title: t('Mavi tik'), free: NONE, plus: t('Var') },
    { jelly: 'Globe', title: t('Çevrimdışı bölge'), free: String(countLimits.offline) },
    { jelly: 'Briefcase', title: t('Planlanan gezi'), free: String(countLimits.trips) },
  ];
}

function comparison(): Array<{ title: string; rows: Row[] }> {
  const daily = (n: number) => t('Günde {n}', { n });
  const has = t('Var');
  return [
    { title: t('Plan ve yapay zekâ'), rows: [
      { title: t('Orvian’a sor'), free: daily(dailyLimits.ask) },
      { title: t('Otomatik gün planı'), free: daily(dailyLimits.dayPlan) },
      { title: t('En iyi kalkış saati'), free: daily(dailyLimits.bestTime) },
      { title: t('Yol süresi araçları'), free: daily(dailyLimits.roadTime) },
      { title: t('Planlanan gezi'), free: String(countLimits.trips) },
      { title: t('Çevrimdışı bölge'), free: String(countLimits.offline) },
      { title: t('Gezi dosyası ve GPX'), free: NONE, plus: has },
    ] },
    { title: t('Araç ve yol'), rows: [
      { title: t('Garajdaki araç'), free: String(countLimits.garage) },
      { title: t('Yakıt defteri'), free: t('{n} dolum', { n: countLimits.fills }) },
      { title: t('Sürüş raporu ve tablo'), free: t('Bu ay'), plus: t('Hepsi') },
    ] },
    { title: t('Görünüm'), rows: [
      { title: t('Harita görünümü'), free: String(open(Object.keys(mapLooks), plusLooks.mapLook)), plus: String(Object.keys(mapLooks).length) },
      { title: t('Araç rengi'), free: String(open(Object.keys(carColors), plusLooks.carColor)), plus: String(Object.keys(carColors).length) },
      { title: t('Bütün kapak ve rota renkleri'), free: NONE, plus: has },
    ] },
    { title: t('Topluluk'), rows: [
      { title: t('Kendi grubunu kur'), free: NONE, plus: tn('{n} grup', groupsPerPerson) },
      { title: t('Mavi tik'), free: NONE, plus: has },
      { title: t('Sesli mesaj'), free: t('{n} dk', { n: 1 }), plus: t('{n} dk', { n: 3 }) },
      { title: t('Arkadaşına 7 gün hediye'), free: NONE, plus: t('Ayda 1') },
      { title: t('Banner ve sesli reklam yok'), free: NONE, plus: has },
    ] },
  ];
}

const questions = [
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
type Plan = { id: string; title: string; price: string; monthly?: string; saving?: number; item?: PurchasesPackage };

function storePlan(item: PurchasesPackage, all: readonly PurchasesPackage[]): Plan {
  const { product } = item;
  const yearly = product.subscriptionPeriod === 'P1Y';
  const month = all.find((other) => other.product.subscriptionPeriod === 'P1M')?.product;
  const saving = yearly && month && month.currencyCode === product.currencyCode ? Math.round((1 - product.price / 12 / month.price) * 100) : 0;
  return { id: item.identifier, item, price: product.priceString, saving: saving >= 5 ? saving : undefined,
    title: yearly ? t('Yıllık') : product.subscriptionPeriod === 'P1M' ? t('Aylık') : periodLabel(product.subscriptionPeriod) ?? product.title,
    monthly: yearly ? product.pricePerMonthString ?? undefined : undefined };
}

export function PlusPage({ onClosed }: { onClosed: () => void }) {
  const store = usePremium();
  const { loadPlans, status, active } = store;
  const { top } = useSafeAreaInsets();
  const [items, setItems] = useState<PurchasesPackage[]>();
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
    void loadPlans().then((list) => {
      if (!current) return;
      // Yıllık solda ve seçili gelir; ödenecek tutar düğmenin üstünde de yazar.
      const sorted = [...list].sort((a, b) => Number(b.product.subscriptionPeriod === 'P1Y') - Number(a.product.subscriptionPeriod === 'P1Y'));
      setItems(sorted);
      setSelectedId(sorted[0]?.identifier);
    }).catch(() => { if (current) setPlansError(true); });
    return () => { current = false; };
  }, [active, status, loadPlans, retry]);

  const preview = status === 'preview';
  const plans: Plan[] | undefined = preview
    ? plannedPrices.map((plan) => ({ ...plan, title: t(plan.title) }))
    : items?.map((item) => storePlan(item, items));
  const chosen = plans?.find((plan) => plan.id === (selectedId ?? plans[0]?.id));
  const period = chosen?.item?.product.subscriptionPeriod;
  // "₺599,99 / yıl": düğmede hep ödenecek tutar yazar.
  const billed = !chosen ? '' : period === 'P1Y' ? t('{price} / yıl', { price: chosen.price }) : period === 'P1M' ? t('{price} / ay', { price: chosen.price })
    : [chosen.price, periodLabel(period)].filter(Boolean).join(' / ');

  async function buy() {
    if (!chosen?.item) return;
    setFeedback('');
    try {
      const bought = await store.buy(chosen.item);
      if (bought === true) { haptics.success(); setFeedback('Orvian Plus etkin.'); }
      else if (bought === false) setFeedback('Mağaza erişimi henüz doğrulamadı. Satın alımları geri yükleyebilirsin.');
    } catch { setFeedback('Satın alma tamamlanamadı. Mağaza bağlantını kontrol edip yeniden dene.'); }
  }
  async function restore() {
    setFeedback('');
    try {
      setFeedback(await store.restore() ? 'Orvian Plus geri yüklendi.' : 'Bu mağaza hesabında etkin Orvian Plus aboneliği bulunamadı.');
    } catch { setFeedback('Satın alımlar geri yüklenemedi. Biraz sonra tekrar dene.'); }
  }

  const footer = active ? <Button secondary title={t('Üyeliği yönet')}
    onPress={() => { void store.manage().catch(() => setFeedback('Üyelik ayarları açılamadı. Mağaza hesabını kontrol et.')); }} />
    : preview ? <><Button title={t('Çok yakında')} disabled /><Text style={styles.small}>{t('Orvian Plus çok yakında açılıyor. O güne kadar bütün özellikler herkese ücretsiz ve sınırsız.')}</Text></>
      : status === 'error' ? <Button secondary title={t('Mağazaya yeniden bağlan')} onPress={store.reconnect} />
        : plansError ? <Button secondary title={t('Planları yeniden yükle')} onPress={() => setRetry((value) => value + 1)} />
          : !plans ? <Button title={t('Mağaza planları yükleniyor…')} disabled busy />
            : !chosen ? <Text style={styles.small}>{t('Mağazada şu anda bir abonelik planı bulunamadı.')}</Text>
              : <>
                <Button title={t('Abone ol') + ' · ' + billed} busy={store.busy} onPress={() => { void buy(); }} />
                <Text style={styles.small}>{t(chosen.item?.product.defaultOption?.isPrepaid ? 'Ön ödemeli plan otomatik yenilenmez.' : 'Abonelik iptal edilene kadar yenilenir.')} {t('Üyeliğini mağaza hesabından yönetebilirsin.')}</Text>
              </>;

  return <GateCard full title="Orvian Plus" onClosed={onClosed} footer={(close) => <>
    <View style={styles.footer}>
      {feedback ? <Text accessibilityLiveRegion="polite" style={styles.feedback}>{tx(feedback)}</Text> : null}
      {footer}
    </View>
    <LinearGradient pointerEvents="none" colors={[pin(plusNight), pin('#070E1FC8'), pin('#070E1F00')]} style={[styles.status, { height: top + 18 }]} />
    <Pressable accessibilityRole="button" accessibilityLabel={t('Kapat')} onPress={close} hitSlop={8} style={[styles.close, { top: top + 8 }]}>
      <Ionicons name="close" size={23} color="#FFFFFF" />
    </Pressable>
  </>}>
    <PlusScene detail={active ? t('Her şey açık. İyi yolculuklar!') : t('Haritanı giydir, garajını kur, sınırlara takılmadan gez.')} />
    <View style={styles.body}>
      {active ? <><MemberCard /><PlusGift /></> : null}

      <Text accessibilityRole="header" style={styles.heading}>{t(active ? 'Üyeliğinde açık olanlar' : 'Üyelikle açılanlar')}</Text>
      <View style={styles.grid}>{tiles().map((tile, index) => <FeatureTile key={tile.title} tile={tile} index={index} />)}</View>

      {active || !plans?.length ? null : <>
        <Text accessibilityRole="header" style={styles.heading}>{t('Planını seç')}</Text>
        <View style={styles.plans} accessibilityRole="radiogroup">
          {plans.map((plan) => {
            const on = plan.id === chosen?.id;
            return <Pressable key={plan.id} accessibilityRole="radio" accessibilityState={{ checked: on, disabled: store.busy }} disabled={store.busy}
              accessibilityLabel={[plan.title, plan.price, plan.saving ? t('%{n} kazanç', { n: plan.saving }) : ''].filter(Boolean).join(', ')}
              onPress={() => { haptics.selection(); setSelectedId(plan.id); }} style={[styles.plan, on && styles.planOn]}>
              <View style={styles.planTop}>
                <Text style={styles.planTitle} numberOfLines={1}>{plan.title}</Text>
                <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={23} color={pin(on ? '#5AA7FF' : '#5E6E90')} />
              </View>
              <Text style={styles.price} numberOfLines={1} adjustsFontSizeToFit>{plan.price}</Text>
              <Text style={styles.monthly}>{plan.monthly ? t('ayda {price}', { price: plan.monthly }) : t('Her ay yenilenir')}</Text>
              {plan.saving ? <View style={styles.saving}><Text style={styles.savingText}>{t('%{n} kazanç', { n: plan.saving })}</Text></View> : null}
            </Pressable>;
          })}
        </View>
      </>}

      <View style={styles.panel}>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: compare }} motion="none" onPress={() => { haptics.selection(); setCompare((value) => !value); }} style={styles.question}>
          <Text style={styles.ask}>{t('Ücretsiz ile karşılaştır')}</Text>
          <Ionicons name={compare ? 'chevron-up' : 'chevron-down'} size={20} color={pin('#8D9DBD')} />
        </Pressable>
        {compare ? <Comparison /> : null}
        {questions.map((item) => <Question key={item.ask} ask={t(item.ask)} answer={t(item.answer)} />)}
      </View>

      <View style={styles.free}>
        <JellyIcon name="Navigation" size={34} autoPlay delay={900} />
        <Text style={styles.freeText}>{t('Harita, arama, rota, navigasyon, yol uyarıları, mesajlar ve acil durum araçları herkese ücretsiz ve sınırsız.')}</Text>
      </View>
      <Text style={styles.small}>{t('Sınırsız kullanım kötüye kullanıma karşı korunur: Orvian’a günde en çok {n} soru sorulabilir. Mavi tik üyeliği gösterir, kimlik doğrulaması değildir.', { n: plusDailyAsks })}</Text>
      <View style={styles.links}>
        {status === 'ready' ? <Link label={t('Satın alımları geri yükle')} onPress={() => { if (!store.busy) void restore(); }} /> : null}
        <Link label={t('Kullanım koşulları')} url={termsUrl} onPress={() => setLegal('terms')} />
        <Link label={t('Gizlilik')} url={privacyUrl} onPress={() => setLegal('privacy')} />
      </View>
    </View>
    <LegalSheet kind={legal} onClose={() => setLegal(null)} />
  </GateCard>;
}

/** Bir özellik: ikonu, bugünkü ücretsiz sınır ve Plus'taki karşılığı. Dokununca ikon oynar. */
function FeatureTile({ tile, index }: { tile: Tile; index: number }) {
  const [play, setPlay] = useState(0);
  const plus = tile.plus ?? t('Sınırsız');
  return <Pressable accessible accessibilityLabel={tile.title + '. ' + t('Ücretsiz') + ': ' + (tile.free === NONE ? t('Yok') : tile.free) + '. Plus: ' + plus}
    onPress={() => { haptics.selection(); setPlay((value) => value + 1); }} style={styles.tile}>
    <JellyIcon name={tile.jelly} size={40} play={play} autoPlay delay={350 + index * 130} />
    <Text style={styles.tileTitle} numberOfLines={2}>{tile.title}</Text>
    <View style={styles.change}>
      {tile.free === NONE ? null : <>
        <Text style={styles.before}>{tile.free}</Text>
        <Ionicons name="arrow-forward" size={13} color={pin('#5E6E90')} />
      </>}
      <Text style={styles.after}>{plus}</Text>
    </View>
  </Pressable>;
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
      <Ionicons name={shown ? 'chevron-up' : 'chevron-down'} size={20} color={pin('#8D9DBD')} />
    </Pressable>
    {shown ? <Text style={styles.answer}>{answer}</Text> : null}
  </View>;
}

/** Üyelik kartı: kişinin adı ve üyeliğin bitişi. */
function MemberCard() {
  const { membership } = usePremium();
  const { me } = useSocial();
  const { profileName } = useDiscovery();
  return <LinearGradient colors={plusCover} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.member}>
    <View pointerEvents="none" style={styles.shine} />
    <View style={styles.memberTop}>
      <Text style={styles.memberBrand}>Orvian Plus</Text>
      <PlusBadge size={34} />
    </View>
    <View>
      <Text style={styles.memberName} numberOfLines={1}>{me?.name || profileName || t('Gezgin')}</Text>
      <Text style={styles.memberUntil}>{membershipText(membership)}</Text>
    </View>
  </LinearGradient>;
}

function Button({ title, onPress, disabled = false, busy = false, secondary = false }: { title: string; onPress?: () => void; disabled?: boolean; busy?: boolean; secondary?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled: disabled || busy, busy }} disabled={disabled || busy}
    onPress={() => { haptics.selection(); onPress?.(); }} style={[styles.button, secondary && styles.buttonSecondary, disabled && styles.buttonOff]}>
    {secondary || disabled ? null : <LinearGradient pointerEvents="none" colors={[pin('#4C9BFF'), pin('#1F6BFF')]} style={styles.buttonFill} />}
    {busy ? <ActivityIndicator color="#FFFFFF" /> : null}
    <Text style={styles.buttonText} numberOfLines={1} adjustsFontSizeToFit>{title}</Text>
  </Pressable>;
}

/** Dış adres tanımlıysa onu, değilse uygulama içindeki tam metni açar. */
function Link({ label, url, onPress }: { label: string; url?: string; onPress: () => void }) {
  return <Pressable accessibilityRole="link" hitSlop={8} onPress={() => { if (url) void Linking.openURL(url).catch(() => undefined); else onPress(); }}>
    <Text style={styles.link}>{label}</Text>
  </Pressable>;
}

const card = { backgroundColor: '#FFFFFF0D', borderWidth: 1, borderColor: '#FFFFFF17', borderCurve: 'continuous' } as const;
const styles = PinnedStyles.create({
  body: { width: '100%', maxWidth: 600, alignSelf: 'center', paddingHorizontal: 18, paddingTop: 22, gap: 14 },
  heading: { color: '#FFFFFF', fontSize: 23, lineHeight: 29, fontWeight: '800', letterSpacing: -0.5, marginTop: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { ...card, flexGrow: 1, flexBasis: '46%', minHeight: 142, borderRadius: 26, padding: 15 },
  tileTitle: { color: '#FFFFFF', fontSize: 16, lineHeight: 20, fontWeight: '700', marginTop: 11 },
  change: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5, marginTop: 'auto', paddingTop: 6 },
  before: { color: '#8D9DBD', fontSize: 14.5, lineHeight: 19 },
  after: { color: '#7DBBFF', fontSize: 16, lineHeight: 21, fontWeight: '800' },
  plans: { flexDirection: 'row', gap: 10 },
  plan: { ...card, flex: 1, borderWidth: 2, borderRadius: 26, padding: 15, gap: 2 },
  planOn: { backgroundColor: '#2B7BFF26', borderColor: '#5AA7FF' },
  planTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  planTitle: { flexShrink: 1, color: '#C6D4EE', fontSize: 16, lineHeight: 21, fontWeight: '700' },
  price: { color: '#FFFFFF', fontSize: 27, lineHeight: 34, fontWeight: '800', letterSpacing: -0.7, marginTop: 6 },
  monthly: { color: '#8D9DBD', fontSize: 14, lineHeight: 19 },
  saving: { alignSelf: 'flex-start', marginTop: 8, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, backgroundColor: '#FFB02E' },
  savingText: { color: '#2A1B00', fontSize: 13.5, lineHeight: 18, fontWeight: '800' },
  panel: { ...card, borderRadius: 26, paddingHorizontal: 16, marginTop: 14 },
  divided: { borderTopWidth: 1, borderTopColor: '#FFFFFF14' },
  question: { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 12 },
  ask: { flex: 1, color: '#FFFFFF', fontSize: 16, lineHeight: 21, fontWeight: '700' },
  answer: { color: '#B9C7E2', fontSize: 15, lineHeight: 21, paddingBottom: 16 },
  table: { paddingBottom: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36 },
  section: { color: '#8D9DBD', fontSize: 13, lineHeight: 17, fontWeight: '700', paddingTop: 14, paddingBottom: 4 },
  label: { flex: 1, minWidth: 0, color: '#E7EEFB', fontSize: 15, lineHeight: 20 },
  cell: { width: 78, color: '#8D9DBD', fontSize: 14, lineHeight: 18, textAlign: 'center' },
  cellHead: { color: '#C6D4EE', fontWeight: '700' },
  cellPlus: { color: '#7DBBFF', fontWeight: '800' },
  free: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: 4, paddingTop: 8 },
  freeText: { flex: 1, color: '#C6D4EE', fontSize: 15, lineHeight: 21 },
  small: { color: '#8D9DBD', fontSize: 13, lineHeight: 18, textAlign: 'center' },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 18, rowGap: 10, paddingVertical: 6 },
  link: { color: '#C6D4EE', fontSize: 14, lineHeight: 19, textDecorationLine: 'underline' },
  footer: { width: '100%', maxWidth: 600, alignSelf: 'center', gap: 8, paddingHorizontal: 18, paddingTop: 12, backgroundColor: plusNight, borderTopWidth: 1, borderTopColor: '#FFFFFF14' },
  feedback: { color: '#FFFFFF', fontSize: 15, lineHeight: 20, fontWeight: '600', textAlign: 'center' },
  button: { minHeight: 56, borderRadius: 28, borderCurve: 'continuous', overflow: 'hidden', flexDirection: 'row', gap: 9, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  buttonFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  buttonSecondary: { backgroundColor: '#FFFFFF1C' },
  buttonOff: { backgroundColor: '#FFFFFF1C', opacity: 0.75 },
  buttonText: { flexShrink: 1, color: '#FFFFFF', fontSize: 18, lineHeight: 24, fontWeight: '800', letterSpacing: -0.2 },
  status: { position: 'absolute', left: 0, right: 0, top: 0 },
  close: { position: 'absolute', end: 14, width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0B1220A6', borderWidth: 1, borderColor: '#FFFFFF26' },
  member: { height: 196, borderRadius: 30, borderCurve: 'continuous', overflow: 'hidden', padding: 20, justifyContent: 'space-between', borderWidth: 1, borderColor: '#FFFFFF33' },
  shine: { position: 'absolute', width: 260, height: 260, borderRadius: 130, right: -70, top: -120, backgroundColor: '#FFFFFF1F' },
  memberTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  memberBrand: { color: '#FFFFFF', fontSize: 20, lineHeight: 26, fontWeight: '800', letterSpacing: -0.4 },
  memberName: { color: '#FFFFFF', fontSize: 25, lineHeight: 32, fontWeight: '800', letterSpacing: -0.6 },
  memberUntil: { color: '#D6E4FB', fontSize: 15, lineHeight: 20 },
});
