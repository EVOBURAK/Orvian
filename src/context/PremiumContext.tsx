import { api, setFreeLimits } from '../services/social/api';
import { useSocial } from './SocialContext';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { Platform } from 'react-native';
import Purchases, { INTRO_ELIGIBILITY_STATUS, PURCHASES_ERROR_CODE } from 'react-native-purchases';
import type { CustomerInfo, PurchasesPackage } from 'react-native-purchases';
import { t } from '../i18n';
import { isNavigationRunning } from '../navigation/chrome';
import { plusMoments, setPlusGate } from '../services/plusGate';
import { plusPreview } from '../data/plus';
import { useStored } from '../features/storage';
import { REMIND_KEY, syncTrialReminder } from '../services/trialReminder';

const apiKey = Platform.select({
  ios: process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY?.trim(),
  android: process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY?.trim(),
});
const supported = Boolean(apiKey && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient);
const entitlementId = 'veyora_plus';

/** `trial`: ücretsiz deneme sürüyor. `until` mağazanın bildirdiği bitiş anı (ms). */
type Membership = { until?: number; renews: boolean; trial?: boolean };

type PremiumStore = {
  status: 'preview' | 'loading' | 'ready' | 'error';
  active: boolean;
  /** Mağaza şu anda abonelik satıyor mu: anahtar bağlı ve en az bir plan geliyor. Satılmıyorsa Plus'tan hiç söz edilmez. */
  sold: boolean;
  /** Üyelik ekranları görünsün mü: satılıyor ya da "yakında" olarak tanıtılıyor (data/plus.ts plusPreview). */
  shown: boolean;
  /** Ücretsiz sınırlar uygulanıyor mu: abonelik satılıyor ve mağaza "üyelik yok" dedi (services/plusGate.ts). */
  limited: boolean;
  /** Mağazanın bildirdiği bitiş; hesaba elle verilen üyelikte tarih yok. */
  membership: Membership;
  busy: boolean;
  loadPlans: () => Promise<PurchasesPackage[]>;
  /** Planların bu kişiye açık ücretsiz deneme süresi (gün). Hakkı olmayan ya da mağazanın emin olmadığı plan listede yoktur. */
  loadTrials: (plans: readonly PurchasesPackage[]) => Promise<Record<string, number>>;
  buy: (plan: PurchasesPackage) => Promise<boolean | undefined>;
  restore: () => Promise<boolean>;
  manage: () => Promise<void>;
  reconnect: () => void;
};

const PremiumContext = createContext<PremiumStore | null>(null);
let sdkConfiguration: Promise<void> | undefined;

function connectStore() {
  if (!apiKey || !supported) return Promise.reject(new Error(t('Mağaza bağlantısı yapılandırılmamış.')));
  sdkConfiguration ??= (async () => {
    if (!await Purchases.isConfigured()) Purchases.configure({ apiKey });
  })().catch((error) => {
    sdkConfiguration = undefined;
    throw error;
  });
  return sdkConfiguration;
}

async function subscriptionPlans() {
  const offerings = await Purchases.getOfferings();
  return (offerings.current?.availablePackages ?? []).filter((plan) => Boolean(plan.product.subscriptionPeriod));
}

/**
 * Mağaza plan satıyor mu. Apple ürünleri onaylamadan (ya da ücretli uygulama sözleşmesi bitmeden) anahtar bağlı olsa
 * bile plan gelmez: o sürede Plus "yakında" kalır ve kimse sınırlanmaz. Ağ yoksa bilinmez (undefined).
 */
async function sellsPlans() {
  try { return (await subscriptionPlans()).length > 0; }
  catch (error) { return (error as { code?: string } | undefined)?.code === PURCHASES_ERROR_CODE.CONFIGURATION_ERROR ? false : undefined; }
}

function hasPlus(info: CustomerInfo) {
  return Boolean(info.entitlements.active[entitlementId]?.isActive);
}

const unitDays: Record<string, number> = { DAY: 1, WEEK: 7, MONTH: 30, YEAR: 365 };
/** Google hakkı kendisi süzer (hakkı olmayana ücretsiz dönem gelmez); Apple'da ayrıca sorulur. */
async function trialsOf(plans: readonly PurchasesPackage[]) {
  const free = Object.fromEntries(plans.flatMap(({ product }) => {
    const intro = product.introPrice, phase = product.defaultOption?.freePhase?.billingPeriod;
    const days = Platform.OS === 'ios' ? intro?.price === 0 ? (unitDays[intro.periodUnit] ?? 0) * intro.periodNumberOfUnits * intro.cycles : 0
      : phase ? (unitDays[phase.unit] ?? 0) * phase.value : 0;
    return days > 0 ? [[product.identifier, days] as const] : [];
  }));
  if (Platform.OS !== 'ios' || !Object.keys(free).length) return free;
  const answers = await Purchases.checkTrialOrIntroductoryPriceEligibility(Object.keys(free));
  return Object.fromEntries(Object.entries(free).filter(([id]) => answers[id]?.status === INTRO_ELIGIBILITY_STATUS.INTRO_ELIGIBILITY_STATUS_ELIGIBLE));
}

function membershipOf(info: CustomerInfo): PremiumStore['membership'] {
  const plus = info.entitlements.active[entitlementId];
  return { until: plus?.expirationDateMillis ?? undefined, renews: Boolean(plus?.willRenew), trial: plus?.periodType === 'TRIAL' };
}

/**
 * Yenileme kapandı mı: mağaza en son "yenilenir" demişken şimdi "yenilenmez" diyorsa iptal ekranı bir kez gelir. İptal iPhone'un
 * ayarlarından da yapılabildiği için son durum telefonda saklanır. Yolculuk sürerken beklenir, sonraki bildirimde gösterilir.
 */
const RENEWAL_KEY = 'roamly.tool.plus.renewal';
let renewal: { until: number; renews: boolean } | null | undefined;
async function noticeCancel({ until, renews }: Membership) {
  if (!until || until <= Date.now()) return;
  if (renewal === undefined) renewal = await AsyncStorage.getItem(RENEWAL_KEY).then((raw) => (raw ? JSON.parse(raw) as { until: number; renews: boolean } : null), () => null);
  const cancelled = Boolean(renewal?.renews) && !renews;
  if (cancelled && isNavigationRunning()) return;
  if (renewal?.until === until && renewal.renews === renews) return;
  renewal = { until, renews };
  void AsyncStorage.setItem(RENEWAL_KEY, JSON.stringify(renewal)).catch(() => undefined);
  if (cancelled) plusMoments.show('cancelled');
}

export function PremiumProvider({ children }: PropsWithChildren) {
  const social=useSocial();
  const [status, setStatus] = useState<PremiumStore['status']>(supported ? 'loading' : 'preview');
  const [paid, setActive] = useState(false);
  const [forSale, setForSale] = useState<boolean>();
  const [membership, setMembership] = useState<PremiumStore['membership']>({ renews: false });
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const transaction = useRef(false);
  const { markPlus } = social;
  const memberId = social.status === 'ready' ? social.me?.id : undefined;
  // Bu telefondaki mağaza ya da hesap (öbür cihazda alınmış, elle verilmiş üyelik) "üye" diyorsa Plus açıktır.
  const active = paid || Boolean(social.me?.plus);

  // Açılışta ve satın almadan sonra sunucu üyeliği mağazaya sorar; Plus rozeti ve sunucudaki sınırlar buna göre değişir.
  useEffect(() => {
    if (!memberId) return undefined;
    let live = true;
    void api<{ plus?: boolean }>('/v1/plus/sync', { method: 'POST' }).then(({ plus }) => { if (live) markPlus(plus === true); }, () => undefined);
    return () => { live = false; };
  }, [markPlus, memberId, paid]);

  // Sınırlar yalnız mağaza plan satıyorken ve "üyelik yok" dediğinde uygulanır.
  const limited = status === 'ready' && forSale === true && !active;
  useEffect(() => { setPlusGate(limited ? memberId ?? 'guest' : undefined); setFreeLimits(limited); }, [limited, memberId]);

  useEffect(() => {
    if (!supported) return;
    let disposed = false;
    let listening = false;
    const update = (info: CustomerInfo) => { if (!disposed) { setActive(hasPlus(info)); setMembership(membershipOf(info)); void noticeCancel(membershipOf(info)); } };
    setActive(false);
    setStatus('loading');
    void (async () => {
      try {
        await connectStore();
        if (disposed) return;
        if (social.status === 'ready' && social.me?.id) {
          const {alias} = await api<{alias:string|null}>('/v1/journey/customer');
          if (disposed) return;
          if (alias && (await Purchases.getAppUserID()) !== alias) await Purchases.logIn(alias);
        } else if (!await Purchases.isAnonymous()) {
          // Never expose a named customer's entitlements while reconnecting or switching accounts.
          if (social.status !== 'guest') {
            if (!disposed) setStatus(social.status==='connecting' ? 'loading' : 'error');
            return;
          }
          // Hesaptan çıkıp misafir devam eden kişi: mağaza adsız müşteriye döner, sayfa "yeniden bağlan" yazıp kalmaz.
          await Purchases.logOut();
        }
        if (disposed) return;
        Purchases.addCustomerInfoUpdateListener(update);
        listening = true;
        const [info, selling] = await Promise.all([Purchases.getCustomerInfo(), sellsPlans()]);
        if (disposed) return;
        update(info);
        setForSale(selling);
        setStatus(selling === false ? 'preview' : 'ready');
      } catch {
        if (!disposed) setStatus('error');
      }
    })();
    return () => {
      disposed = true;
      if (listening) Purchases.removeCustomerInfoUpdateListener(update);
    };
  }, [attempt, social.me?.id, social.status]);

  // Kişi istediyse deneme bitmeden iki gün önce telefon haber verir; iptalde ve üyelik başlayınca bildirim silinir.
  const [remind, , remindLoaded] = useStored(REMIND_KEY, false);
  const { until, renews, trial } = membership;
  useEffect(() => {
    if (status === 'ready' && remindLoaded) void syncTrialReminder({ wanted: remind, trial, renews, until }).catch(() => undefined);
  }, [status, remindLoaded, remind, trial, renews, until]);

  const loadPlans = useCallback(async () => {
    await connectStore();
    return subscriptionPlans();
  }, []);

  // Deneme bilgisi gelmezse plan yine satılır; yalnız "ücretsiz dene" yazmaz (yanlış söz vermeyelim).
  const loadTrials = useCallback((plans: readonly PurchasesPackage[]) => trialsOf(plans).catch(() => ({})), []);

  const runTransaction = useCallback(async (operation: () => Promise<CustomerInfo>) => {
    if (transaction.current) throw new Error(t('Bir mağaza işlemi zaten açık.'));
    transaction.current = true;
    setBusy(true);
    try {
      await connectStore();
      const info = await operation();
      const next = hasPlus(info);
      setActive(next);
      setMembership(membershipOf(info));
      void noticeCancel(membershipOf(info));
      return next;
    } finally {
      transaction.current = false;
      setBusy(false);
    }
  }, []);

  const buy = useCallback(async (plan: PurchasesPackage) => {
    try {
      return await runTransaction(async () => (await Purchases.purchasePackage(plan)).customerInfo);
    } catch (error) {
      if (error && typeof error === 'object' && 'userCancelled' in error && error.userCancelled) return undefined;
      throw error;
    }
  }, [runTransaction]);

  const restore = useCallback(() => runTransaction(() => Purchases.restorePurchases()), [runTransaction]);
  const manage = useCallback(async () => {
    await connectStore();
    const before = membershipOf(await Purchases.getCustomerInfo());
    await Purchases.showManageSubscriptions();
    // Mağaza sayfası kapanınca yeni durum hemen sorulur; iptalin ulaşması birkaç saniye sürebiliyor. Cevap dinleyiciye de gider.
    void (async () => {
      for (const wait of [600, 2500, 5000, 9000]) {
        await new Promise((done) => { setTimeout(done, wait); });
        await Purchases.invalidateCustomerInfoCache();
        const now = membershipOf(await Purchases.getCustomerInfo());
        setMembership(now);
        void noticeCancel(now);
        if (now.renews !== before.renews) return;
      }
    })().catch(() => undefined);
  }, []);
  // Hesap bağlantısı koptuğu için mağaza açılamadıysa önce o denenir; yalnız mağazaya sormak aynı hatayı döndürürdü.
  const link = useRef(social);
  link.current = social;
  const reconnect = useCallback(() => { if (link.current.status === 'error') link.current.connect(); setAttempt((value) => value + 1); }, []);

  return <PremiumContext.Provider value={{ status, active, sold: forSale === true, shown: paid || forSale === true || plusPreview, limited, membership, busy, loadPlans, loadTrials, buy, restore, manage, reconnect }}>{children}</PremiumContext.Provider>;
}

export function usePremium() {
  const store = useContext(PremiumContext);
  if (!store) throw new Error('PremiumProvider eksik.');
  return store;
}
