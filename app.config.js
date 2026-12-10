const baseConfig = require('./app.json').expo;

module.exports = ({ config }) => {
  const iosKey = process.env.GOOGLE_MAPS_IOS_API_KEY;
  const androidKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY;
  const mergedConfig = { ...baseConfig, ...config };
  const plugins = (mergedConfig.plugins ?? []).filter((plugin) => {
    const name = Array.isArray(plugin) ? plugin[0] : plugin;
    return name !== 'react-native-maps';
  });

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
  const otaRuntime = (process.env.ORVIAN_OTA_RUNTIME ?? '').trim();

  return {
    ...mergedConfig,
    ...(otaRuntime ? { runtimeVersion: otaRuntime } : {}),
    ios: { ...mergedConfig.ios, bundleIdentifier: 'dev.evocorp.orvian' },
    android: { ...mergedConfig.android, package: 'com.roamly.discovery' },
    plugins,
    extra: {
      ...mergedConfig.extra,
      googleMaps: { iosEnabled: Boolean(iosKey), androidEnabled: Boolean(androidKey) },
    },
  };
};
