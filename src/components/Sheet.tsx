import type { PropsWithChildren } from 'react';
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
  swipeToClose?: boolean; appearance?: 'minimal' | 'paper'; avoidKeyboard?: boolean;
  /** Kaydırmayla gitmeyen alt çubuk: sayfanın ana düğmesi. */
  footer?: React.ReactNode;
}>;

/**
 * iOS'ta yerel kart sayfası (pageSheet), Android'de alttan açılan sayfa.
 */
export function Sheet(props: Props) {
  return Platform.OS === 'ios' ? <NativeSheet {...props} /> : <BottomSheet {...props} />;
}

function NativeSheet({ title, titleIcon, visible, onClose, onDismiss, onBack, swipeToClose, appearance, footer, children }: Props) {
  const { bottom } = useSafeAreaInsets();
  const minimal = appearance === 'minimal';
  const paper = appearance === 'paper';
  const Button = minimal || paper ? TravelIconButton : IconButton;
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" allowSwipeDismissal={swipeToClose}
      onRequestClose={onClose} onDismiss={onDismiss}>
      <KeyboardAvoidingView style={[styles.native, minimal && styles.minimalSurface, paper && styles.paperSurface]} behavior="padding">
        {minimal ? <TravelBackdrop /> : null}
        <View style={[styles.grabber, minimal && styles.minimalGrabber, paper && styles.paperGrabber]} />
        <View style={[styles.header, styles.nativeHeader, (minimal || paper) && styles.minimalHeader]}>
          {onBack ? <Button icon="chevron-back" label={t('Geri dön')} onPress={onBack} /> : null}
          {titleIcon}
          <Text accessibilityRole="header" accessibilityLanguage={currentLocale()} style={paper ? styles.paperTitle : minimal ? styles.minimalTitle : ui.section} numberOfLines={2}>{tx(title)}</Text>
          <Button icon="close" label={t('Kapat')} onPress={onClose} />
        </View>
        <ScrollView key={title} style={styles.flex} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive"
          contentContainerStyle={[styles.nativeContent, footer ? styles.withFooter : null]} automaticallyAdjustKeyboardInsets={false}>
          {/* Sayfa gövdesi içerik katmanı: içindeki kart ve düğmeler cam değil dolgu olur (medya üstündeki clear cam hariç). */}
          <ContentLayer><View style={styles.column}>{children}</View></ContentLayer>
        </ScrollView>
        {footer ? <View style={[styles.footer, { paddingBottom: Math.max(bottom, 14) }]}><View style={styles.column}>{footer}</View></View> : null}
        {/* Sayfa açıkken "Gittim" damgası sayfanın üstünde görünsün (kökteki damga Modal'ın arkasında kalır). */}
        <PassportStampHost still />
      </KeyboardAvoidingView>
    </Modal>
  );
}

function BottomSheet({ title, titleIcon, visible, onClose, onBack, appearance, avoidKeyboard, footer, children }: Props) {
  const minimal = appearance === 'minimal';
  const paper = appearance === 'paper';
  const Button = minimal || paper ? TravelIconButton : IconButton;
  const { bottom } = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onBack ?? onClose}
      statusBarTranslucent={minimal || paper} navigationBarTranslucent={minimal || paper}>
      <KeyboardAvoidingView style={styles.overlay} behavior="height" enabled={!minimal || avoidKeyboard === true}>
        <Pressable accessible={false} style={[styles.scrim, minimal && styles.minimalScrim]} onPress={onClose} />
        <View accessibilityViewIsModal style={[styles.sheet, minimal && styles.minimalSurface, (minimal || paper) && styles.minimalSheet, paper && styles.paperSurface]}>
          {minimal ? <TravelBackdrop /> : null}
          <View style={[styles.grabber, minimal && styles.minimalGrabber, paper && styles.paperGrabber]} />
          <View style={[styles.header, (minimal || paper) && styles.minimalHeader]}>
            {onBack ? <Button icon="chevron-back" label={t('Geri dön')} onPress={onBack} /> : null}
            {titleIcon}
            <Text accessibilityRole="header" accessibilityLanguage={currentLocale()} style={paper ? styles.paperTitle : minimal ? styles.minimalTitle : ui.section}>{tx(title)}</Text>
            <Button icon="close" label={t('Kapat')} onPress={onClose} />
          </View>
          {/* Kaydırma alanı sayfanın kenarına kadar uzanır: kart gölgeleri iki yanda düz çizgi gibi kesilmesin. */}
          <ScrollView key={title} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" style={styles.bleed}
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
  sheet: { maxHeight: '87%', width: '100%', maxWidth: 690, alignSelf: 'center', paddingHorizontal: 20, backgroundColor: colors.background, borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: colors.sand, marginTop: 8, marginBottom: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
});
