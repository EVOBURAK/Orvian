import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useDiscovery } from '../context/DiscoveryContext';
import { brandSymbol, onboardingArtwork } from '../data/entryArtwork';
import { haptics } from '../services/haptics';
import { colors, radius, spacing, type } from '../theme';

const slides = [
  { id: 'discover', label: 'Keşfet', title: 'Yakındaki küçük keşifler.', body: 'Tarihî yerleri, müzeleri ve yol üstündeki seyir noktalarını haritada bul.', paper: '#E7EDE2' },
  { id: 'plan', label: 'Planla', title: 'Rotanı kendin çiz.', body: 'Başlangıcı ve varışı seç. Uğramak istediğin yerleri rotana ekle.', paper: '#F2E3D3' },
  { id: 'passport', label: 'Biriktir', title: 'Gittiğin şehirler pasaportunda.', body: 'Ziyaretlerini işaretle, şehir rozetleri kazan ve pasaportunu kişiselleştir.', paper: '#E7E9DF' },
  { id: 'name', label: 'Profil', title: 'Sana nasıl seslenelim?', body: 'Adın pasaportunda görünür. Profilinden istediğin zaman değiştirebilirsin.', paper: '#F1E8D9' },
] as const;

export function OnboardingScreen() {
  const { width, height } = useWindowDimensions();
  const { completeOnboarding, updateProfile } = useDiscovery();
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const currentPage = useRef(0);
  const [page, setPage] = useState(0);
  const [name, setName] = useState('');
  const lastIndex = slides.length - 1;
  const last = page === lastIndex;
  const artworkHeight = Math.round(Math.min(420, Math.max(180, height * 0.41)));

  useEffect(() => {
    scroller.current?.scrollTo({ x: currentPage.current * width, animated: false });
  }, [width]);

  function selectPage(next: number) {
    const index = Math.max(0, Math.min(lastIndex, next));
    currentPage.current = index;
    setPage(index);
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
      <View style={styles.header}>
        <View style={styles.brand}>
          <View style={styles.brandMark}><Image source={brandSymbol} style={styles.brandSymbol} accessible={false} /></View>
          <Text style={styles.brandName}>Veyora</Text>
        </View>
        {!last ? <Pressable accessibilityRole="button" onPress={() => goTo(lastIndex)} style={styles.skip}>
          <Text style={styles.skipText}>Atla</Text>
        </Pressable> : null}
      </View>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView ref={scroller} horizontal pagingEnabled showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
          onMomentumScrollEnd={(event) => selectPage(Math.round(event.nativeEvent.contentOffset.x / Math.max(1, width)))}
          style={styles.flex}>
          {slides.map((item, index) => {
            const isCurrent = page === index;
            const isName = index === lastIndex;
            return (
              <View key={item.id} style={{ width }} accessibilityElementsHidden={!isCurrent}
                importantForAccessibility={isCurrent ? 'auto' : 'no-hide-descendants'}>
                <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
                  keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
                  contentContainerStyle={styles.page}>
                  <View style={[styles.artPanel, { backgroundColor: item.paper, height: isName ? artworkHeight * 0.69 : artworkHeight }]}>
                    <Image source={onboardingArtwork[item.id]} style={styles.art} resizeMode="contain" accessible={false} fadeDuration={0} />
                  </View>
                  <View style={styles.copy}>
                    <Text style={styles.label}>{item.label.toLocaleUpperCase('tr-TR')}</Text>
                    <Text accessibilityRole="header" accessibilityLanguage="tr-TR" style={styles.title}>{item.title}</Text>
                    <Text style={styles.body}>{item.body}</Text>
                    {isName ? <TextInput accessibilityLabel="Adın" value={name} onChangeText={setName} maxLength={48}
                      placeholder="Adın (isteğe bağlı)" placeholderTextColor={colors.muted}
                      returnKeyType="done" onSubmitEditing={finish} style={styles.input} /> : null}
                  </View>
                </ScrollView>
              </View>
            );
          })}
        </ScrollView>

        <View style={styles.footer}>
          <View accessible accessibilityLabel={(page + 1) + ' / ' + slides.length + ' adım'} style={styles.dots}>
            {slides.map((item, index) => <View key={item.id} style={[styles.dot, index === page && styles.dotActive]} />)}
          </View>
          <Pressable accessibilityRole="button" onPress={() => last ? finish() : goTo(page + 1)}
            style={({ pressed }) => [styles.cta, pressed && styles.pressed]}>
            <Text style={styles.ctaText}>{last ? 'Keşfetmeye başla' : 'Devam'}</Text>
            <Ionicons name="arrow-forward" size={20} color={colors.onDark} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 22, minHeight: 56 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  brandMark: { width: 32, height: 32, borderRadius: 11, backgroundColor: colors.greenDark, alignItems: 'center', justifyContent: 'center' },
  brandSymbol: { width: 24, height: 24 },
  brandName: { ...type.title, color: colors.ink, fontSize: 23 },
  skip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 10 },
  skipText: { ...type.caption, color: colors.greenDark, fontWeight: '700', fontSize: 15 },
  page: { width: '100%', maxWidth: 580, alignSelf: 'center', paddingHorizontal: 22, paddingTop: 5, paddingBottom: spacing.sm },
  artPanel: { borderRadius: radius.xl, justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  art: { width: '87%', height: '93%', maxWidth: 390 },
  copy: { gap: 7, paddingTop: 19 },
  label: { ...type.eyebrow, color: colors.green, fontSize: 11 },
  title: { ...type.display, color: colors.ink, fontSize: 34, lineHeight: 39 },
  body: { ...type.body, color: colors.muted, maxWidth: 420 },
  input: { minHeight: 48, paddingHorizontal: spacing.sm, borderRadius: radius.md, borderColor: colors.line, borderWidth: 1,
    backgroundColor: colors.surface, color: colors.ink, fontSize: 16, marginTop: 5 },
  footer: { width: '100%', maxWidth: 580, alignSelf: 'center', paddingHorizontal: 22, paddingTop: spacing.xs, paddingBottom: spacing.sm, gap: 11 },
  dots: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 4, backgroundColor: colors.sand },
  dotActive: { width: 21, backgroundColor: colors.greenDark },
  cta: { minHeight: 52, borderRadius: radius.md, backgroundColor: colors.greenDark, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  ctaText: { color: colors.onDark, fontSize: 16, fontWeight: '700' },
  pressed: { opacity: 0.75 },
});
