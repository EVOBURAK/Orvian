import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PurchasesPackage } from 'react-native-purchases';
import { ActivityIndicator, Animated, Easing, Linking, Platform, ScrollView, StyleSheet, Switch, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { isDark } from '../../../appearance/appearance';
import { pin } from '../../../appearance/darkColors';
import { usePremium } from '../../../context/PremiumContext';
import type { LegalKind } from '../../../data/legal';
import { countLimits, groupsPerPerson, plannedPrices, plusDailyAsks, plusLooks, quotas, type QuotaFeature } from '../../../data/plus';
import { useStored } from '../../../features/storage';
import { t, tn, tx } from '../../../i18n';
import { flow } from '../../../i18n/direction';
import { Alert } from '../../../services/appAlert';
import { carColors } from '../../../services/garage';
import { haptics } from '../../../services/haptics';
import { plusMoments } from '../../../services/plusGate';
import { takeStart, type SceneId } from '../../../services/plusSpots';
import { openSystemNotificationSettings, pushAvailable, requestPushPermission } from '../../../services/pushNotifications';
import { REMIND_DAYS, REMIND_KEY } from '../../../services/trialReminder';
import { springs } from '../../../theme';
import { GateCard } from '../../account/GateCard';
import { Glass, MediaGlass } from '../../Glass';
import { LegalSheet } from '../../LegalSheet';
import { mapLooks, type MapLookId } from '../../map/mapLooks';
import { useReduceMotion } from '../../motion';
import { PlusBadge } from '../../PlusBadge';
import { membershipText } from '../../PlusBanner';
import { PlusGift } from '../../PlusGift';
import { Pressable } from '../../Pressable';
import { Sheet } from '../../Sheet';
import { travel } from '../../TravelUI';
import { deep, soft } from './look';
import { Stage, WIDE } from './Stage';

/*
 * ORVIAN PLUS EKRANI (1 Ocak 2027, kullanıcı: "çok uzun; kısa, net, öz, Liquid Glass, interaktif").
 * Kaydırılan sayfa yok, tek ekran: üstte dokunulan dört sahne (Stage), altta cam panelde iki plan ve tek düğme.
 * Karşılaştırma ve deneme hatırlatması "Ayrıntılar" sayfasındadır.
 * Mağaza kuralı: ödenecek tutar en belirgin fiyattır, deneme bitince ne ödeneceği düğmenin altında yazar.
 */
type Row = { title: string; free: string; plus?: string };
const NONE = '–';
const open = (ids: string[], locked: (id: string) => boolean) => ids.filter((id) => !locked(id)).length;

function comparison(): Row[] {
  const free = (feature: QuotaFeature) => t(quotas[feature].per === 'week' ? 'Haftada {n}' : 'Ayda {n}', { n: quotas[feature].n });
  const has = t('Var');
  return [
    { title: t('Sana özel gün planı'), free: NONE, plus: has },
    { title: t('Yeni gezi planı'), free: free('newTrip') },
    { title: t('Aynı anda gezi'), free: String(countLimits.trips) },
    { title: t('Orvian’a sor'), free: free('ask') },
    { title: t('Aracın motoru ve tüketimi'), free: t('Ortalama'), plus: t('Kendi motorun') },
    { title: t('Garajdaki araç'), free: String(countLimits.garage) },
    { title: t('Yakıt defteri'), free: free('fills') },
    { title: t('En iyi kalkış saati'), free: free('bestTime') },
    { title: t('Yol süresi araçları'), free: free('roadTime') },
    { title: t('Çevrimdışı bölge'), free: String(countLimits.offline) },
    { title: t('Harita görünümü'), free: String(open(Object.keys(mapLooks), plusLooks.mapLook)), plus: String(Object.keys(mapLooks).length) },
    { title: t('Araç rengi'), free: String(open(Object.keys(carColors), plusLooks.carColor)), plus: String(Object.keys(carColors).length) },
    { title: t('Kendi grubunu kur'), free: NONE, plus: tn('{n} grup', groupsPerPerson) },
    { title: t('Bavul listesi ve gezi bütçesi'), free: NONE, plus: has },
    { title: t('Gezi dosyası ve GPX'), free: NONE, plus: has },
  ];
}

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

/** Mağazanın son verdiği planlar: sayfa yeniden açılınca hemen görünür, arkada tazelenir. */
let known: { items: PurchasesPackage[]; trials: Record<string, number> } | undefined;

export function PlusVitrin({ onClosed }: { onClosed: () => void }) {
  const store = usePremium();
  const { loadPlans, loadTrials, status, active, membership } = store;
  const { top, bottom, left, right } = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [items, setItems] = useState(known?.items);
  const [trials, setTrials] = useState(known?.trials ?? {});
  const [selectedId, setSelectedId] = useState<string>();
  const [plansError, setPlansError] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [retry, setRetry] = useState(0);
  const [legal, setLegal] = useState<LegalKind | null>(null);
  const [details, setDetails] = useState(false);
  const [start] = useState(takeStart);
  // Açık renkli harita sahnesinde durum çubuğu koyulaşır. Geniş ekranda köşeler sayfa rengindedir, çubuk temaya uyar.
  const [bright, setBright] = useState(false);
  const onScene = useCallback((scene: SceneId, look: MapLookId) => setBright(scene === 'map' && look !== 'gece'), []);

  useEffect(() => {
    if (status !== 'ready' || active) return undefined;
    let current = true;
    setPlansError(false);
    void loadPlans().then(async (list) => {
      const free = await loadTrials(list);
      if (!current) return;
      const sorted = [...list].sort((a, b) => Number(b.product.subscriptionPeriod === 'P1Y') - Number(a.product.subscriptionPeriod === 'P1Y'));
      known = sorted.length ? { items: sorted, trials: free } : undefined;
      setTrials(free);
      setItems(sorted);
      setSelectedId((id) => sorted.some(({ identifier }) => identifier === id) ? id : sorted[0]?.identifier);
    }).catch(() => { if (current) setPlansError(!known); });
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
  const billed = !chosen ? '' : period === 'P1Y' ? t('{price} / yıl', { price: chosen.price }) : period === 'P1M' ? t('{price} / ay', { price: chosen.price })
    : [chosen.price, periodLabel(period)].filter(Boolean).join(' / ');
  const trial = chosen?.trialDays;
  const prepaid = chosen?.item?.product.defaultOption?.isPrepaid;
  // Fiyat cümlesi yalnız planlar ekrandayken yazar: mağaza bağlantısı yokken tek başına kalıyordu.
  const terms = !chosen || status === 'error' || plansError ? '' : [trial ? tn('İlk {n} gün ücretsiz, sonra {price}.', trial, { price: billed }) : billed + '.',
    t(prepaid ? 'Otomatik yenilenmez.' : 'İptal edene kadar yenilenir.')].join(' ');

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

  const picker = plans?.length ? <PlanPicker plans={plans} value={chosen?.id} disabled={store.busy} onChange={setSelectedId} /> : null;
  const action = active ? <>
    <View style={styles.member}><PlusBadge size={30} /><Text style={styles.memberText}>{membershipText(membership)}</Text></View>
    <PlusGift />
    <PlusButton quiet title={t('Üyeliği yönet')} onPress={() => { void store.manage().catch(() => setFeedback('Üyelik ayarları açılamadı. Mağaza hesabını kontrol et.')); }} />
  </> : preview ? <>{picker}<PlusButton title={t('Çok yakında')} disabled onPress={() => undefined} /></>
    : status === 'error' ? <PlusButton quiet title={t('Mağazaya yeniden bağlan')} onPress={store.reconnect} />
      : plansError ? <PlusButton quiet title={t('Planları yeniden yükle')} onPress={() => setRetry((value) => value + 1)} />
        : !plans ? <><PlanSkeleton /><PlusButton title={t('Mağaza planları yükleniyor…')} busy onPress={() => undefined} /><View style={styles.termsRoom} /></>
          : !chosen ? <Text style={styles.terms}>{t('Mağazada şu anda bir abonelik planı bulunamadı.')}</Text>
            : <>{picker}<PlusButton title={trial ? tn('{n} gün ücretsiz dene', trial) : t('Abone ol')} busy={store.busy} onPress={() => { haptics.selection(); void buy(); }} /></>;

  return <GateCard full surface={soft.page} title="Orvian Plus" onClosed={onClosed} statusBar={(width < WIDE ? bright : !isDark()) ? 'dark' : 'light'} footer={(close) => <View style={styles.root}>
    <ScrollView bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={{ minHeight: height, paddingBottom: Math.max(bottom, 12) }}>
      <Stage width={width} start={start} member={active} onScene={onScene} />
      {/* Genişlik açıkça verilir: ortalanan panel yoksa içindeki en uzun yazıya kadar daralıyor (üye ekranı, planlar yüklenirken). */}
      <Glass radius={34} style={[styles.panel, { width: Math.min(460, width - Math.max(12, left) - Math.max(12, right)) }]}>
        {action}
        {feedback || (!active && terms) ? <Text accessibilityLiveRegion="polite" style={[styles.terms, feedback ? styles.feedback : null]}>{feedback ? tx(feedback) : terms}</Text> : null}
        <View style={styles.links}>
          <Link label={t('Ayrıntılar')} strong onPress={() => setDetails(true)} />
          {status === 'ready' ? <Link label={t('Geri yükle')} onPress={() => { if (!store.busy) void restore(); }} /> : null}
          <Link label={t('Koşullar')} url={termsUrl} onPress={() => setLegal('terms')} />
          <Link label={t('Gizlilik')} url={privacyUrl} onPress={() => setLegal('privacy')} />
        </View>
      </Glass>
      <View pointerEvents="none" style={[styles.brand, { top: top + 8 }]}>
        <MediaGlass radius={22} fill="#0A162A8C" />
        <PlusBadge size={20} /><Text style={styles.brandText}>Orvian Plus</Text>
      </View>
    </ScrollView>
    <Pressable accessibilityRole="button" accessibilityLabel={t('Kapat')} onPress={close} hitSlop={8} style={[styles.close, { top: top + 8 }]}>
      <MediaGlass radius={22} fill="#0A162A8C" />
      <Ionicons name="close" size={23} color={deep.ink} />
    </Pressable>
    <Sheet title={t('Orvian Plus ayrıntıları')} appearance="minimal" visible={details} onClose={() => setDetails(false)}>
      {/* Koşula bağlanmaz: kapanırken liste silinip boş sayfa kayıyordu. Pencere kapalıyken zaten çizilmez. */}
      <Details trial={active ? undefined : trial} billed={billed} />
    </Sheet>
    <LegalSheet kind={legal} onClose={() => setLegal(null)} />
  </View>} />;
}

/** Planlar gelene kadar aynı yükseklikte boş yuva: sayfa sonradan zıplamaz. */
function PlanSkeleton() {
  return <View accessible={false} importantForAccessibility="no-hide-descendants" style={styles.plans}>{[0, 1].map((key) => <View key={key} style={styles.plan}>
    <View style={styles.planTop}><View style={[styles.bone, { width: 54, height: 12 }]} /></View>
    <View style={styles.boneRow}><View style={[styles.bone, { width: 104, height: 20 }]} /></View>
    <View style={[styles.bone, { width: 78, height: 11, marginVertical: 3 }]} />
  </View>)}</View>;
}

/** İki plan tek cam yuvada; seçim mercek gibi birinden ötekine kayar. */
function PlanPicker({ plans, value, disabled, onChange }: { plans: Plan[]; value?: string; disabled: boolean; onChange: (id: string) => void }) {
  const reduce = useReduceMotion();
  const [slot, setSlot] = useState(0);
  const index = Math.max(0, plans.findIndex(({ id }) => id === value));
  const spot = useRef(new Animated.Value(index)).current;
  useEffect(() => {
    if (reduce) spot.setValue(index); else Animated.spring(spot, { toValue: index, ...springs.enter, useNativeDriver: true }).start();
  }, [index, reduce, spot]);
  return <View accessibilityRole="radiogroup" onLayout={({ nativeEvent }) => setSlot((nativeEvent.layout.width - 8) / plans.length)} style={styles.plans}>
    {slot ? <Animated.View pointerEvents="none" style={[styles.planLens, { width: slot, transform: [{ translateX: Animated.multiply(spot, slot * flow) }] }]} /> : null}
    {plans.map((plan) => <Pressable key={plan.id} accessibilityRole="radio" accessibilityState={{ checked: plan.id === value, disabled }} disabled={disabled} motion="scale"
      accessibilityLabel={[plan.title, plan.price, plan.trialDays ? tn('{n} gün ücretsiz', plan.trialDays) : '', plan.saving ? t('%{n} kazanç', { n: plan.saving }) : ''].filter(Boolean).join(', ')}
      onPress={() => { haptics.selection(); onChange(plan.id); }} style={styles.plan}>
      <View style={styles.planTop}>
        <Text style={styles.planTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1.15}>{plan.title}</Text>
        {plan.saving ? <View style={styles.saving}><Text style={styles.savingText} numberOfLines={1} maxFontSizeMultiplier={1.05}>{t('%{n} kazanç', { n: plan.saving })}</Text></View> : null}
      </View>
      <Text style={styles.price} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{plan.price}</Text>
      <Text style={styles.monthly} numberOfLines={1} adjustsFontSizeToFit>{plan.monthly ? t('ayda {price}', { price: plan.monthly }) : t('Her ay yenilenir')}</Text>
    </Pressable>)}
  </View>;
}

function PlusButton({ title, onPress, busy, disabled, quiet }: { title: string; onPress: () => void; busy?: boolean; disabled?: boolean; quiet?: boolean }) {
  const reduce = useReduceMotion();
  const shine = useRef(new Animated.Value(0)).current;
  const alive = !quiet && !disabled && !busy && !reduce;
  // Düğmenin üstünden ara sıra geçen ışık.
  useEffect(() => {
    if (!alive) return undefined;
    const loop = Animated.loop(Animated.sequence([Animated.delay(2600), Animated.timing(shine, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: true, isInteraction: false }),
      Animated.timing(shine, { toValue: 0, duration: 0, useNativeDriver: true, isInteraction: false })]));
    loop.start();
    return () => loop.stop();
  }, [alive, shine]);
  return <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ disabled: Boolean(disabled || busy), busy }} disabled={disabled || busy} onPress={onPress}
    style={[styles.button, quiet && styles.buttonQuiet, disabled && styles.dim]}>
    {quiet ? null : <LinearGradient pointerEvents="none" colors={[pin('#FFD976'), deep.gold, pin('#FFB13B')]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />}
    {alive ? <Animated.View pointerEvents="none" style={[styles.shine, { transform: [{ translateX: shine.interpolate({ inputRange: [0, 1], outputRange: [-160, 560] }) }, { rotate: '18deg' }] }]}>
      <LinearGradient colors={[pin('#FFFFFF00'), pin('#FFFFFF99'), pin('#FFFFFF00')]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
    </Animated.View> : null}
    {busy ? <ActivityIndicator color={quiet ? soft.ink : deep.onGold} /> : null}
    <Text style={[styles.buttonText, quiet && styles.buttonTextQuiet]} numberOfLines={1} adjustsFontSizeToFit>{title}</Text>
  </Pressable>;
}

/** Ayrıntılar sayfası: hatırlatma, karşılaştırma ve üç kısa not. */
function Details({ trial, billed }: { trial?: number; billed: string }) {
  const [remind, setRemind] = useStored(REMIND_KEY, false);
  async function toggle(on: boolean) {
    haptics.selection();
    if (!on) { setRemind(false); return; }
    if (await requestPushPermission() === 'granted') { setRemind(true); return; }
    Alert.alert(t('Bildirimler kapalı'), t('Hatırlatma için telefonunun ayarlarından Orvian bildirimlerini aç.'), [
      { text: t('Vazgeç'), style: 'cancel' }, { text: t('Ayarları aç'), onPress: openSystemNotificationSettings }]);
  }
  return <View style={styles.details}>
    {trial && trial > REMIND_DAYS && pushAvailable() ? <View style={styles.remind}>
      <View style={styles.flex}>
        <Text style={styles.remindTitle}>{t('Deneme bitmeden haber ver')}</Text>
        <Text style={styles.note}>{tn('Bitişten {n} gün önce bildirim gelir. Sonra {price} ödemesi başlar.', REMIND_DAYS, { price: billed })}</Text>
      </View>
      <Switch accessibilityLabel={t('Deneme bitmeden haber ver')} value={remind} onValueChange={(on) => { void toggle(on); }} trackColor={{ true: soft.green, false: travel.line }}
        ios_backgroundColor={travel.line} thumbColor={Platform.OS === 'android' ? pin('#FFFFFF') : undefined} />
    </View> : null}
    <View>
      <View style={styles.row}>
        <View style={styles.label} />
        <Text style={[styles.cell, styles.cellHead]}>{t('Ücretsiz')}</Text>
        <Text style={[styles.cell, styles.cellPlus]}>Plus</Text>
      </View>
      {comparison().map((row) => <View key={row.title} accessible style={[styles.row, styles.divided]}
        accessibilityLabel={row.title + '. ' + t('Ücretsiz') + ': ' + (row.free === NONE ? t('Yok') : row.free) + '. Plus: ' + (row.plus ?? t('Sınırsız'))}>
        <Text style={styles.label}>{row.title}</Text>
        <Text style={styles.cell}>{row.free}</Text>
        <Text style={[styles.cell, styles.cellPlus]}>{row.plus ?? t('Sınırsız')}</Text>
      </View>)}
    </View>
    <Text style={styles.note}>{t('Harita, arama, rota, navigasyon, yol uyarıları, mesajlar ve acil durum araçları herkese ücretsiz ve sınırsız.')}</Text>
    <Text style={styles.note}>{t('Mağaza hesabından istediğin zaman iptal edersin; bitmeden en az 24 saat önce iptal edilen deneme için ücret alınmaz. Üyelik bitince kayıtların silinmez.')}</Text>
    <Text style={styles.note}>{t('Sınırsız kullanım kötüye kullanıma karşı korunur: Orvian’a günde en çok {n} soru sorulabilir. Plus rozeti üyeliği gösterir, kimlik doğrulaması değildir.', { n: plusDailyAsks })}</Text>
  </View>;
}

/** Dış adres tanımlıysa onu, değilse uygulama içindeki tam metni açar. */
function Link({ label, url, strong, onPress }: { label: string; url?: string; strong?: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole={url ? 'link' : 'button'} hitSlop={{ top: 12, bottom: 12, left: 4, right: 4 }} onPress={() => { if (url) void Linking.openURL(url).catch(() => undefined); else onPress(); }}>
    <Text style={[styles.link, strong && styles.linkStrong]} maxFontSizeMultiplier={1.6}>{label}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1, minWidth: 0 },
  brand: { position: 'absolute', start: 16, height: 44, flexDirection: 'row', alignItems: 'center', gap: 7, paddingStart: 11, paddingEnd: 16 },
  brandText: { color: deep.ink, fontSize: 16, lineHeight: 21, fontWeight: '800' },
  close: { position: 'absolute', end: 16, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  panel: { alignSelf: 'center', marginTop: 12, padding: 12, gap: 11, boxShadow: '0px 14px 34px #0E1B3326' },
  plans: { flexDirection: 'row', padding: 4, borderRadius: 26, borderCurve: 'continuous', backgroundColor: soft.fill },
  planLens: { position: 'absolute', start: 4, top: 4, bottom: 4, borderRadius: 22, borderCurve: 'continuous', borderWidth: 2, borderColor: deep.gold, backgroundColor: soft.lens, boxShadow: '0px 5px 16px #0E1B3326' },
  plan: { flex: 1, minWidth: 0, paddingHorizontal: 14, paddingVertical: 10 },
  planTop: { minHeight: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  planTitle: { flexShrink: 1, color: soft.muted, fontSize: 14.5, lineHeight: 19, fontWeight: '700' },
  price: { color: soft.ink, fontSize: 25, lineHeight: 31, fontWeight: '800', letterSpacing: -0.7 },
  monthly: { color: soft.muted, fontSize: 13, lineHeight: 17 },
  saving: { flexShrink: 0, paddingHorizontal: 7, paddingVertical: 1.5, borderRadius: 9, backgroundColor: deep.gold },
  savingText: { color: deep.onGold, fontSize: 11.5, lineHeight: 15, fontWeight: '800' },
  button: { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 18, borderRadius: 28, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: deep.gold },
  buttonQuiet: { backgroundColor: soft.fill },
  buttonText: { flexShrink: 1, color: deep.onGold, fontSize: 18, lineHeight: 24, fontWeight: '800' },
  buttonTextQuiet: { color: soft.ink },
  dim: { opacity: 0.65 },
  shine: { position: 'absolute', left: 0, top: -30, bottom: -30, width: 90 },
  bone: { borderRadius: 7, backgroundColor: soft.line },
  boneRow: { height: 31, justifyContent: 'center' },
  termsRoom: { height: 36 },
  terms: { color: soft.muted, fontSize: 13, lineHeight: 18, textAlign: 'center', paddingHorizontal: 6 },
  feedback: { color: soft.ink, fontSize: 14.5, lineHeight: 20, fontWeight: '700' },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 20, rowGap: 8, paddingBottom: 4 },
  link: { color: soft.muted, fontSize: 13.5, lineHeight: 18, fontWeight: '600' },
  linkStrong: { color: soft.blue, fontWeight: '800' },
  member: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 6, paddingTop: 4 },
  memberText: { flex: 1, color: soft.ink, fontSize: 16, lineHeight: 21, fontWeight: '700' },
  details: { gap: 18, paddingBottom: 12 },
  remind: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 24, borderCurve: 'continuous', backgroundColor: travel.surface, borderWidth: 1, borderColor: travel.line },
  remindTitle: { color: travel.ink, fontSize: 17, lineHeight: 22, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 43 },
  divided: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: travel.line },
  label: { flex: 1, minWidth: 0, color: travel.ink, fontSize: 15.5, lineHeight: 20 },
  cell: { width: 84, color: travel.muted, fontSize: 14, lineHeight: 18, textAlign: 'center' },
  cellHead: { fontWeight: '700' },
  cellPlus: { color: soft.blue, fontWeight: '800' },
  note: { color: travel.muted, fontSize: 14, lineHeight: 20 },
});
