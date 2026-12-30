import { useEffect, useRef, useState } from 'react';
import type { ComponentRef, PropsWithChildren } from 'react';
import { StatusBar } from 'expo-status-bar';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Modal } from './Modal';
import { Pressable } from './Pressable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconButton, ui } from './ScreenKit';
import { PassportStampHost } from './PassportStamp';
import { colors } from '../theme';
import { TravelBackdrop, TravelIconButton, travel } from './TravelUI';
import { ContentLayer } from './Glass';

import { currentLocale, t, tx } from '../i18n';
type Props = PropsWithChildren<{
  title: string; titleIcon?: React.ReactNode; visible: boolean; onClose: () => void; onDismiss?: () => void; onBack?: () => void;
  appearance?: 'minimal' | 'paper'; avoidKeyboard?: boolean;
  /** Kaydırmayla gitmeyen alt çubuk: sayfanın ana düğmesi. */
  footer?: React.ReactNode;
  /** Adım adım ilerleyen sayfa: başlık değişse de içerik yerinde kalır, adım değişince sayfa başa kayar. */
  page?: string;
}>;

function usePageScroll(title: string, page?: string) {
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  useEffect(() => { if (page) ref.current?.scrollTo({ y: 0, animated: false }); }, [page]);
  return { ref, key: page ? 'pages' : title };
}

/**
 * iOS'ta tam ekran sayfa (30 Aralık 2026'ya kadar aşağı sürüklenen kart, pageSheet). Android'de alttan açılır; içeriği ekranı dolduruyorsa
 * o da tam ekran olur, kısaysa içeriği kadar yer kaplar.
 * `overFullScreen`: alttaki ekran yerinde kalır; `fullScreen` haritanın WebView'ini ekrandan söküp durduruyor.
 */
export function Sheet(props: Props) {
  return Platform.OS === 'ios' ? <NativeSheet {...props} /> : <BottomSheet {...props} />;
}

function NativeSheet({ title, titleIcon, visible, onClose, onDismiss, onBack, appearance, footer, page, children }: Props) {
  const { ref, key } = usePageScroll(title, page);
  // iPhone Duo'da sistem çubukları yanda durur: içerik iki yandan da güvenli alana çekilir.
  const { top, bottom, left, right } = useSafeAreaInsets();
  const minimal = appearance === 'minimal';
  const paper = appearance === 'paper';
  const Button = minimal || paper ? TravelIconButton : IconButton;
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="overFullScreen" onRequestClose={onClose} onDismiss={onDismiss}>
      {visible ? <StatusBar style="dark" /> : null}
      <KeyboardAvoidingView style={[styles.native, minimal && styles.minimalSurface, paper && styles.paperSurface, { paddingLeft: left, paddingRight: right }]} behavior="padding">
        {minimal ? <TravelBackdrop /> : null}
        <View style={[styles.header, styles.nativeHeader, (minimal || paper) && styles.minimalHeader, { marginTop: Math.max(top, 14) + 6 }]}>
          {onBack ? <Button icon="chevron-back" label={t('Geri dön')} onPress={onBack} /> : null}
          {titleIcon}
          <Text accessibilityRole="header" accessibilityLanguage={currentLocale()} style={paper ? styles.paperTitle : minimal ? styles.minimalTitle : ui.section} numberOfLines={2}>{tx(title)}</Text>
          <Button icon="close" label={t('Kapat')} onPress={onClose} />
        </View>
        <ScrollView ref={ref} key={key} style={styles.flex} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive"
          contentContainerStyle={[styles.nativeContent, footer ? styles.withFooter : { paddingBottom: Math.max(bottom, 16) + 20 }]} automaticallyAdjustKeyboardInsets={false}>
          {/* Sayfa gövdesi içerik katmanı: içindeki kart ve düğmeler cam değil dolgu olur (medya üstündeki clear cam hariç). */}
          <ContentLayer><View style={styles.column}>{children}</View></ContentLayer>
        </ScrollView>
        {footer ? <View style={[styles.footer, { paddingBottom: Math.max(bottom, 14) }]}><View style={styles.column}>{footer}</View></View> : null}
        {/* Sayfa açıkken "Gittim" damgası sayfanın üstünde görünsün (kökteki damga Modal'ın arkasında kalır). */}
        <PassportStampHost />
      </KeyboardAvoidingView>
    </Modal>
  );
}

function BottomSheet({ title, titleIcon, visible, onClose, onBack, appearance, avoidKeyboard, footer, page, children }: Props) {
  const { ref, key } = usePageScroll(title, page);
  const minimal = appearance === 'minimal';
  const paper = appearance === 'paper';
  const Button = minimal || paper ? TravelIconButton : IconButton;
  const { top, bottom } = useSafeAreaInsets();
  // İçerik ekranı doldurunca köşeler, tutamak ve üstteki boşluk kalkar.
  const [room, setRoom] = useState(0);
  const [full, setFull] = useState(false);
  const edge = minimal || paper;
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onBack ?? onClose}
      statusBarTranslucent={edge} navigationBarTranslucent={edge}>
      {visible && full ? <StatusBar style="dark" /> : null}
      <KeyboardAvoidingView onLayout={({ nativeEvent }) => setRoom(nativeEvent.layout.height)} style={styles.overlay} behavior="height" enabled={!minimal || avoidKeyboard === true}>
        <Pressable accessible={false} style={[styles.scrim, minimal && styles.minimalScrim]} onPress={onClose} />
        <View accessibilityViewIsModal onLayout={({ nativeEvent }) => { if (room) setFull(nativeEvent.layout.height >= room - 1); }}
          style={[styles.sheet, minimal && styles.minimalSurface, edge && styles.minimalSheet, paper && styles.paperSurface, page !== undefined && styles.steady, full && styles.fullSheet, full && edge && { paddingTop: top + 8 }]}>
          {minimal ? <TravelBackdrop /> : null}
          {full ? null : <View style={[styles.grabber, minimal && styles.minimalGrabber, paper && styles.paperGrabber]} />}
          <View style={[styles.header, edge && styles.minimalHeader]}>
            {onBack ? <Button icon="chevron-back" label={t('Geri dön')} onPress={onBack} /> : null}
            {titleIcon}
            <Text accessibilityRole="header" accessibilityLanguage={currentLocale()} style={paper ? styles.paperTitle : minimal ? styles.minimalTitle : ui.section}>{tx(title)}</Text>
            <Button icon="close" label={t('Kapat')} onPress={onClose} />
          </View>
          {/* Kaydırma alanı sayfanın kenarına kadar uzanır: kart gölgeleri iki yanda düz çizgi gibi kesilmesin. */}
          <ScrollView ref={ref} key={key} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" style={styles.bleed}
            contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: footer ? 18 : Math.max(bottom, 16) + 8 }}>
            <ContentLayer>{children}</ContentLayer>
          </ScrollView>
          {footer ? <View style={[styles.footer, styles.bleed, { paddingBottom: Math.max(bottom, 14) }]}>{footer}</View> : null}
        </View>
        <PassportStampHost />
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  minimalSurface: { backgroundColor: travel.background },
  minimalSheet: { overflow: 'hidden', borderTopLeftRadius: 35, borderTopRightRadius: 35, borderCurve: 'continuous' },
  minimalHeader: { minHeight: 51 },
  minimalGrabber: { backgroundColor: '#968BAA' },
  minimalScrim: { backgroundColor: '#1A112A60' },
  minimalTitle: { flex: 1, color: travel.ink, fontSize: 25, lineHeight: 31, fontWeight: '800', letterSpacing: -0.7 },
  paperSurface: { backgroundColor: '#FCF8FE' },
  paperGrabber: { backgroundColor: '#C9BADB' },
  paperTitle: { flex: 1, color: '#211638', fontSize: 26, lineHeight: 33, fontWeight: '800', letterSpacing: -0.65 },
  native: { flex: 1, backgroundColor: colors.background },
  nativeHeader: { paddingHorizontal: 20, width: '100%', maxWidth: 690, alignSelf: 'center' },
  nativeContent: { paddingHorizontal: 20, paddingBottom: 40 },
  withFooter: { paddingBottom: 18 },
  footer: { paddingHorizontal: 20, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderColor: travel.line, backgroundColor: '#FCFAFF' },
  column: { width: '100%', maxWidth: 650, alignSelf: 'center' },
  overlay: { flex: 1, justifyContent: 'flex-end' },
  bleed: { marginHorizontal: -20 },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: colors.scrim },
  // Adım adım ilerleyen sayfalar: her adımda yükseklik aynı kalır, sayfa zıplamaz.
  steady: { height: '100%' },
  fullSheet: { borderTopLeftRadius: 0, borderTopRightRadius: 0, paddingTop: 12 },
  sheet: { maxHeight: '100%', width: '100%', maxWidth: 690, alignSelf: 'center', paddingHorizontal: 20, backgroundColor: colors.background, borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: colors.sand, marginTop: 8, marginBottom: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
});
