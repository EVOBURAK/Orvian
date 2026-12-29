import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { pin } from '../../appearance/darkColors';
import { PinnedStyles } from '../../appearance/pinned';
import { t } from '../../i18n';
import { haptics } from '../../services/haptics';
import { appleSpring } from '../../theme';
import { useReduceMotion } from '../motion';
import { Pressable } from '../Pressable';
import { usePlacePhoto } from '../usePlacePhoto';
import type { Discovery } from './DiscoveryMoment';

/*
 * Konumdan kendiliğinden gelen keşif ekranı birden kaplamaz: önce sisli küçük bir kart çıkar, dokununca keşif anı
 * açılır. Dokunulmazsa kendiliğinden gider; ziyaret zaten kaydedilmiştir.
 */
const VISIBLE_MS = 14_000;

export function DiscoveryTeaser({ found, onOpen, onIgnored }: { found: Discovery; onOpen: () => void; onIgnored: () => void }) {
  const { bottom } = useSafeAreaInsets();
  const reduce = useReduceMotion();
  // Fotoğraf şimdiden istenir: sis dağılırken hazır olsun.
  const { source } = usePlacePhoto(found.place);
  const [shown] = useState(() => new Animated.Value(0));
  const [pulse] = useState(() => new Animated.Value(0));
  const leaving = useRef(false);
  const leave = useCallback((then: () => void) => {
    if (leaving.current) return;
    leaving.current = true;
    Animated.timing(shown, { toValue: 0, duration: 200, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(then);
  }, [shown]);

  useEffect(() => {
    haptics.success();
    if (reduce) Animated.timing(shown, { toValue: 1, duration: 160, useNativeDriver: true }).start();
    else Animated.spring(shown, { toValue: 1, ...appleSpring(0.5, 0.72), useNativeDriver: true }).start();
    const beat = reduce ? null : Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 1_700, easing: Easing.out(Easing.quad), useNativeDriver: true, isInteraction: false }));
    beat?.start();
    const timer = setTimeout(() => leave(onIgnored), VISIBLE_MS);
    return () => { beat?.stop(); clearTimeout(timer); };
  }, [leave, onIgnored, pulse, reduce, shown]);

  return <View pointerEvents="box-none" style={[styles.anchor, { bottom: Math.max(bottom, 8) + 96 }]}>
    <Animated.View style={[styles.card, { opacity: shown, transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [reduce ? 0 : 70, 0] }) },
      { scale: shown.interpolate({ inputRange: [0, 1], outputRange: [reduce ? 1 : 0.86, 1] }) }] }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Yeni bir yer keşfettin')} accessibilityHint={t('Dokun, sisi dağıt')}
        onPress={() => { haptics.medium(); leave(onOpen); }} style={styles.body}>
        <View style={styles.orb}>
          <Animated.View style={[styles.pulse, { opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.75, 0] }), transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.42] }) }] }]} />
          <View style={styles.window}>
            {source ? <Image source={source} style={styles.photo} resizeMode="cover" blurRadius={6} fadeDuration={0} accessible={false} />
              : <Ionicons name={found.place.icon} size={24} color={pin('#C7D6EE')} />}
            <Image source={require('../../../assets/experience/fog-1.webp')} style={styles.fogA} fadeDuration={0} accessible={false} />
            <Image source={require('../../../assets/experience/fog-2.webp')} style={styles.fogB} fadeDuration={0} accessible={false} />
          </View>
        </View>
        <View style={styles.words}>
          <Text style={styles.title} numberOfLines={2} maxFontSizeMultiplier={1.4}>{t('Yeni bir yer keşfettin')}</Text>
          <Text style={styles.hint} numberOfLines={1} maxFontSizeMultiplier={1.4}>{t('Dokun, sisi dağıt')}</Text>
        </View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Kapat')} onPress={() => leave(onIgnored)} style={styles.close}>
        <Ionicons name="close" size={20} color={pin('#C9D4E8')} />
      </Pressable>
    </Animated.View>
  </View>;
}

const styles = PinnedStyles.create({
  anchor: { position: 'absolute', start: 16, end: 16, alignItems: 'center', zIndex: 900 },
  card: { flexDirection: 'row', alignItems: 'center', width: '100%', maxWidth: 420, borderRadius: 30, borderCurve: 'continuous', backgroundColor: '#14203A', boxShadow: '0px 12px 32px #0B132259' },
  body: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14, padding: 11, minHeight: 78 },
  orb: { width: 58, height: 58, alignItems: 'center', justifyContent: 'center' },
  pulse: { ...StyleSheet.absoluteFill, borderRadius: 29, borderWidth: 2, borderColor: '#FFC07E' },
  window: { width: 56, height: 56, borderRadius: 28, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: '#34507C' },
  photo: { ...StyleSheet.absoluteFill, width: 'auto', height: 'auto' },
  fogA: { position: 'absolute', width: 62, height: 62, left: -16, top: 8, opacity: 0.92 },
  fogB: { position: 'absolute', width: 58, height: 58, left: 14, top: -12, opacity: 0.85 },
  words: { flex: 1, minWidth: 0 },
  title: { color: '#FFFFFF', fontSize: 17, lineHeight: 22, fontWeight: '800', letterSpacing: -0.2 },
  hint: { color: '#FFC07E', fontSize: 14.5, lineHeight: 20, fontWeight: '700', marginTop: 1 },
  close: { width: 46, height: 60, alignItems: 'center', justifyContent: 'center' },
});
