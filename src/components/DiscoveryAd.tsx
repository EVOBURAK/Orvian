import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { Platform, Pressable, StyleSheet, Text, TurboModuleRegistry, View } from 'react-native';
import { Alert } from '../services/appAlert';
import { usePremium } from '../context/PremiumContext';
import { useNavigationRunning } from '../navigation/chrome';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { currentLanguage, t } from '../i18n';

type SDK = typeof import('react-native-google-mobile-ads');
let sdk: SDK | undefined;
let boot: Promise<boolean> | undefined;
let privacyRequired = false;
// Gerçek reklam birimi EAS ortamından gelir (EXPO_PUBLIC_ADMOB_BANNER_IOS / _ANDROID). Yoksa yalnız geliştirmede
// Google'ın deneme reklamı gösterilir; yayındaki uygulamada reklam alanı hiç açılmaz.
const realUnit = (Platform.OS === 'ios' ? process.env.EXPO_PUBLIC_ADMOB_BANNER_IOS : process.env.EXPO_PUBLIC_ADMOB_BANNER_ANDROID)?.trim() || undefined;
const testMode = !realUnit;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
function updatePrivacy(required: boolean) {
  privacyRequired = required;
  listeners.forEach((notify) => notify());
}
function prepare() {
  return (boot ??= (async () => {
    if (testMode && !__DEV__) return false;
    if (!['android', 'ios'].includes(Platform.OS) || !TurboModuleRegistry.get('RNGoogleMobileAdsModule')) return false;
    const ads = require('react-native-google-mobile-ads') as SDK;
    sdk = ads;
    const info = await ads.AdsConsent.gatherConsent().catch(() => ads.AdsConsent.getConsentInfo());
    updatePrivacy(info.privacyOptionsRequirementStatus === ads.AdsConsentPrivacyOptionsRequirementStatus.REQUIRED);
    if (!info.canRequestAds) return false;
    await ads.default().initialize();
    return true;
  })().catch(() => false));
}

export function AdPrivacyOptions() {
  const required = useSyncExternalStore(subscribe, () => privacyRequired);
  if (!required) return null;
  return (
    <Pressable
      accessibilityRole="button"
      style={styles.options}
      onPress={async () => {
        if (!sdk) return;
        try {
          const info = await sdk.AdsConsent.showPrivacyOptionsForm();
          updatePrivacy(
            info.privacyOptionsRequirementStatus === sdk.AdsConsentPrivacyOptionsRequirementStatus.REQUIRED,
          );
          boot = undefined;
        } catch {
          Alert.alert(currentLanguage() === 'tr' ? t('Reklam tercihleri açılamadı.') : 'Ad choices unavailable.');
        }
      }}
    >
      <Text style={styles.text}>{currentLanguage() === 'tr' ? t('Reklam gizliliği') : 'Ad privacy options'}</Text>
    </Pressable>
  );
}
const options = { requestNonPersonalizedAdsOnly: true };
export function DiscoveryAd({ active }: { active: boolean }) {
  const { active: plus, status } = usePremium();
  const navigating = useNavigationRunning();
  const [fits, setFits] = useState(false);
  const [phase, setPhase] = useState<'pending' | 'ready' | 'unavailable'>('pending');
  const [loaded, setLoaded] = useState(false);
  const eligible = active && (!testMode || __DEV__) && !navigating && !plus && (status === 'ready' || status === 'preview');
  useEffect(() => {
    if (!eligible || !fits) return;
    let live = true;
    const timer = setTimeout(() => {
      void prepare().then((ok) => {
        if (live) setPhase(ok ? 'ready' : 'unavailable');
      });
    }, 1600);
    return () => {
      live = false;
      clearTimeout(timer);
      setPhase('pending');
      setLoaded(false);
    };
  }, [eligible, fits]);
  if (!eligible) return null;
  const Banner = sdk?.BannerAd;
  return (
    <View style={styles.slot} onLayout={(event) => setFits(event.nativeEvent.layout.width >= 320)}>
      {fits && phase !== 'unavailable' && (
        <View style={styles.box}>
          <View style={styles.header} pointerEvents="none">
            <View style={styles.tag}>
              <Ionicons name="megaphone-outline" size={13} color="#615384" />
              <Text style={styles.caption}>{testMode ? t('Test reklamı') : t('Reklam')}</Text>
            </View>
            <View style={styles.rule} />
            <Text style={styles.network}>Google AdMob</Text>
          </View>
          <View style={styles.banner}>
            {phase === 'ready' && Banner && sdk && (
              <Banner
                size={sdk.BannerAdSize.BANNER}
                unitId={realUnit ?? sdk.TestIds.BANNER}
                requestOptions={options}
                onAdLoaded={() => setLoaded(true)}
                onAdFailedToLoad={() => {
                  if (!loaded) setPhase('unavailable');
                }}
              />
            )}
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  slot: { alignSelf: 'stretch', alignItems: 'center' },
  // Match the route rail's margins. The SDK always gets the full, unmasked 320 × 50 surface.
  box: {
    alignSelf: 'center', alignItems: 'center', width: '92%', minWidth: 320, maxWidth: 388,
    marginTop: 20, marginBottom: 12, paddingTop: 10, paddingBottom: 13, gap: 10,
    borderRadius: 22, borderCurve: 'continuous', backgroundColor: '#FFFFFFEB',
    boxShadow: '0 4px 14px #32215C09, 0 0 0 1px #EAE5F6',
  },
  header: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', paddingHorizontal: 13, gap: 10 },
  tag: { flexDirection: 'row', flexShrink: 1, gap: 5, alignItems: 'center', borderRadius: 14,
    backgroundColor: '#F0EBFC', paddingHorizontal: 9, paddingVertical: 4 },
  rule: { flex: 1, height: 1, backgroundColor: '#EAE6F4' },
  banner: { width: 320, minHeight: 50, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F7F5FB' },
  caption: { flexShrink: 1, fontSize: 11, lineHeight: 15, fontWeight: '700', color: '#554578' },
  network: { fontSize: 11, fontWeight: '500', color: '#706782' },
  options: { paddingHorizontal: 18, minHeight: 50, justifyContent: 'center' },
  text: { color: '#473095', fontSize: 15, fontWeight: '600' },
});
