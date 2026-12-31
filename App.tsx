// İlk sırada kalmalı: Arapçada (sağdan sola) stiller kurulmadan önce çalışır.
import './src/i18n/direction';
// Karanlık tema: renk çevirisi ilk ekrandan önce kurulur.
import './src/appearance/install';
import { isDark, useAppearance } from './src/appearance/appearance';
import { ExternalLinkProvider } from './src/components/ExternalLinkDialog';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { Fragment, useEffect, useMemo, useState } from 'react';
import type React from 'react';
import { ActivityIndicator, AppState, View } from 'react-native';
import { initialWindowMetrics, SafeAreaProvider } from 'react-native-safe-area-context';
import { MotionPreferences } from './src/components/motion';
import { GlassPreferences } from './src/components/Glass';
import { AppUpdateProvider } from './src/context/AppUpdateContext';
import { AppAlertHost } from './src/components/AppAlert';
import { IntroGate } from './src/components/IntroGate';
import { SocialProvider, useSocial } from './src/context/SocialContext';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { LanguageProvider } from './src/i18n';
import { DiscoveryProvider, useDiscoveryStartup } from './src/context/DiscoveryContext';
import { GUEST_DATA_ID } from './src/services/guestData';
import { coreAvailable } from './src/core/native';
import { CoreMissingScreen } from './src/components/CoreMissingScreen';
import { colors } from './src/theme';
import { LegalHost } from './src/components/LegalSheet';
import { MediaLabHost } from './src/components/MediaLab';
import { touchWatch } from './src/services/quietTime';

// Başlık yazısı Zodiak (Fontshare, ITF Free Font License). Anahtarlar PostScript adlarıyla aynı: iOS ağırlık eşlemesi
// ("Zodiak" ailesi) ve Android'de doğrudan dosya adıyla kullanım ikisi de çalışır.
const fontAssets = {
  'Zodiak-Regular': require('./assets/fonts/Zodiak-Regular.otf'),
  'Zodiak-Bold': require('./assets/fonts/Zodiak-Bold.otf'),
  'Zodiak-Italic': require('./assets/fonts/Zodiak-Italic.otf'),
};

/** Misafir giriş ekranına hangi sekmeden gittiyse oraya döner. */
let currentTab: string | undefined;
let resumeTab: string | undefined;

/** Sekmeler ve pencereler. Tema değişince baştan kurulur (`key`), kullanıcı aynı sekmede kalır. */
function Tabs({ restored }: { restored: boolean }) {
  const { DefaultTheme, NavigationContainer } = require('@react-navigation/native') as typeof import('@react-navigation/native');
  const { TabNavigator } = require('./src/navigation/TabNavigator') as typeof import('./src/navigation/TabNavigator');
  const { PassportStampHost } = require('./src/components/PassportStamp') as typeof import('./src/components/PassportStamp');
  const { AccountGateHost } = require('./src/components/account/AccountGate') as typeof import('./src/components/account/AccountGate');
  const { SecondVisitOffer } = require('./src/components/plus/SecondVisitOffer') as typeof import('./src/components/plus/SecondVisitOffer');
  const { PlusGateHost } = require('./src/components/account/PlusGate') as typeof import('./src/components/account/PlusGate');
  const { NotificationCenter } = require('./src/components/social/NotificationCenter') as typeof import('./src/components/social/NotificationCenter');
  const { VisitSync } = require('./src/components/social/VisitSync') as typeof import('./src/components/social/VisitSync');
  const { ShakeToAsk } = require('./src/components/ShakeToAsk') as typeof import('./src/components/ShakeToAsk');
  const { WidgetSync } = require('./src/components/widget/WidgetSync') as typeof import('./src/components/widget/WidgetSync');
  const [navReady,markReady]=useState(false);
  const [initialState]=useState(()=>{
    const name=resumeTab??(restored?currentTab:undefined);
    resumeTab=undefined;
    return name?{routes:[{name}]}:undefined;
  });
  const theme = useMemo(() => ({
    ...DefaultTheme,
    dark: isDark(),
    colors: { ...DefaultTheme.colors, primary: colors.green, background: colors.background, card: colors.surface, text: colors.ink, border: colors.line },
  }), [DefaultTheme]);
  return <>
      <NavigationContainer theme={theme} initialState={initialState} onReady={()=>markReady(true)}
        onStateChange={(state)=>{currentTab=state?.routes[state.index]?.name;}}>
        <StatusBar style="dark" />
        <TabNavigator />
        {navReady && <NotificationCenter />}
        {navReady && <ShakeToAsk />}
      </NavigationContainer>
      <PassportStampHost />
      <AccountGateHost />
      <PlusGateHost />
      {navReady && <SecondVisitOffer />}
      <VisitSync />
      <WidgetSync />
  </>;
}

function SignedInApp() {
  const { PremiumProvider } = require('./src/context/PremiumContext') as typeof import('./src/context/PremiumContext');
  const { UndoProvider } = require('./src/context/UndoContext') as typeof import('./src/context/UndoContext');
  const { SharedTripsProvider } = require('./src/context/SharedTripsContext') as typeof import('./src/context/SharedTripsContext');
  const { revision } = useAppearance();
  return <PremiumProvider>
    <UndoProvider>
      <SharedTripsProvider><Tabs key={revision} restored={revision > 0} /></SharedTripsProvider>
    </UndoProvider>
  </PremiumProvider>;
}

const signedInApp = <SignedInApp />;

/** Gezi/ziyaret/profil verisi hesaba özel: hesap değişince sağlayıcı baştan kurulur, önceki hesabın verisi görünmez. */
function AccountData({ children }: { children: React.ReactNode }) {
  const { status, account } = useAuth();
  const accountId = status === 'signedIn' ? account?.id : status === 'guest' ? GUEST_DATA_ID : undefined;
  return <DiscoveryProvider key={accountId ?? 'oturum-yok'} accountId={accountId}
    accountName={status === 'signedIn' ? account?.name : undefined}>{children}</DiscoveryProvider>;
}

function Opening() {
  return <View style={{flex:1,alignItems:'center',justifyContent:'center',backgroundColor:'#F5F1FF'}}>
    <StatusBar style="dark"/><ActivityIndicator size="large" color="#643ABD"/>
  </View>;
}
function Root({ fontsReady }: { fontsReady: boolean }) {
  const { hydrated, onboarded } = useDiscoveryStartup();
  const { status, account, loginChallenge, signInOpen } = useAuth();
  const social=useSocial();
  const { revision } = useAppearance();
  useEffect(() => {
    if (status !== 'signedOut') return;
    const { clearHomeWidget } = require('./src/services/homeWidget') as typeof import('./src/services/homeWidget');
    void clearHomeWidget();
  }, [status]);
  if (!hydrated || status === 'loading') return <Opening/>;
  // Üye olmadan kullanım: kullanıcı adı adımı yok; hesap isteyen işler hesap kartını açar (services/accountGate.ts).
  if (status === 'guest' && !signInOpen) return fontsReady ? signedInApp : <Opening/>;
  if (status !== 'signedIn' || !account) {
    resumeTab = signInOpen ? currentTab : undefined;
    // E-postayla girişte kod bekleniyor (her girişte, 11 Aralık 2026).
    if (loginChallenge) {
      const { LoginCodeGate } = require('./src/components/account/LoginCodeGate') as typeof import('./src/components/account/LoginCodeGate');
      return <Fragment key={revision}><StatusBar style="dark" /><LoginCodeGate /></Fragment>;
    }
    const { AuthFlow } = require('./src/screens/auth/AuthFlow') as typeof import('./src/screens/auth/AuthFlow');
    return <Fragment key={revision}><StatusBar style="dark" /><AuthFlow /></Fragment>;
  }
  // Hesap yedeği otomatik eşitlenir. Kullanıcı adı ayrıca sunucuda onaylanır.
  const { AccountHost } = require('./src/components/account/AccountHost') as typeof import('./src/components/account/AccountHost');
  // E-postayla açılan hesap kod girilmeden uygulamaya giremez (sunucu tanımlı değilse, yani geliştirmede, atlanır).
  const { apiEnabled } = require('./src/services/social/api') as typeof import('./src/services/social/api');
  if (apiEnabled && account.provider === 'email' && !account.emailVerified) {
    const { EmailVerifyGate } = require('./src/components/account/EmailVerifyGate') as typeof import('./src/components/account/EmailVerifyGate');
    return <Fragment key={revision}><StatusBar style="dark" /><EmailVerifyGate /></Fragment>;
  }

  // Topluluk hesabı yaş sınırlı (Resmî Gazete 33396 ve App Store 1.2.1): hesap başına bir kez sorulur, tarih saklanmaz.
  // Yanıtı sunucu da bilir (SocialContext); hesap başka cihazda geçtiyse sorulmasın diye önce cevabı beklenir.
  if (apiEnabled && !account.ageConfirmed && !social.me?.ageConfirmed) {
    if (social.status === 'connecting') return <Opening/>;
    const { AgeGate } = require('./src/components/account/AgeGate') as typeof import('./src/components/account/AgeGate');
    return <Fragment key={revision}><StatusBar style="dark" /><AgeGate /></Fragment>;
  }

  // AccountHost iki durumda da aynı yerde durur: ekran değişirken sürmekte olan yedek eşitlemesi baştan başlamaz.
  let screen = fontsReady ? signedInApp : <Opening/>;
  if (!onboarded || (apiEnabled && !social.me?.chosen)) {
    const { OnboardingScreen } = require('./src/screens/OnboardingScreen') as typeof import('./src/screens/OnboardingScreen');
    screen = <Fragment key={revision}><StatusBar style="dark" /><OnboardingScreen /></Fragment>;
  }
  return <>{screen}<AccountHost /></>;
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
  useAppearance();
  // Yazı tipleri yüklenirken oturum ve kayıtlı gezi verileri kendi okumalarına başlar.
  const [fontsLoaded, fontError] = useFonts(fontAssets);
  // Harita/rota hesapları yalnız Rust çekirdeğinde: çekirdeksiz derlemede uygulama açılmaz (JS yedeği yok).
  if (!coreAvailable) return <SafeAreaProvider initialMetrics={initialWindowMetrics}><CoreMissingScreen /></SafeAreaProvider>;
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics} style={{ backgroundColor: colors.background }} {...touchWatch}>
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
                  <MediaLabHost />
                </AppUpdateProvider>
              </SocialProvider>
            </AccountData>
            </IntroGate>
            <AppAlertHost />
          </AuthProvider>
          </ExternalLinkProvider>
        </MotionPreferences>
      </GlassPreferences>
      </LanguageProvider>
    </SafeAreaProvider>
  );
}
