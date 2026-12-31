import { Ionicons } from '@react-native-vector-icons/ionicons';
import { memo, useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { dual, pin } from '../../appearance/darkColors';
import { t, tx } from '../../i18n';
import { flow } from '../../i18n/direction';
import type { IconName } from '../../icons';
import { haptics } from '../../services/haptics';
import { useReduceMotion } from '../motion';
import { Pressable } from '../Pressable';
import { TravelIconButton, travel } from '../TravelUI';

/*
 * YOL TARİFİ BAŞLIĞI (1 Ocak 2027, kullanıcı: "Apple'daki gibi"): solda paylaş, ortada ad ve etkin yol seçeneği, sağda
 * kapat. Altında yalnız simgeli ulaşım kapsülü. Seçenek hapı mavi: bir seçenek açıkken adı yazar, dokununca seçenekler açılır.
 */
export const DirectionsHeader = memo(function DirectionsHeader({ option, optionsOpen, onOptions, onShare, onClose, onToggle, expanded, hint }: {
  /** Açık seçeneğin adı; boşsa "Seçenekler", `undefined` ise hap yok (yürüyüş gibi seçeneği olmayan türler). */
  option?: string; optionsOpen: boolean; onOptions: () => void;
  /** Rota hazır değilken yok. */
  onShare?: () => void; onClose: () => void; onToggle: () => void; expanded: boolean; hint: string;
}) {
  return <View style={styles.header}>
    <Pressable accessibilityRole="button" accessibilityLabel={t('Yol Tarifi')} accessibilityState={{ expanded }} accessibilityHint={hint}
      onPress={() => { haptics.selection(); onToggle(); }} style={styles.grab}>
      <View style={styles.grabber} />
    </Pressable>
    <View style={styles.row}>
      {onShare ? <TravelIconButton icon="share-outline" label={t('Rotayı paylaş')} size={46} onPress={() => { haptics.selection(); onShare(); }} /> : <View style={styles.side} />}
      <View style={styles.middle}>
        <Text accessibilityRole="header" style={styles.title} numberOfLines={1}>{t('Yol Tarifi')}</Text>
        {option !== undefined ? <Pressable accessibilityRole="button" accessibilityState={{ expanded: optionsOpen }} accessibilityLabel={t('Yol seçenekleri') + (option ? ', ' + option : '')}
          hitSlop={{ top: 6, bottom: 10, left: 12, right: 12 }} onPress={() => { haptics.selection(); onOptions(); }}
          style={({ pressed }) => [styles.pill, option ? styles.pillOn : null, pressed && styles.pressed]}>
          <Text style={[styles.pillText, option ? styles.pillTextOn : null]} numberOfLines={1}>{option || t('Seçenekler')}</Text>
          <Ionicons name={optionsOpen ? 'chevron-up' : 'chevron-down'} size={13} color={option ? pin('#FFFFFF') : travel.pine} />
        </Pressable> : null}
      </View>
      <TravelIconButton icon="close" label={t('Yol tarifini kapat')} size={46} onPress={onClose} />
    </View>
  </View>;
});

const LENS_GAP = 3;

/** Ulaşım türü: tek kapsülde simgeler, seçilenin altında kayan mercek. */
export function ModeCapsule<T extends string>({ items, value, onChange }: {
  items: ReadonlyArray<{ mode: T; label: string; icon: IconName }>; value: string; onChange: (mode: T) => void;
}) {
  const [width, setWidth] = useState(0);
  const reduce = useReduceMotion();
  const index = items.findIndex(({ mode }) => mode === value);
  const cell = (width - LENS_GAP * 2) / items.length;
  const slide = useRef(new Animated.Value(0)).current;
  const placed = useRef(false);
  useEffect(() => {
    if (!width || index < 0) return;
    const to = index * cell * flow;
    if (!placed.current || reduce) { placed.current = true; slide.setValue(to); return; }
    Animated.spring(slide, { toValue: to, useNativeDriver: true, damping: 24, stiffness: 300, mass: 0.8 }).start();
  }, [cell, index, reduce, slide, width]);
  return <View accessibilityRole="radiogroup" accessibilityLabel={t('Ulaşım türü')} style={styles.modes} onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
    {width && index >= 0 ? <Animated.View pointerEvents="none" style={[styles.lens, { width: cell, transform: [{ translateX: slide }] }]} /> : null}
    {items.map(({ mode, label, icon }) => {
      const active = mode === value;
      return <Pressable key={mode} accessibilityRole="radio" accessibilityState={{ checked: active }} accessibilityLabel={tx(label)}
        onPress={() => { if (active) return; haptics.selection(); onChange(mode); }} style={styles.mode}>
        <Ionicons name={icon} size={23} color={active ? travel.pine : travel.muted} />
      </Pressable>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 14, paddingBottom: 10 },
  grab: { height: 20, alignItems: 'center', justifyContent: 'center' },
  grabber: { width: 40, height: 5, borderRadius: 3, backgroundColor: dual('#1C103533', '#FFFFFF4D') },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  side: { width: 46, height: 46 },
  middle: { flex: 1, minWidth: 0, minHeight: 46, alignItems: 'center', justifyContent: 'center', gap: 3 },
  title: { fontSize: 19, lineHeight: 23, fontWeight: '700', letterSpacing: -0.4, color: travel.ink },
  pill: { maxWidth: '100%', minHeight: 24, flexDirection: 'row', alignItems: 'center', gap: 3, paddingLeft: 11, paddingRight: 8, borderRadius: 12, backgroundColor: dual('#522AA21A', '#FFFFFF1F') },
  pillOn: { backgroundColor: pin('#1F6FEB') },
  pillText: { flexShrink: 1, fontSize: 13.5, lineHeight: 18, fontWeight: '600', color: travel.pine },
  pillTextOn: { color: pin('#FFFFFF') },
  pressed: { opacity: 0.7 },
  modes: { height: 50, flexDirection: 'row', padding: LENS_GAP, borderRadius: 25, borderCurve: 'continuous', backgroundColor: dual('#1C10350F', '#FFFFFF17') },
  lens: { position: 'absolute', top: LENS_GAP, start: LENS_GAP, height: 50 - LENS_GAP * 2, borderRadius: 22, borderCurve: 'continuous',
    backgroundColor: dual('#FFFFFF', '#FFFFFF33'), boxShadow: '0px 2px 8px #1C10351F' },
  mode: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
