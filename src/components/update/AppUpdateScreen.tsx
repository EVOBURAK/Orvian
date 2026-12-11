import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Image, Keyboard, Modal, Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FullWindowOverlay } from 'react-native-screens';
import type { Release, ReleaseNote } from '../../data/releaseNotes';
import type { IconName } from '../../icons';
import type { StoreRelease } from '../../services/storeVersion';
import { useGlassMode } from '../Glass';
import { SpringPressable, useReduceMotion } from '../motion';
import { TravelMaterial } from '../TravelUI';

export type UpdateScreenKind = 'update' | 'store' | 'whatsNew';

const symbol = require('../../../assets/brand/orvian-symbol.png');
const downloadArtwork = require('../../../assets/experience/orvian-update-mascot.webp');
const discoveryArtwork = require('../../../assets/experience/orvian-discover-explorer.webp');

const ink = '#18142C';
const muted = '#514760';
const accent = '#5740B4';

const accentTints = [
  { background: '#EDE4FD', ink: '#5740B4' },
  { background: '#DFF2E7', ink: '#245C47' },
  { background: '#FCEAD5', ink: '#764917' },
] as const;

const updateSteps: ReleaseNote[] = [
  { icon: 'cloud-download-outline', title: 'Uygulama içinden yükleme', detail: 'Güncelleme Orvian üzerinden indirilir.' },
  { icon: 'refresh-outline', title: 'Otomatik yeniden açılış', detail: 'Yükleme tamamlandığında Orvian yeniden açılır.' },
];

export function AppUpdateScreen({ kind, release, store, installing, downloaded = false, progress, error, navigationRunning, onPrimary, onClose }: {
  kind: UpdateScreenKind | null;
  release: Release;
  store?: StoreRelease;
  installing: boolean;
  downloaded?: boolean;
  /** 0–1, güncelleme indirilirken biliniyorsa sağlanır. */
  progress?: number;
  error: boolean;
  navigationRunning: boolean;
  onPrimary: () => void;
  onClose: () => void;
}) {
  const { top, left, right, bottom } = useSafeAreaInsets();
  const { height, fontScale } = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const visible = Boolean(kind);
  useEffect(() => {
    if (Platform.OS === 'ios' && visible) Keyboard.dismiss();
  }, [visible]);
  // Native modül kapanış geçişi sürerken önceki içeriği göster.
  const lastKind = useRef<UpdateScreenKind | null>(null);
  if (kind) lastKind.current = kind;
  const shown = kind ?? (Platform.OS === 'ios' ? null : lastKind.current);
  if (!shown) return null;

  const downloading = shown === 'update' && installing;
  const waitingForNavigation = shown === 'update' && navigationRunning;
  const showError = shown === 'update' && error && !installing;
  const storeError = shown === 'store' && error;
  const canDismiss = shown === 'whatsNew' && !installing;
  const compact = height < 720 || fontScale > 1.4;
  // Yenilikler ekranında görsel küçük: liste ekrana sığsın, kaydırmadan okunsun (11 Aralık 2026).
  const artworkHeight = shown === 'whatsNew'
    ? Math.min(compact ? 112 : 150, Math.max(96, Math.round(height * 0.17)))
    : Math.min(compact ? 160 : 218, Math.max(108, Math.round(height * (compact ? 0.23 : 0.27))));
  const content: Record<UpdateScreenKind, { title: string; body?: string; primary: string; icon: IconName; sceneIcon: IconName }> = {
    update: {
      title: downloading ? 'Orvian güncelleniyor' : downloaded ? 'Güncelleme indirildi' : 'Yeni güncelleme hazır',
      body: downloading ? 'Yükleme tamamlanana kadar Orvian’ı açık tut.' : downloaded
        ? 'Yeni sürümü açmak için Orvian’ı yeniden başlat.' : 'Yeni özellikleri ve düzeltmeleri yükleyerek devam et.',
      primary: downloaded ? 'Yeniden başlat' : showError ? 'Tekrar dene' : 'Şimdi güncelle',
      icon: downloaded || showError ? 'refresh-outline' : 'download-outline',
      sceneIcon: downloaded ? 'checkmark-outline' : 'cloud-download-outline',
    },
    store: {
      title: store?.version ? 'Orvian ' + store.version + ' hazır' : 'Yeni Orvian sürümü hazır',
      body: 'Yeni sürümü App Store’dan yükle, ardından Orvian’ı yeniden aç.',
      primary: storeError ? 'App Store’u tekrar aç' : 'App Store’da güncelle',
      icon: 'logo-apple',
      sceneIcon: 'logo-apple',
    },
    whatsNew: {
      title: release.title,
      body: release.notes.length + ' yenilik · Orvian güncellendi',
      primary: 'Keşfe devam',
      icon: 'arrow-forward-outline',
      sceneIcon: 'checkmark-outline',
    },
  };
  const copy = content[shown];
  const storeNotes = shown === 'store'
    ? store?.notes?.split(/\n+/).map((line) => line.replace(/^[-•*·\s]+/, '').trim()).filter(Boolean).slice(0, 5)
    : undefined;
  const notes = shown === 'whatsNew' ? release.notes
    : shown === 'store' ? (storeNotes ?? []).map((title): ReleaseNote => ({ title, detail: '', icon: 'sparkles-outline' }))
      : downloaded ? [] : updateSteps;

  const screen = (
    <View style={[styles.screen, { paddingLeft: left, paddingRight: right }]} accessibilityViewIsModal
      onAccessibilityEscape={canDismiss ? onClose : undefined}>
      {kind ? <StatusBar style="dark" /> : null}
      <LinearGradient pointerEvents="none" colors={['#F0E9FF', '#F8F6FD', '#F5F2FC']} locations={[0, 0.47, 1]}
        start={{ x: 0, y: 0 }} end={{ x: 0.85, y: 1 }} style={StyleSheet.absoluteFill} />
      <View pointerEvents="none" style={styles.corner}>
        <LinearGradient colors={['#D6F3E6', '#EAF2D9', '#F0E9FF00']} locations={[0, 0.44, 1]}
          start={{ x: 0.9, y: 0 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} />
      </View>
      <ScrollView style={styles.scroll} contentContainerStyle={[styles.content, { paddingTop: top + (compact ? 12 : 20) }]}
        contentInsetAdjustmentBehavior="never" showsVerticalScrollIndicator={false}>
        <View style={[styles.main, compact && styles.compact]}>
          <UpdateArtwork height={artworkHeight} icon={copy.sceneIcon} largeText={fontScale > 1.4}
            readyToExplore={shown === 'whatsNew' || (shown === 'update' && downloaded)} />
          <View style={styles.heading}>
            <Text style={styles.title} accessibilityRole="header">{copy.title}</Text>
            {copy.body ? <Text style={styles.body}>{copy.body}</Text> : null}
          </View>
          {notes.length > 0 ? <UpdateNotes notes={notes} separate={shown === 'whatsNew'} /> : null}
        </View>
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: Math.max(bottom, 16) + 6 }]}>
        <LinearGradient pointerEvents="none" colors={['#F5F2FC00', '#F5F2FC', '#F5F2FC']} locations={[0, 0.25, 1]}
          style={StyleSheet.absoluteFill} />
        <View style={styles.actions}>
          {waitingForNavigation ? <UpdateFeedback icon="navigate-outline" text="Güncelleme için navigasyonun tamamlanması bekleniyor." /> : null}
          {showError && !waitingForNavigation ? <UpdateFeedback icon="alert-circle-outline" warning text={downloaded
            ? 'Orvian yeniden açılamadı. Tekrar deneyebilirsin.' : 'İndirme tamamlanamadı. Bağlantını kontrol edip tekrar dene.'} /> : null}
          {storeError ? <UpdateFeedback icon="alert-circle-outline" text="App Store açılamadı. Tekrar açmayı dene." warning /> : null}
          {downloading ? <UpdateProgress progress={downloaded ? 1 : progress} reduceMotion={reduceMotion} waiting={waitingForNavigation} />
            : <SpringPressable accessibilityRole="button" accessibilityState={{ disabled: waitingForNavigation }}
                disabled={waitingForNavigation} onPress={onPrimary}
                style={[styles.primary, waitingForNavigation && styles.disabled]}>
              <LinearGradient pointerEvents="none" colors={['#6D4DDC', '#5235B8']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
                style={StyleSheet.absoluteFill} />
              <Ionicons name={copy.icon} size={21} color="#FFFFFF" accessible={false} />
              <Text style={styles.primaryText}>{copy.primary}</Text>
            </SpringPressable>}
        </View>
      </View>
    </View>
  );

  if (Platform.OS === 'ios') {
    // Aynı anda açık olan yer ayrıntısı veya ayarların native modalının üzerinde görünür.
    return <FullWindowOverlay unstable_accessibilityContainerViewIsModal>{screen}</FullWindowOverlay>;
  }
  return (
    <Modal visible={visible} transparent animationType={reduceMotion ? 'none' : 'fade'} statusBarTranslucent
      navigationBarTranslucent onRequestClose={canDismiss ? onClose : () => undefined}>
      {screen}
    </Modal>
  );
}

function UpdateArtwork({ height, icon, largeText, readyToExplore }: {
  height: number; icon: IconName; largeText: boolean; readyToExplore: boolean;
}) {
  return <View style={[styles.artwork, { height }]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <LinearGradient colors={['#FFF6E3', '#F5E9FF', '#DBF1EB']} locations={[0, 0.52, 1]}
      start={{ x: 0.04, y: 0.01 }} end={{ x: 0.96, y: 0.97 }} style={StyleSheet.absoluteFill} />
    <View style={styles.artHalo} />
    <Image source={readyToExplore ? discoveryArtwork : downloadArtwork} resizeMode="contain" style={styles.heroImage} fadeDuration={0} />
    <View style={[styles.brandPill, largeText && styles.compactBrandPill]}>
      <Image source={symbol} resizeMode="contain" style={styles.symbol} fadeDuration={0} />
      {!largeText ? <Text style={styles.brandLabel}>Orvian</Text> : null}
    </View>
    <View style={[styles.artBadge, largeText && styles.compactArtBadge]}>
      <Ionicons name={icon} size={largeText ? 19 : 23} color={accent} />
    </View>
  </View>;
}

function UpdateNotes({ notes, separate }: { notes: ReleaseNote[]; separate?: boolean }) {
  const liquid = useGlassMode() === 'liquid';
  // Yenilikler: her madde ayrı, kısa cam kart (başlık tek satır, açıklama en çok iki satır).
  if (separate) {
    return <View style={styles.noteList}>
      {notes.map(({ icon, title, detail }, index) => {
        const tint = accentTints[index % accentTints.length];
        return <View key={index + '-' + title} style={[styles.noteCard, liquid && styles.glassSurface]}>
          <TravelMaterial radius={20} />
          <View style={[styles.noteIcon, { backgroundColor: tint.background }]} accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants">
            <Ionicons name={icon} size={18} color={tint.ink} />
          </View>
          <View style={styles.rowText}>
            <Text style={styles.noteTitle} numberOfLines={1}>{title}</Text>
            {detail ? <Text style={styles.noteDetail} numberOfLines={2}>{detail}</Text> : null}
          </View>
        </View>;
      })}
    </View>;
  }
  return <View style={styles.card}>
    {notes.map(({ icon, title, detail }, index) => {
      const tint = accentTints[index % accentTints.length];
      return <View key={index + '-' + title} style={[styles.row, index > 0 && styles.rowDivider]}>
        <View style={[styles.rowIcon, { backgroundColor: tint.background }]} accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants">
          <Ionicons name={icon} size={20} color={tint.ink} />
        </View>
        <View style={styles.rowText}>
          <Text style={styles.rowTitle}>{title}</Text>
          {detail ? <Text style={styles.rowDetail}>{detail}</Text> : null}
        </View>
      </View>;
    })}
  </View>;
}

function UpdateFeedback({ icon, text, warning }: { icon: IconName; text: string; warning?: boolean }) {
  return <View style={[styles.feedback, warning && styles.warning]}>
    <Ionicons name={icon} size={19} color={warning ? '#8C3F2C' : '#5740B4'} accessible={false} />
    <Text accessibilityLiveRegion="polite" accessibilityRole={warning ? 'alert' : undefined} style={[styles.feedbackText, warning && styles.warningText]}>{text}</Text>
  </View>;
}

function UpdateProgress({ progress, reduceMotion, waiting }: { progress?: number; reduceMotion: boolean; waiting: boolean }) {
  const fraction = typeof progress === 'number' && Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : undefined;
  const finished = fraction === 1;
  const percent = fraction === undefined ? undefined : Math.floor(fraction * 100);
  const label = finished ? (waiting ? 'İndirme tamamlandı' : 'Yeniden açılıyor…') : 'Güncelleme indiriliyor…';
  const [fill] = useState(() => new Animated.Value(fraction ?? 0));
  useEffect(() => {
    if (reduceMotion || fraction === undefined) {
      fill.setValue(fraction ?? 0);
      return undefined;
    }
    const animation = Animated.timing(fill, {
      toValue: fraction, duration: 200, useNativeDriver: true, isInteraction: false, easing: Easing.out(Easing.quad),
    });
    animation.start();
    return () => animation.stop();
  }, [fill, fraction, reduceMotion]);

  return <View accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityState={{ busy: true }}
    accessibilityValue={percent === undefined ? undefined : { min: 0, max: 100, now: percent }} style={styles.progress}>
    <View style={styles.progressHead}>
      {percent === undefined && !reduceMotion ? <ActivityIndicator color={accent} size="small" accessible={false} /> : null}
      <Text accessibilityLiveRegion="polite" style={styles.progressLabel}>{label}</Text>
      {percent !== undefined ? <Text style={styles.percent}>%{percent}</Text> : null}
    </View>
    {percent !== undefined ? <View style={styles.track}>
      <Animated.View style={[styles.bar, { transform: [{ scaleX: fill }] }]} />
    </View> : null}
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, overflow: 'hidden', backgroundColor: '#F5F2FC' },
  scroll: { flex: 1 },
  corner: { position: 'absolute', top: -99, right: -69, width: '91%', maxWidth: 448, height: 310,
    borderRadius: 155, overflow: 'hidden' },
  content: { flexGrow: 1, paddingHorizontal: 20, paddingBottom: 16, alignItems: 'center', justifyContent: 'center' },
  main: { width: '100%', maxWidth: 460, gap: 19 },
  compact: { gap: 13 },
  artwork: { position: 'relative', width: '100%', overflow: 'hidden', borderRadius: 34, borderCurve: 'continuous',
    backgroundColor: '#EDE8FC', borderWidth: 1, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  artHalo: { position: 'absolute', height: '86%', aspectRatio: 1, borderRadius: 130, backgroundColor: '#FFFFFF73' },
  heroImage: { width: '68%', height: '92%' },
  brandPill: { position: 'absolute', top: 12, left: 12, minHeight: 39, paddingHorizontal: 9, flexDirection: 'row',
    alignItems: 'center', gap: 5, borderRadius: 22, borderWidth: 1, borderColor: '#FFFFFF', backgroundColor: '#FFFFFFD9' },
  compactBrandPill: { minHeight: 35, paddingHorizontal: 5 },
  symbol: { width: 22, height: 22 },
  brandLabel: { color: ink, fontSize: 13, fontWeight: '900', letterSpacing: -0.32 },
  artBadge: { position: 'absolute', right: 12, bottom: 12, width: 43, height: 43, borderRadius: 23, backgroundColor: '#F9F4FF',
    borderWidth: 1, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  compactArtBadge: { width: 36, height: 36 },
  heading: { gap: 7, paddingHorizontal: 5 },
  title: { color: ink, fontWeight: '900', fontSize: 30, lineHeight: 35, letterSpacing: -1.1, textAlign: 'center' },
  body: { color: muted, fontSize: 15.5, lineHeight: 22, textAlign: 'center' },
  card: { borderRadius: 27, borderCurve: 'continuous', backgroundColor: '#FFFFFFC9', borderWidth: 1, borderColor: '#FFFFFF',
    paddingHorizontal: 13, boxShadow: '0px 6px 22px #32195A12' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 12 },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#DED4ED' },
  rowIcon: { width: 41, height: 41, borderRadius: 15, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, minWidth: 0, gap: 3 },
  rowTitle: { color: ink, fontSize: 15, lineHeight: 20, fontWeight: '800' },
  rowDetail: { color: muted, fontSize: 13.5, lineHeight: 19 },
  noteList: { gap: 8 },
  noteCard: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 20,
    borderCurve: 'continuous', backgroundColor: '#FFFFFFC9', borderWidth: 1, borderColor: '#FFFFFF' },
  glassSurface: { backgroundColor: 'transparent', borderWidth: 0 },
  noteIcon: { width: 36, height: 36, borderRadius: 12, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  noteTitle: { color: ink, fontSize: 15, lineHeight: 19, fontWeight: '800' },
  noteDetail: { color: muted, fontSize: 13, lineHeight: 17 },
  footer: { alignItems: 'center', paddingHorizontal: 20, paddingTop: 10 },
  actions: { width: '100%', maxWidth: 460, gap: 8 },
  primary: { minHeight: 54, borderRadius: 28, borderCurve: 'continuous', overflow: 'hidden', flexDirection: 'row',
    alignItems: 'center', justifyContent: 'center', paddingVertical: 12, paddingHorizontal: 18, gap: 9, backgroundColor: '#5739C5' },
  primaryText: { color: '#FFFFFF', fontSize: 16.5, lineHeight: 22, fontWeight: '800', textAlign: 'center', flexShrink: 1 },
  disabled: { opacity: 0.65 },
  feedback: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 9, paddingHorizontal: 11,
    borderWidth: 1, borderColor: '#ECE3FA', borderRadius: 16, backgroundColor: '#F9F5FF' },
  feedbackText: { flex: 1, color: muted, fontSize: 13.5, lineHeight: 18 },
  warning: { backgroundColor: '#FFF3ED', borderColor: '#F2D7C9' },
  warningText: { color: '#7B3B28' },
  progress: { minHeight: 54, justifyContent: 'center', gap: 8, paddingVertical: 11, paddingHorizontal: 14, borderRadius: 21,
    backgroundColor: '#FFFFFFD9', borderWidth: 1, borderColor: '#FFFFFF' },
  progressHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  progressLabel: { flex: 1, minWidth: 0, color: ink, fontSize: 14, lineHeight: 19, fontWeight: '800' },
  percent: { color: accent, fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
  track: { height: 7, borderRadius: 4, overflow: 'hidden', backgroundColor: '#E8DEF9' },
  bar: { height: '100%', width: '100%', borderRadius: 4, backgroundColor: '#6846D9', transformOrigin: 'left center' },
});
