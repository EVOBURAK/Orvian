import { DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { useMemo } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { MotionPreferences } from './src/components/motion';
import { GlassPreferences } from './src/components/Glass';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { DiscoveryProvider, useDiscovery } from './src/context/DiscoveryContext';
import { PremiumProvider } from './src/context/PremiumContext';
import { AuthFlow } from './src/screens/auth/AuthFlow';
import { UndoProvider } from './src/context/UndoContext';
import { PassportStampHost } from './src/components/PassportStamp';
import { TabNavigator } from './src/navigation/TabNavigator';
import { OnboardingScreen } from './src/screens/OnboardingScreen';
import { colors } from './src/theme';

// Başlık yazısı Zodiak (Fontshare, ITF Free Font License). Anahtarlar PostScript adlarıyla aynı: iOS ağırlık eşlemesi
// ("Zodiak" ailesi) ve Android'de doğrudan dosya adıyla kullanım ikisi de çalışır.
const fontAssets = {
  'Zodiak-Regular': require('./assets/fonts/Zodiak-Regular.otf'),
  'Zodiak-Bold': require('./assets/fonts/Zodiak-Bold.otf'),
  'Zodiak-Italic': require('./assets/fonts/Zodiak-Italic.otf'),
};

const theme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, primary: colors.green, background: colors.background, card: colors.surface, text: colors.ink, border: colors.line },
};

function Root() {
  const { onboarded } = useDiscovery();
  const { status, account } = useAuth();
  // PERFORMANS (1 Aralık 2026): Root bağlamı okuduğu için her bağlam değişiminde (harita taramasının yer kaydı dahil)
  // yeniden çiziliyor. Uygulama ağacı bir kez oluşturulan aynı öğe olarak döndürülür; böylece React gezgini ve bütün
  // sekmeleri yeniden çizmez (eskiden görünmeyen sekmeler de her seferinde baştan çiziliyordu).
  const app = useMemo(() => (
    <NavigationContainer theme={theme}>
      <StatusBar style="dark" />
      <TabNavigator />
    </NavigationContainer>
  ), []);
  // 1) Hesap durumu okunurken boş ekran (çok kısa). 2) Giriş yapılmamışsa karşılama/kayıt/giriş.
  // 3) Yeni kullanıcıya tanıtım. 4) Uygulama.
  if (status === 'loading') return <><StatusBar style="dark" /></>;
  if (status !== 'signedIn' || !account) return <><StatusBar style="dark" /><AuthFlow /></>;
  if (!onboarded) return <><StatusBar style="dark" /><OnboardingScreen /></>;
  return app;
}

export default function App() {
  // Yerel dosyadan yükleme birkaç milisaniye sürer; o ana kadar zemin rengi (yazı tipi yokken başlık çizilmez).
  const [fontsLoaded, fontError] = useFonts(fontAssets);
  if (!fontsLoaded && !fontError) return <View style={{ flex: 1, backgroundColor: colors.background }} />;
  return (
    <SafeAreaProvider style={{ backgroundColor: colors.background }}>
      <GlassPreferences>
        <MotionPreferences>
          <DiscoveryProvider>
            <AuthProvider>
              <PremiumProvider>
                <UndoProvider>
                  <Root />
                  <PassportStampHost />
                </UndoProvider>
              </PremiumProvider>
            </AuthProvider>
          </DiscoveryProvider>
        </MotionPreferences>
      </GlassPreferences>
    </SafeAreaProvider>
  );
}
