import type { PropsWithChildren } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconButton, ui } from './ScreenKit';
import { PassportStampHost } from './PassportStamp';
import { colors } from '../theme';

type Props = PropsWithChildren<{ title: string; visible: boolean; onClose: () => void; onBack?: () => void; swipeToClose?: boolean }>;

/**
 * iOS'ta yerel kart sayfası (pageSheet), Android'de alttan açılan sayfa.
 */
export function Sheet(props: Props) {
  return Platform.OS === 'ios' ? <NativeSheet {...props} /> : <BottomSheet {...props} />;
}

function NativeSheet({ title, visible, onClose, onBack, swipeToClose, children }: Props) {
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" allowSwipeDismissal={swipeToClose} onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.native} behavior="padding">
        <View style={styles.grabber} />
        <View style={[styles.header, styles.nativeHeader]}>
          {onBack ? <IconButton icon="chevron-back" label="Geri dön" onPress={onBack} /> : null}
          <Text accessibilityRole="header" accessibilityLanguage="tr-TR" style={ui.section} numberOfLines={2}>{title}</Text>
          <IconButton icon="close" label="Kapat" onPress={onClose} />
        </View>
        <ScrollView key={title} style={styles.flex} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive"
          contentContainerStyle={styles.nativeContent} automaticallyAdjustKeyboardInsets={false}>
          <View style={styles.column}>{children}</View>
        </ScrollView>
        {/* Sayfa açıkken "Gittim" damgası sayfanın üstünde görünsün (kökteki damga Modal'ın arkasında kalır). */}
        <PassportStampHost />
      </KeyboardAvoidingView>
    </Modal>
  );
}

function BottomSheet({ title, visible, onClose, onBack, children }: Props) {
  const { bottom } = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onBack ?? onClose}>
      <KeyboardAvoidingView style={styles.overlay} behavior="height">
        <Pressable accessible={false} style={styles.scrim} onPress={onClose} />
        <View accessibilityViewIsModal style={styles.sheet}>
          <View style={styles.grabber} />
          <View style={styles.header}>
            {onBack ? <IconButton icon="chevron-back" label="Geri dön" onPress={onBack} /> : null}
            <Text accessibilityRole="header" accessibilityLanguage="tr-TR" style={ui.section}>{title}</Text>
            <IconButton icon="close" label="Kapat" onPress={onClose} />
          </View>
          <ScrollView key={title} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
            contentContainerStyle={{ paddingBottom: Math.max(bottom, 16) + 8 }}>
            {children}
          </ScrollView>
        </View>
        <PassportStampHost />
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  native: { flex: 1, backgroundColor: colors.background },
  nativeHeader: { paddingHorizontal: 20, width: '100%', maxWidth: 690, alignSelf: 'center' },
  nativeContent: { paddingHorizontal: 20, paddingBottom: 40 },
  column: { width: '100%', maxWidth: 650, alignSelf: 'center' },
  overlay: { flex: 1, justifyContent: 'flex-end' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: colors.scrim },
  sheet: { maxHeight: '87%', width: '100%', maxWidth: 690, alignSelf: 'center', paddingHorizontal: 20, backgroundColor: colors.background, borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: colors.sand, marginTop: 8, marginBottom: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
});
