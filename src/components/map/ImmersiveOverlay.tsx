import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pressable } from '../Pressable';
import { TravelIconButton, TravelMaterial } from '../TravelUI';
import { useReduceMotion } from '../motion';
import { fonts, springs } from '../../theme';
import { haptics } from '../../services/haptics';
import type { MapImmersiveLight } from '../OpenMapSurface';
import type { IconName } from '../../icons';
import { t, tx } from '../../i18n';

/**
 * Sürükleyici görünümün üst katmanı (16 Aralık 2026). Harita arayüzü kaybolur; üstte ad ve kapat, altta ışık seçimi
 * (gündüz / gün batımı / gece) ve durdur-oynat. Rota uçuşu bitince "Tekrar izle". Harita dokunuşları alttaki haritaya
 * geçer (döndürme, eğme, yakınlaştırma); yalnız düğmeler dokunuş alır.
 */
const lights: Array<{ id: MapImmersiveLight; label: string; icon: IconName }> = [
  { id: 'day', label: 'Gündüz', icon: 'sunny-outline' },
  { id: 'golden', label: 'Gün batımı', icon: 'partly-sunny-outline' },
  { id: 'night', label: 'Gece', icon: 'moon-outline' },
];

export const ImmersiveOverlay = memo(function ImmersiveOverlay({ visible, title, subtitle, kind, light, paused, ended,
  onLight, onTogglePause, onReplay, onClose }: {
  visible: boolean; title: string; subtitle?: string; kind: 'place' | 'route'; light: MapImmersiveLight; paused: boolean; ended: boolean;
  onLight: (light: MapImmersiveLight) => void; onTogglePause: () => void; onReplay: () => void; onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const show = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const animation = reduce
      ? Animated.timing(show, { toValue: visible ? 1 : 0, duration: 160, useNativeDriver: true })
      : Animated.spring(show, { toValue: visible ? 1 : 0, useNativeDriver: true, ...springs.enter });
    animation.start();
    return () => animation.stop();
  }, [visible, reduce, show]);
  const dark = light === 'night';
  const ink = dark ? '#FFFFFF' : '#15122B';
  const slideTop = show.interpolate({ inputRange: [0, 1], outputRange: [-28, 0] });
  const slideBottom = show.interpolate({ inputRange: [0, 1], outputRange: [36, 0] });
  const replay = kind === 'route' && ended;
  return <View pointerEvents={visible ? 'box-none' : 'none'} style={StyleSheet.absoluteFill}
    accessibilityViewIsModal={visible} importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}>
    <Animated.View pointerEvents="none" style={[styles.shade, { opacity: show }]}>
      <LinearGradient colors={dark ? ['#020617B3', '#02061700'] : ['#0B102A66', '#0B102A00']} style={[styles.shadeTop, { height: insets.top + 140 }]} />
    </Animated.View>
    <Animated.View pointerEvents="box-none" style={[styles.top, { paddingTop: insets.top + 10, opacity: show, transform: [{ translateY: slideTop }] }]}>
      <View style={styles.titleBlock} pointerEvents="none">
        <Text style={styles.kicker} numberOfLines={1}>{kind === 'route' ? t('ROTA UÇUŞU') : t('SÜRÜKLEYİCİ GÖRÜNÜM')}</Text>
        <Text accessibilityRole="header" style={styles.title} numberOfLines={2}>{tx(title)}</Text>
        {subtitle ? <Text style={styles.subtitle} numberOfLines={1}>{tx(subtitle)}</Text> : null}
      </View>
      <TravelIconButton icon="close" label={t('Sürükleyici görünümü kapat')} floating dark={dark} size={46}
        onPress={() => { haptics.selection(); onClose(); }} />
    </Animated.View>
    <Animated.View pointerEvents="box-none" style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, 14) + 10, opacity: show, transform: [{ translateY: slideBottom }] }]}>
      <Text style={styles.hint} pointerEvents="none">{t('İki parmakla döndür ve eğ')}</Text>
      <View style={styles.controls}>
        <View style={styles.lights} accessibilityRole="radiogroup">
          <TravelMaterial floating dark={dark} radius={26} />
          {lights.map((item) => {
            const selected = item.id === light;
            return <Pressable key={item.id} accessibilityRole="radio" accessibilityState={{ selected }} accessibilityLabel={t(item.label)}
              onPress={() => { if (!selected) { haptics.selection(); onLight(item.id); } }}
              style={({ pressed }) => [styles.light, selected && (dark ? styles.lightOnDark : styles.lightOn), pressed && styles.pressed]}>
              <Ionicons name={item.icon} size={17} color={selected && !dark ? '#FFFFFF' : ink} />
              <Text style={[styles.lightText, { color: selected && !dark ? '#FFFFFF' : ink }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{t(item.label)}</Text>
            </Pressable>;
          })}
        </View>
        <TravelIconButton icon={replay ? 'refresh' : paused ? 'play' : 'pause'} floating dark={dark} size={52}
          label={replay ? t('Uçuşu tekrar izle') : paused ? t('Devam et') : t('Durdur')}
          onPress={() => { haptics.selection(); if (replay) onReplay(); else onTogglePause(); }} />
      </View>
    </Animated.View>
  </View>;
});

const styles = StyleSheet.create({
  shade: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  shadeTop: { position: 'absolute', top: 0, left: 0, right: 0 },
  top: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: 18, gap: 12 },
  titleBlock: { flex: 1, paddingTop: 4 },
  kicker: { color: '#FFFFFFD9', fontSize: 11, fontWeight: '700', letterSpacing: 1.4,
    textShadowColor: '#00000059', textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } },
  title: { color: '#FFFFFF', fontFamily: fonts.serifBold, fontSize: 30, lineHeight: 34, marginTop: 3,
    textShadowColor: '#0000006B', textShadowRadius: 10, textShadowOffset: { width: 0, height: 2 } },
  subtitle: { color: '#FFFFFFE6', fontSize: 14, fontWeight: '600', marginTop: 3,
    textShadowColor: '#00000059', textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 16, alignItems: 'center', gap: 10 },
  hint: { color: '#FFFFFFE0', fontSize: 12, fontWeight: '600',
    textShadowColor: '#00000073', textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'stretch' },
  lights: { flex: 1, flexDirection: 'row', padding: 4, borderRadius: 26, overflow: 'hidden', minHeight: 52 },
  light: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, borderRadius: 22, paddingHorizontal: 5 },
  lightOn: { backgroundColor: '#6A4CE0' },
  lightOnDark: { backgroundColor: '#FFFFFF2E' },
  lightText: { flexShrink: 1, fontSize: 13, fontWeight: '700' },
  pressed: { opacity: 0.75 },
});
