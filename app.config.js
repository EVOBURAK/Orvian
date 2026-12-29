const baseConfig = require('./app.json').expo;

module.exports = ({ config }) => {
  const iosKey = process.env.GOOGLE_MAPS_IOS_API_KEY;
  const androidKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY;
  const mergedConfig = { ...baseConfig, ...config };
  const plugins = (mergedConfig.plugins ?? []).filter((plugin) => {
    const name = Array.isArray(plugin) ? plugin[0] : plugin;
    return name !== 'react-native-maps';
  });

  // AdMob uygulama kimlikleri: gerçekleri EAS ortamında ADMOB_IOS_APP_ID / ADMOB_ANDROID_APP_ID (yoksa Google'ın örnek kimlikleri).
  // Android'de android/ yerel olduğundan AndroidManifest'teki APPLICATION_ID elle eşitlenir.
  const admobIos = (process.env.ADMOB_IOS_APP_ID ?? '').trim() || 'ca-app-pub-3940256099942544~1458002511';
  const admobAndroid = (process.env.ADMOB_ANDROID_APP_ID ?? '').trim() || 'ca-app-pub-3940256099942544~3347511713';
  plugins.push(['react-native-google-mobile-ads', {
    androidAppId: admobAndroid,
    iosAppId: admobIos,
    delayAppMeasurementInit: true, optimizeInitialization: true, optimizeAdLoading: true,
  }]);

  plugins.push([
    'react-native-maps',
    {
      ...(iosKey ? { iosGoogleMapsApiKey: iosKey } : {}),
      ...(androidKey ? { androidGoogleMapsApiKey: androidKey } : {}),
    },
  ]);

  // Google ile giriş: iOS'ta Google'ın dönüş adresi için ters çevrilmiş iOS istemci kimliği URL şeması olarak eklenir
  // (123-abc.apps.googleusercontent.com → com.googleusercontent.apps.123-abc). Kimlik yoksa eklenti eklenmez.
  const googleIosClientId = (process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? '').trim();
  const googleIosMatch = /^([\w-]+)\.apps\.googleusercontent\.com$/.exec(googleIosClientId);
  const withoutGoogle = plugins.filter((plugin) => (Array.isArray(plugin) ? plugin[0] : plugin) !== '@react-native-google-signin/google-signin');
  plugins.length = 0;
  plugins.push(...withoutGoogle);
  if (googleIosMatch) {
    plugins.push(['@react-native-google-signin/google-signin', { iosUrlScheme: 'com.googleusercontent.apps.' + googleIosMatch[1] }]);
  }

  // Eski bir derlemeye OTA göndermek için (yalnız `eas update` sırasında): ORVIAN_OTA_RUNTIME=<o derlemenin runtime'ı>.
  // Yalnız JS'in o derlemenin native koduyla uyumlu olduğu biliniyorsa kullan (ör. yeni native modül isteğe bağlıysa).
  // Verilmezse hiçbir şey değişmez: runtime parmak izinden hesaplanır.
  const carPlay = process.env.ORVIAN_CARPLAY_ENABLED === '1';
  const manifest = mergedConfig.ios?.infoPlist?.UIApplicationSceneManifest || {};
  const carPlayConfig = carPlay ? {
    entitlements: { ...mergedConfig.ios?.entitlements, 'com.apple.developer.carplay-maps': true },
    infoPlist: { ...mergedConfig.ios?.infoPlist, UIApplicationSceneManifest: {
      ...manifest, UIApplicationSupportsMultipleScenes: true, UISceneConfigurations: {
        UIWindowSceneSessionRoleApplication: [{ UISceneConfigurationName: 'Default Configuration', UISceneDelegateClassName: 'EXExpoAppSceneDelegate' }],
        ...manifest.UISceneConfigurations,
        CPTemplateApplicationSceneSessionRoleApplication: [{
          UISceneClassName: 'CPTemplateApplicationScene', UISceneConfigurationName: 'Orvian Navigation',
          UISceneDelegateClassName: 'OrvianCarScene',
        }],
      },
    } },
  } : {};
  const otaRuntime = (process.env.ORVIAN_OTA_RUNTIME ?? '').trim();
  // Acil güncelleme (src/services/updateUrgency.ts): yalnız `eas update` sırasında, ISO zaman. Verilmezse yapılandırma değişmez.
  const urgentSince = (process.env.ORVIAN_OTA_URGENT ?? '').trim();
  if (urgentSince && !Number.isFinite(Date.parse(urgentSince))) throw new Error('ORVIAN_OTA_URGENT ISO zaman olmalı, ör. 2026-12-30T10:00:00Z');

  return {
    ...mergedConfig,
    ...(otaRuntime ? { runtimeVersion: otaRuntime } : {}),
    // Expo'suz Xcode derlemesi (GitHub) widget hedefinin ekibini buradan alır; tanımsızken yapılandırma değişmez.
    ios: { ...mergedConfig.ios, ...carPlayConfig, bundleIdentifier: 'dev.evocorp.orvian',
      ...(process.env.ORVIAN_APPLE_TEAM_ID ? { appleTeamId: process.env.ORVIAN_APPLE_TEAM_ID } : {}) },
    android: { ...mergedConfig.android, package: 'com.roamly.discovery' },
    plugins,
    extra: {
      ...mergedConfig.extra,
      googleMaps: { iosEnabled: Boolean(iosKey), androidEnabled: Boolean(androidKey) },
      ...(urgentSince ? { urgentSince } : {}),
    },
  };
};
