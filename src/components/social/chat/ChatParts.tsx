import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { t, tx } from '../../../i18n';
import type { IconName } from '../../../icons';
import { canFadeGlass, MediaGlass } from '../../Glass';
import { Pressable } from '../../Pressable';
import { TravelMaterial } from '../../TravelUI';

/** Sohbetin renkleri ve ortak küçük parçaları. */
export const chat = { ink: '#211638', muted: '#655C73', accent: '#5939BD', background: '#FBF9F7', danger: '#B8433C' };

export function ChatIcon({ icon, label, onPress, disabled, light, selected }: {
  icon: IconName; label: string; onPress: () => void; disabled?: boolean; light?: boolean; selected?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: Boolean(disabled), expanded: selected }}
    // Solma camı değil simgeyi etkiler: iOS'ta saydam bir düğmenin içinde ilk kez çizilen cam görünmez kalır.
    onPress={onPress} disabled={disabled} style={({ pressed }) => [parts.icon, pressed && canFadeGlass && parts.pressed]}>
    {light ? <MediaGlass radius={23} fill="#FFFFFF1F" /> : <TravelMaterial radius={23} floating />}
    <Ionicons name={icon} size={23} color={light ? '#FFFFFF' : chat.accent} style={disabled ? parts.faint : undefined} />
  </Pressable>;
}

export function Notice({ text, onRetry, onClose }: { text: string; onRetry?: () => void; onClose?: () => void }) {
  return <View style={parts.notice} accessibilityLiveRegion="polite">
    <Text style={parts.noticeText}>{tx(text)}</Text>
    {onRetry ? <Pressable accessibilityRole="button" onPress={onRetry} style={parts.textButton}><Text style={parts.link}>{t('Tekrar dene')}</Text></Pressable> : null}
    {onClose ? <Pressable accessibilityRole="button" accessibilityLabel={t('Kapat')} hitSlop={8} onPress={onClose} style={parts.textButton}>
      <Ionicons name="close" size={18} color="#65412F" /></Pressable> : null}
  </View>;
}

/** "Yazıyor…": üç nokta sırayla zıplar. */
export function TypingBubble({ reduceMotion }: { reduceMotion: boolean }) {
  const [dots] = useState(() => [0, 1, 2].map(() => new Animated.Value(0)));
  const [enter] = useState(() => new Animated.Value(reduceMotion ? 1 : 0));
  useEffect(() => {
    Animated.spring(enter, { toValue: 1, damping: 16, stiffness: 260, useNativeDriver: true }).start();
    if (reduceMotion) return undefined;
    const loop = Animated.loop(Animated.stagger(140, dots.map((dot) => Animated.sequence([
      Animated.timing(dot, { toValue: 1, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.timing(dot, { toValue: 0, duration: 260, easing: Easing.in(Easing.quad), useNativeDriver: true }),
    ]))));
    loop.start();
    return () => loop.stop();
  }, [dots, enter, reduceMotion]);
  return <Animated.View accessibilityLabel={t('Yazıyor')} accessibilityLiveRegion="polite"
    style={[parts.typing, { opacity: enter, transform: [{ scale: enter.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }] }]}>
    {dots.map((dot, index) => <Animated.View key={index} style={[parts.typingDot, {
      opacity: dot.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }),
      transform: [{ translateY: dot.interpolate({ inputRange: [0, 1], outputRange: [0, -4] }) }],
    }]} />)}
  </Animated.View>;
}

export const parts = StyleSheet.create({
  icon: { width: 46, height: 46, borderRadius: 23, justifyContent: 'center', alignItems: 'center' },
  pressed: { opacity: 0.67 },
  faint: { opacity: 0.45 },
  notice: { marginHorizontal: 14, marginVertical: 4, backgroundColor: '#FCEBDD', paddingHorizontal: 11, minHeight: 44,
    borderRadius: 15, borderCurve: 'continuous', flexDirection: 'row', gap: 7, alignItems: 'center' },
  noticeText: { flex: 1, color: '#65412F', fontSize: 13, lineHeight: 18, paddingVertical: 7 },
  textButton: { minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 5 },
  link: { color: chat.accent, fontWeight: '800', fontSize: 13 },
  typing: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', paddingVertical: 14, paddingHorizontal: 15, marginBottom: 10,
    borderRadius: 20, borderBottomStartRadius: 6, borderCurve: 'continuous', backgroundColor: '#FFFFFF', borderColor: '#ECE4E1', borderWidth: StyleSheet.hairlineWidth },
  typingDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#8D82A0' },
});
