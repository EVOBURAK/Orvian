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

  return {
    ...mergedConfig,
    ios: { ...mergedConfig.ios, bundleIdentifier: 'com.roamly.discovery' },
    android: { ...mergedConfig.android, package: 'com.roamly.discovery' },
    plugins,
    extra: {
      ...mergedConfig.extra,
      googleMaps: { iosEnabled: Boolean(iosKey), androidEnabled: Boolean(androidKey) },
    },
  };
};
