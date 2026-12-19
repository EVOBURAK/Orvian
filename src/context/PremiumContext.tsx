import { api } from '../services/social/api';
import { useSocial } from './SocialContext';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { Platform } from 'react-native';
import Purchases from 'react-native-purchases';
import type { CustomerInfo, PurchasesPackage } from 'react-native-purchases';

const apiKey = Platform.select({
  ios: process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY?.trim(),
  android: process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY?.trim(),
});
const supported = Boolean(apiKey && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient);
const entitlementId = 'veyora_plus';

type PremiumStore = {
  status: 'preview' | 'loading' | 'ready' | 'error';
  active: boolean;
  busy: boolean;
  loadPlans: () => Promise<PurchasesPackage[]>;
  buy: (plan: PurchasesPackage) => Promise<boolean | undefined>;
  restore: () => Promise<boolean>;
  manage: () => Promise<void>;
  reconnect: () => void;
};

const PremiumContext = createContext<PremiumStore | null>(null);
let sdkConfiguration: Promise<void> | undefined;

function connectStore() {
  if (!apiKey || !supported) return Promise.reject(new Error('Mağaza bağlantısı yapılandırılmamış.'));
  sdkConfiguration ??= (async () => {
    if (!await Purchases.isConfigured()) Purchases.configure({ apiKey });
  })().catch((error) => {
    sdkConfiguration = undefined;
    throw error;
  });
  return sdkConfiguration;
}

function hasPlus(info: CustomerInfo) {
  return Boolean(info.entitlements.active[entitlementId]?.isActive);
}

export function PremiumProvider({ children }: PropsWithChildren) {
  const social=useSocial();
  const [status, setStatus] = useState<PremiumStore['status']>(supported ? 'loading' : 'preview');
  const [active, setActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const transaction = useRef(false);

  useEffect(() => {
    if (!supported) return;
    let disposed = false;
    let listening = false;
    const update = (info: CustomerInfo) => { if (!disposed) setActive(hasPlus(info)); };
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
          if (!disposed) setStatus(social.status==='connecting' ? 'loading' : 'error');
          return;
        }
        if (disposed) return;
        Purchases.addCustomerInfoUpdateListener(update);
        listening = true;
        update(await Purchases.getCustomerInfo());
        if (!disposed) setStatus('ready');
      } catch {
        if (!disposed) setStatus('error');
      }
    })();
    return () => {
      disposed = true;
      if (listening) Purchases.removeCustomerInfoUpdateListener(update);
    };
  }, [attempt, social.me?.id, social.status]);

  const loadPlans = useCallback(async () => {
    await connectStore();
    const offerings = await Purchases.getOfferings();
    return (offerings.current?.availablePackages ?? []).filter((plan) => Boolean(plan.product.subscriptionPeriod));
  }, []);

  const runTransaction = useCallback(async (operation: () => Promise<CustomerInfo>) => {
    if (transaction.current) throw new Error('Bir mağaza işlemi zaten açık.');
    transaction.current = true;
    setBusy(true);
    try {
      await connectStore();
      const next = hasPlus(await operation());
      setActive(next);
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
    await Purchases.showManageSubscriptions();
  }, []);
  const reconnect = useCallback(() => setAttempt((value) => value + 1), []);

  return <PremiumContext.Provider value={{ status, active, busy, loadPlans, buy, restore, manage, reconnect }}>{children}</PremiumContext.Provider>;
}

export function usePremium() {
  const store = useContext(PremiumContext);
  if (!store) throw new Error('PremiumProvider eksik.');
  return store;
}
