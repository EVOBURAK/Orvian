import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TravelBackdrop, TravelButton, TravelMaterial, TravelPanel, travel } from '../components/TravelUI';
import { useDiscovery } from '../context/DiscoveryContext';
import { brandSymbol, onboardingArtwork } from '../data/entryArtwork';
import { haptics } from '../services/haptics';

const slides = [
  { art: 'discover', icon: 'compass-outline', title: 'Yeni yerler keşfet', body: 'Şehirleri, müzeleri ve seyir noktalarını ara. İlgini çeken yerleri kaydet.' },
  { art: 'plan', icon: 'trail-sign-outline', title: 'Rotanı planla', body: 'Durakları sırala, gezini günlere ayır ve hazır olduğunda yol tarifini aç.' },
  { art: 'passport', icon: 'book-outline', title: 'Yolculuklarını biriktir', body: 'Gittiğin yerleri işaretle. Fotoğrafların, notların ve şehir rozetlerin pasaportunda biriksin.' },
  { art: 'name', icon: 'person-outline', title: 'Sana nasıl seslenelim?', body: 'İstersen pasaportunda görünecek bir ad seç.' },
] as const;

export function OnboardingScreen() {
  const { width, height } = useWindowDimensions();
  const artworkHeight = Math.max(132, Math.min(230, height * 0.25));
  const { completeOnboarding, updateProfile } = useDiscovery();
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const currentPage = useRef(0);
  const [page, setPage] = useState(0);
  const [name, setName] = useState('');
  const lastIndex = slides.length - 1;
  const last = page === lastIndex;

  useEffect(() => {
    scroller.current?.scrollTo({ x: currentPage.current * width, animated: false });
  }, [width]);

  function selectPage(index: number) {
    const next = Math.max(0, Math.min(lastIndex, index));
    currentPage.current = next;
    setPage(next);
  }

  function goTo(index: number) {
    haptics.selection();
    selectPage(index);
    scroller.current?.scrollTo({ x: currentPage.current * width, animated: true });
  }

  function finish() {
    haptics.success();
    if (name.trim()) updateProfile({ name });
    completeOnboarding();
  }

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <TravelBackdrop />
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <Image source={brandSymbol} style={styles.brandIcon} accessible={false} />
          <Text style={styles.brand}>Veyora</Text>
        </View>
        {!last ? <Pressable accessibilityRole="button" onPress={() => goTo(lastIndex)}
          style={({ pressed }) => [styles.skip, pressed && styles.pressed]}>
          <TravelMaterial radius={22} />
          <Text style={styles.skipText}>Atla</Text>
        </Pressable> : null}
      </View>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView ref={scroller} horizontal pagingEnabled showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
          onMomentumScrollEnd={(event) => selectPage(Math.round(event.nativeEvent.contentOffset.x / Math.max(1, width)))}
          style={styles.flex}>
          {slides.map((item, index) => (
            <View key={item.icon} style={{ width }} accessibilityElementsHidden={page !== index}
              importantForAccessibility={page === index ? 'auto' : 'no-hide-descendants'}>
              <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.content}>
                <TravelPanel style={styles.slidePanel}>
                  <View style={[styles.artworkFrame, { height: artworkHeight }]}>
                    <LinearGradient pointerEvents="none" colors={['#D5E9E0', '#F5F8F7']} start={{ x: 0.08, y: 0 }} end={{ x: 0.88, y: 1 }} style={StyleSheet.absoluteFill} />
                    <Image source={onboardingArtwork[item.art]} style={styles.artwork} resizeMode="contain" accessible={false} />
                    <View style={styles.mark} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                      <TravelMaterial radius={22} />
                      <Ionicons name={item.icon} size={21} color={travel.ink} />
                    </View>
                  </View>
                  <View style={styles.slideCopy}>
                    <Text accessibilityRole="header" style={styles.title}>{item.title}</Text>
                    <Text style={styles.body}>{item.body}</Text>
                    {index === lastIndex ? <TextInput accessibilityLabel="Adın" value={name} onChangeText={setName} maxLength={48}
                      placeholder="Adın (isteğe bağlı)" placeholderTextColor={travel.muted}
                      returnKeyType="done" onSubmitEditing={finish} style={styles.input} /> : null}
                  </View>
                </TravelPanel>
              </ScrollView>
            </View>
          ))}
        </ScrollView>
        <View style={styles.footer}>
          <TravelPanel style={styles.footerPanel}>
            <View accessible accessibilityLabel={(page + 1) + ' / ' + slides.length + ' adım'} style={styles.progress}>
              {slides.map((item, index) => <View key={item.icon} style={[styles.segment, index === page && styles.segmentCurrent]} />)}
            </View>
            <TravelButton title={last ? 'Keşfetmeye başla' : 'Devam'} icon="arrow-forward-outline" onPress={last ? finish : () => goTo(page + 1)} />
          </TravelPanel>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: travel.mint },
  flex: { flex: 1 },
  header: { minHeight: 55, width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 22, flexDirection: 'row',
    alignItems: 'center', justifyContent: 'space-between' },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  brandIcon: { width: 34, height: 34, borderRadius: 10, resizeMode: 'contain' },
  brand: { color: travel.ink, fontSize: 23, fontWeight: '800', letterSpacing: -0.6 },
  skip: { minHeight: 44, paddingHorizontal: 14, borderRadius: 22, justifyContent: 'center' },
  skipText: { color: travel.ink, fontSize: 14, fontWeight: '700' },
  pressed: { opacity: 0.72 },
  content: { flexGrow: 1, justifyContent: 'center', width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 20, paddingVertical: 10 },
  slidePanel: { padding: 9, borderRadius: 30 },
  artworkFrame: { justifyContent: 'center', alignItems: 'center', overflow: 'hidden', borderRadius: 23, backgroundColor: '#E7F2EB' },
  artwork: { width: '100%', height: '100%' },
  mark: { position: 'absolute', left: 11, top: 11, width: 43, height: 43, borderRadius: 22, justifyContent: 'center', alignItems: 'center' },
  slideCopy: { paddingHorizontal: 12, paddingTop: 14, paddingBottom: 12, gap: 8 },
  title: { color: travel.ink, fontSize: 33, lineHeight: 39, fontWeight: '800', letterSpacing: -0.95 },
  body: { color: travel.muted, fontSize: 15, lineHeight: 22, maxWidth: 380 },
  input: { minHeight: 50, backgroundColor: '#FFFFFFC9', borderRadius: 16, borderWidth: 1, borderColor: travel.line,
    color: travel.ink, fontSize: 16, paddingHorizontal: 13, paddingVertical: 8, marginTop: 4 },
  footer: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 5, paddingBottom: 11 },
  footerPanel: { padding: 10, borderRadius: 26, gap: 11 },
  progress: { justifyContent: 'center', flexDirection: 'row', alignItems: 'center', minHeight: 9, gap: 6 },
  segment: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#B6C9BE' },
  segmentCurrent: { width: 22, backgroundColor: '#2F5445' },
});
