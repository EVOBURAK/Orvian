import { ExternalLinkProvider } from './src/components/ExternalLinkDialog';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo } from 'react';
import type React from 'react';
import { AppState } from 'react-native';
import { initialWindowMetrics, SafeAreaProvider } from 'react-native-safe-area-context';
import { MotionPreferences } from './src/components/motion';
import { GlassPreferences } from './src/components/Glass';
import { AppUpdateProvider } from './src/context/AppUpdateContext';
import { IntroGate } from './src/components/IntroGate';
import { SocialProvider, useSocial } from './src/context/SocialContext';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { LanguageProvider } from './src/i18n';
import { DiscoveryProvider, useDiscoveryStartup } from './src/context/DiscoveryContext';
import { coreAvailable } from './src/core/native';
import { CoreMissingScreen } from './src/components/CoreMissingScreen';
import { colors } from './src/theme';
import { LegalHost } from './src/components/LegalSheet';

// Başlık yazısı Zodiak (Fontshare, ITF Free Font License). Anahtarlar PostScript adlarıyla aynı: iOS ağırlık eşlemesi
// ("Zodiak" ailesi) ve Android'de doğrudan dosya adıyla kullanım ikisi de çalışır.
const fontAssets = {
  'Zodiak-Regular': require('./assets/fonts/Zodiak-Regular.otf'),
  'Zodiak-Bold': require('./assets/fonts/Zodiak-Bold.otf'),
  'Zodiak-Italic': require('./assets/fonts/Zodiak-Italic.otf'),
};

function SignedInApp() {
  const { DefaultTheme, NavigationContainer } = require('@react-navigation/native') as typeof import('@react-navigation/native');
  const { TabNavigator } = require('./src/navigation/TabNavigator') as typeof import('./src/navigation/TabNavigator');
  const { PremiumProvider } = require('./src/context/PremiumContext') as typeof import('./src/context/PremiumContext');
  const { UndoProvider } = require('./src/context/UndoContext') as typeof import('./src/context/UndoContext');
  const { PassportStampHost } = require('./src/components/PassportStamp') as typeof import('./src/components/PassportStamp');
  const { NotificationCenter } = require('./src/components/social/NotificationCenter') as typeof import('./src/components/social/NotificationCenter');
  const { SharedTripsProvider } = require('./src/context/SharedTripsContext') as typeof import('./src/context/SharedTripsContext');
  const theme = useMemo(() => ({
    ...DefaultTheme,
    colors: { ...DefaultTheme.colors, primary: colors.green, background: colors.background, card: colors.surface, text: colors.ink, border: colors.line },
  }), [DefaultTheme]);
  return <PremiumProvider>
    <UndoProvider>
      <SharedTripsProvider>
      <NavigationContainer theme={theme}>
        <StatusBar style="dark" />
        <TabNavigator />
        <NotificationCenter />
      </NavigationContainer>
      </SharedTripsProvider>
      <PassportStampHost />
    </UndoProvider>
  </PremiumProvider>;
}

const signedInApp = <SignedInApp />;

/** Gezi/ziyaret/profil verisi hesaba özel: hesap değişince sağlayıcı baştan kurulur, önceki hesabın verisi görünmez. */
function AccountData({ children }: { children: React.ReactNode }) {
  const { status, account } = useAuth();
  const accountId = status === 'signedIn' ? account?.id : undefined;
  return <DiscoveryProvider key={accountId ?? 'oturum-yok'} accountId={accountId} accountName={accountId ? account?.name : undefined}>{children}</DiscoveryProvider>;
}

function Root({ fontsReady }: { fontsReady: boolean }) {
  const { hydrated, onboarded } = useDiscoveryStartup();
  const { status, account, loginChallenge } = useAuth();
  const social=useSocial();
  if (!hydrated || status === 'loading') return <StatusBar style="dark" />;
  if (status !== 'signedIn' || !account) {
    // E-postayla girişte kod bekleniyor (her girişte, 11 Aralık 2026).
    if (loginChallenge) {
      const { LoginCodeGate } = require('./src/components/account/LoginCodeGate') as typeof import('./src/components/account/LoginCodeGate');
      return <><StatusBar style="dark" /><LoginCodeGate /></>;
    }
    const { AuthFlow } = require('./src/screens/auth/AuthFlow') as typeof import('./src/screens/auth/AuthFlow');
    return <><StatusBar style="dark" /><AuthFlow /></>;
  }
  // Hesap yedeği otomatik eşitlenir. Kullanıcı adı ayrıca sunucuda onaylanır.
  const { AccountHost } = require('./src/components/account/AccountHost') as typeof import('./src/components/account/AccountHost');
  // E-postayla açılan hesap kod girilmeden uygulamaya giremez (sunucu tanımlı değilse, yani geliştirmede, atlanır).
  const { apiEnabled } = require('./src/services/social/api') as typeof import('./src/services/social/api');
  if (apiEnabled && account.provider === 'email' && !account.emailVerified) {
    const { EmailVerifyGate } = require('./src/components/account/EmailVerifyGate') as typeof import('./src/components/account/EmailVerifyGate');
    return <><StatusBar style="dark" /><EmailVerifyGate /></>;
  }

  if (!onboarded || (apiEnabled && !social.me?.chosen)) {
    const { OnboardingScreen } = require('./src/screens/OnboardingScreen') as typeof import('./src/screens/OnboardingScreen');
    return <><StatusBar style="dark" /><OnboardingScreen /><AccountHost /></>;
  }
  return fontsReady ? <>{signedInApp}<AccountHost /></> : <StatusBar style="dark" />;
}

export default function App() {
  useEffect(() => {
    const appState = AppState.addEventListener('change', (state) => {
      if (state !== 'background') return;
      const { flushTileWrites } = require('./src/services/tileCache') as typeof import('./src/services/tileCache');
      void flushTileWrites();
    });
    const memoryWarning = AppState.addEventListener('memoryWarning', () => {
      const { trimTileMemory } = require('./src/services/tileCache') as typeof import('./src/services/tileCache');
      trimTileMemory();
    });
    return () => { appState.remove(); memoryWarning.remove(); };
  }, []);
  // Yazı tipleri yüklenirken oturum ve kayıtlı gezi verileri kendi okumalarına başlar.
  const [fontsLoaded, fontError] = useFonts(fontAssets);
  // Harita/rota hesapları yalnız Rust çekirdeğinde: çekirdeksiz derlemede uygulama açılmaz (JS yedeği yok).
  if (!coreAvailable) return <SafeAreaProvider initialMetrics={initialWindowMetrics}><CoreMissingScreen /></SafeAreaProvider>;
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics} style={{ backgroundColor: colors.background }}>
      <LanguageProvider>
      <GlassPreferences>
        <MotionPreferences>
          <ExternalLinkProvider>
          <AuthProvider>
            <IntroGate>
            <AccountData>
              <SocialProvider>
                <AppUpdateProvider>
                  <Root fontsReady={fontsLoaded || Boolean(fontError)} />
                  <LegalHost />
                </AppUpdateProvider>
              </SocialProvider>
            </AccountData>
            </IntroGate>
          </AuthProvider>
          </ExternalLinkProvider>
        </MotionPreferences>
      </GlassPreferences>
      </LanguageProvider>
    </SafeAreaProvider>
  );
}
