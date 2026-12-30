import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, PanResponder, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from '../i18n';
import { haptics } from '../services/haptics';
import { noticeHosts, type InAppNotice } from '../services/inAppNotice';
import { appleSpring } from '../theme';
import { useReduceMotion } from './motion';
import { PlusBadge } from './PlusBadge';
import { Pressable } from './Pressable';
import { TravelMaterial, travel } from './TravelUI';

const SHOWN_MS = 5_000;

/** `services/inAppNotice` kartını çizer: uygulamada ve her Modal'ın içinde birer tane. `leave` içinde bulunduğu pencereyi kapatır. */
export function NoticeHost({ leave }: { leave?: () => void }) {
  const [notice, setNotice] = useState<InAppNotice>();
  useEffect(() => noticeHosts.add(setNotice), []);
  const close = useCallback((old: InAppNotice) => setNotice((shown) => shown === old ? undefined : shown), []);
  return notice ? <NoticeCard key={notice.id} notice={notice} onClosed={close} leave={leave} /> : null;
}

function NoticeCard({ notice, onClosed, leave }: { notice: InAppNotice; onClosed: (notice: InAppNotice) => void; leave?: () => void }) {
  const { top } = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const [shown] = useState(() => new Animated.Value(0));
  const [drag] = useState(() => new Animated.Value(0));
  const [broken, setBroken] = useState(false);
  const done = useRef(false);
  const close = useCallback(() => {
    if (done.current) return;
    done.current = true;
    Animated.timing(shown, { toValue: 0, duration: reduce ? 90 : 210, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(() => onClosed(notice));
  }, [notice, onClosed, reduce, shown]);
  useEffect(() => {
    haptics.light();
    AccessibilityInfo.announceForAccessibility([notice.title, notice.detail].filter(Boolean).join('. '));
    if (reduce) Animated.timing(shown, { toValue: 1, duration: 120, useNativeDriver: true }).start();
    else Animated.spring(shown, { toValue: 1, ...appleSpring(0.42, 0.8), useNativeDriver: true }).start();
    const timer = setTimeout(close, SHOWN_MS);
    return () => clearTimeout(timer);
  }, [close, notice, reduce, shown]);
  // Yukarı itince gider.
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, { dx, dy }) => dy < -6 && Math.abs(dy) > Math.abs(dx),
    onPanResponderMove: (_, { dy }) => drag.setValue(Math.min(0, dy)),
    onPanResponderRelease: (_, { dy, vy }) => { if (dy < -22 || vy < -0.4) close(); else Animated.spring(drag, { toValue: 0, useNativeDriver: true }).start(); },
    onPanResponderTerminate: () => Animated.spring(drag, { toValue: 0, useNativeDriver: true }).start(),
  }), [close, drag]);
  function open() {
    haptics.selection();
    close();
    if (!notice.onPress) return;
    const leaves = notice.plus ? undefined : leave;
    leaves?.();
    // Pencere kapanırken açılan yeni sayfa iOS'ta gösterilemiyor: kapanma bitsin.
    setTimeout(notice.onPress, leaves ? 420 : 0);
  }
  const { person } = notice;
  const initials = person?.name.trim().split(/\s+/).slice(0, 2).map((word) => Array.from(word)[0]).join('');
  return <Animated.View {...pan.panHandlers} style={[styles.wrap, { top: top + 6, opacity: reduce ? shown : 1,
    transform: reduce ? [] : [{ translateY: Animated.add(drag, shown.interpolate({ inputRange: [0, 1], outputRange: [-(top + 130), 0] })) }] }]}>
    <Pressable accessibilityRole={notice.onPress ? 'button' : undefined} onPress={open} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <TravelMaterial radius={26} />
      {notice.plus ? <View style={[styles.face, styles.icon]}><PlusBadge size={26} /></View> : person?.avatar && !broken ? <Image source={{ uri: person.avatar }} onError={() => setBroken(true)} style={styles.face} accessibilityIgnoresInvertColors />
        : <View style={[styles.face, styles.icon]}>{person ? <Text style={styles.initials}>{initials}</Text> : <Ionicons name={notice.icon ?? 'notifications'} size={21} color={travel.pine} />}</View>}
      <View style={styles.copy}>
        <Text style={styles.title} numberOfLines={2}>{notice.title}</Text>
        {notice.detail ? <Text style={styles.detail} numberOfLines={2}>{notice.detail}</Text> : null}
      </View>
      {notice.plus ? <Ionicons name="chevron-forward" size={18} color={travel.muted} /> : <Text style={styles.now}>{t('şimdi')}</Text>}
    </Pressable>
  </Animated.View>;
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 10, right: 10, zIndex: 1000, maxWidth: 560, alignSelf: 'center' },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 66, paddingVertical: 11, paddingHorizontal: 13, borderRadius: 26, borderCurve: 'continuous',
    boxShadow: '0 10px 26px rgba(20, 26, 48, 0.2)' },
  face: { width: 42, height: 42, borderRadius: 21, backgroundColor: travel.mint },
  icon: { alignItems: 'center', justifyContent: 'center' },
  initials: { color: travel.pine, fontSize: 15.5, fontWeight: '800' },
  copy: { flex: 1, minWidth: 0, gap: 1 },
  title: { color: travel.ink, fontSize: 15, lineHeight: 20, fontWeight: '700' },
  detail: { color: travel.muted, fontSize: 14, lineHeight: 19 },
  now: { alignSelf: 'flex-start', marginTop: 2, color: travel.muted, fontSize: 12 },
  pressed: { opacity: 0.8 },
});
