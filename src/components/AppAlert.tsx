import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, BackHandler, Easing, Keyboard, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from '../i18n';
import { addAlertHost, answerAlert, dismissal } from '../services/appAlert';
import type { AlertButton, AlertItem } from '../services/appAlert';
import { haptics } from '../services/haptics';
import { appleSpring } from '../theme';
import { ButtonMaterial } from './Glass';
import { useReduceMotion } from './motion';
import { Pressable } from './Pressable';
import { travel } from './TravelUI';
import { JellyGlyph } from './JellyIcon';

/** Android'de geri tuşu önce açık soruyu kapatır (pencere içindeyken tuş pencereye gider, components/Modal sorar). */
let backAnswer: (() => void) | undefined;
export function closeAppAlert() {
  if (!backAnswer) return false;
  backAnswer();
  return true;
}

/** `services/appAlert` sorularını çizer: uygulamada ve her Modal'ın içinde birer tane. */
export function AppAlertHost() {
  const [item, setItem] = useState<AlertItem>();
  useEffect(() => {
    let host: ReturnType<typeof addAlertHost> | undefined;
    // Kapanan soru solarken ekranda kalır; sıradaki onun yerine geçer.
    const read = () => setItem((shown) => host?.current() ?? shown);
    host = addAlertHost(read);
    read();
    return host.remove;
  }, []);
  const closed = useCallback((old: AlertItem) => setItem((shown) => shown === old ? undefined : shown), []);
  return item ? <AlertCard key={item.id} item={item} onClosed={closed} /> : null;
}

function AlertCard({ item, onClosed }: { item: AlertItem; onClosed: (item: AlertItem) => void }) {
  const { width, height, fontScale } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const [shown] = useState(() => new Animated.Value(0));
  const [answered, setAnswered] = useState(false);
  const done = useRef(false);
  const danger = item.buttons.some((button) => button.style === 'destructive');

  const answer = useCallback((button?: AlertButton) => {
    if (done.current) return;
    done.current = true;
    setAnswered(true);
    Animated.timing(shown, { toValue: 0, duration: reduce ? 90 : 150, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(() => onClosed(item));
    answerAlert(item, button);
  }, [item, onClosed, reduce, shown]);
  const dismiss = useCallback(() => {
    const way = dismissal(item);
    if (way) answer(way.button);
  }, [answer, item]);

  useEffect(() => {
    Keyboard.dismiss();
    if (danger) haptics.medium(); else haptics.light();
    (reduce ? Animated.timing(shown, { toValue: 1, duration: 120, useNativeDriver: true })
      : Animated.spring(shown, { toValue: 1, useNativeDriver: true, ...appleSpring(0.34, 0.82) })).start();
    AccessibilityInfo.announceForAccessibility([item.title, item.message].filter(Boolean).join('. '));
    backAnswer = dismiss;
    const back = BackHandler.addEventListener('hardwareBackPress', () => { dismiss(); return true; });
    return () => { back.remove(); if (backAnswer === dismiss) backAnswer = undefined; };
  }, [danger, dismiss, item, reduce, shown]);

  const cancel = item.buttons.filter((button) => button.style === 'cancel');
  const actions = item.buttons.filter((button) => button.style !== 'cancel');
  const words = item.buttons.map((button) => button.text ?? t('Tamam'));
  // İki kısa düğme yan yana (Vazgeç solda), uzun ya da üç ve daha çok düğme alt alta (Vazgeç en altta).
  const row = item.buttons.length === 2 && words.every((word) => word.length <= 15) && fontScale <= 1.2 && width >= 340;
  const buttons = row && cancel.length ? [...cancel, ...actions] : [...actions, ...cancel];
  const icon = item.options.icon ?? (danger ? 'alert-circle-outline' : item.buttons.length > 1 ? 'help-circle-outline' : 'information-circle-outline');

  return <View accessibilityViewIsModal pointerEvents={answered ? 'none' : 'auto'} style={styles.layer}>
    <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, { opacity: shown }]}>
      <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={dismiss} />
    </Animated.View>
    <Animated.View style={[styles.card, { maxHeight: height - top - bottom - 48, opacity: shown,
      transform: [{ scale: shown.interpolate({ inputRange: [0, 1], outputRange: [reduce ? 1 : 0.92, 1] }) }, { translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [reduce ? 0 : 18, 0] }) }] }]}>
      <ScrollView bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
        <View style={[styles.icon, danger && styles.iconDanger]}>{danger ? <Ionicons name={icon} size={25} color="#B4232E" /> : <JellyGlyph name={icon} size={25} color={travel.pine} autoPlay />}</View>
        <Text accessibilityRole="header" style={styles.title}>{item.title}</Text>
        {item.message ? <Text style={styles.message}>{item.message}</Text> : null}
        <View style={[styles.buttons, row && styles.row]}>
          {buttons.map((button, index) => {
            const quiet = button.style === 'cancel' || (actions.length > 1 && button.style !== 'destructive' && (danger || button !== actions[0]));
            const tone = button.style === 'destructive' ? 'danger' : quiet ? 'quiet' : 'primary';
            return <Pressable key={index} accessibilityRole="button" onPress={() => { haptics.selection(); answer(button); }}
              style={({ pressed }) => [styles.button, row && styles.half, pressed && styles.pressed]}>
              {/* Kart solarak gelir; canlı cam yarı saydam ebeveynde bozulduğu için düğmeler çizilen camla. */}
              <ButtonMaterial radius={25} tone={tone} live={false} />
              <Text style={[styles.label, tone === 'quiet' && styles.labelQuiet]}>{button.text ?? t('Tamam')}</Text>
            </Pressable>;
          })}
        </View>
      </ScrollView>
    </Animated.View>
  </View>;
}

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFill, zIndex: 80, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 22 },
  scrim: { backgroundColor: '#1A112A80', top: -120, bottom: -120 },
  card: { width: '100%', maxWidth: 390, borderRadius: 32, borderCurve: 'continuous', backgroundColor: '#FDFBFF', boxShadow: '0px 22px 60px rgba(26, 12, 60, 0.30)' },
  body: { padding: 22 },
  icon: { width: 48, height: 48, borderRadius: 17, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', backgroundColor: travel.mint, marginBottom: 14 },
  iconDanger: { backgroundColor: '#FCE6E8' },
  title: { color: travel.ink, fontSize: 21, lineHeight: 27, fontWeight: '800', letterSpacing: -0.5 },
  message: { color: travel.muted, fontSize: 16, lineHeight: 22, marginTop: 6 },
  buttons: { gap: 10, marginTop: 20 },
  row: { flexDirection: 'row' },
  button: { minHeight: 50, borderRadius: 25, paddingHorizontal: 14, paddingVertical: 12, alignItems: 'center', justifyContent: 'center' },
  half: { flex: 1 },
  pressed: { opacity: 0.78, transform: [{ scale: 0.98 }] },
  label: { color: '#FFFFFF', fontSize: 16, lineHeight: 21, fontWeight: '700', textAlign: 'center' },
  labelQuiet: { color: travel.ink },
});
