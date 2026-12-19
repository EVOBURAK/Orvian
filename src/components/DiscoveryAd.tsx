import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { Alert, Platform, Pressable, StyleSheet, Text, TurboModuleRegistry, View } from 'react-native';
import { usePremium } from '../context/PremiumContext';
import { useNavigationRunning } from '../navigation/chrome';
import { currentLanguage } from '../i18n';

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
          Alert.alert(currentLanguage() === 'tr' ? 'Reklam tercihleri açılamadı.' : 'Ad choices unavailable.');
        }
      }}
    >
      <Text style={styles.text}>{currentLanguage() === 'tr' ? 'Reklam gizliliği' : 'Ad privacy options'}</Text>
    </Pressable>
  );
}
const options = { requestNonPersonalizedAdsOnly: true };
export function DiscoveryAd({ active }: { active: boolean }) {
  const { active: plus, status } = usePremium();
  const navigating = useNavigationRunning();
  const [fits, setFits] = useState(false);
  const [ready, setReady] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const eligible = active && !navigating && !plus && (status === 'ready' || status === 'preview');
  useEffect(() => {
    if (!eligible || !fits) return;
    let live = true;
    const timer = setTimeout(() => {
      void prepare().then((ok) => {
        if (live) setReady(ok);
      });
    }, 1600);
    return () => {
      live = false;
      clearTimeout(timer);
      setReady(false);
      setLoaded(false);
    };
  }, [eligible, fits]);
  if (!eligible) return null;
  const Banner = sdk?.BannerAd;
  return (
    <View style={styles.slot} onLayout={(event) => setFits(event.nativeEvent.layout.width >= 320)}>
      {fits && ready && Banner && sdk ? (
        <View style={styles.box}>
          <Text style={styles.caption}>{testMode ? (currentLanguage() === 'tr' ? 'Test reklamı' : 'Test ad') : (currentLanguage() === 'tr' ? 'Reklam' : 'Ad')}</Text>
          <Banner
            size={sdk.BannerAdSize.BANNER}
            unitId={realUnit ?? sdk.TestIds.BANNER}
            requestOptions={options}
            onAdLoaded={() => setLoaded(true)}
            onAdFailedToLoad={() => {
              if (!loaded) setReady(false);
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  slot: { alignSelf: 'stretch', alignItems: 'center' },
  box: { marginTop: 16, marginBottom: 8, gap: 6, alignItems: 'center', minHeight: 70 },
  caption: { fontSize: 11, fontWeight: '600', color: '#635F78' },
  options: { paddingHorizontal: 18, minHeight: 50, justifyContent: 'center' },
  text: { color: '#473095', fontSize: 15, fontWeight: '600' },
});
