import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, StyleSheet, Text, View } from 'react-native';
import { useDiscovery } from '../context/DiscoveryContext';
import { cityForPlace } from '../data/cityBadges';
import { places as seedPlaces } from '../data/places';
import type { Place } from '../data/places';
import { isGuest } from '../services/accountGate';
import { haptics } from '../services/haptics';
import { serifBoldFont } from '../theme';
import { useReduceMotion } from './motion';

import { t, tx, currentLocale, upper } from '../i18n';
/*
 * "Gittim" anı: pasaporta mürekkep damgası basılır (native-app-designer: "başarı anları kutlansın").
 * Damga yukarıdan iri gelir, yay fiziğiyle kâğıda "çarpar", hafif eğik durur; çarpma anında telefon titrer.
 * O şehirde ilk kez bir yer işaretlendiyse altında "Yeni şehir rozeti" belirir.
 *
 * Birden çok sunucu (host) olabilir: uygulama kökünde bir tane, açık sayfaların (Modal) içinde birer tane.
 * Damga en son açılan sunucuda çizilir; yoksa Modal'ın arkasında kalıp görünmezdi.
 */

type Stamp = { id: number; title: string; city?: string; newCity: boolean; date: string; ink: string };

const hosts: Array<(stamp: Stamp) => void> = [];
let counter = 0;

function show(stamp: Omit<Stamp, 'id' | 'date'>) {
  const date = upper(new Date().toLocaleDateString(currentLocale(), { day: '2-digit', month: 'short', year: 'numeric' }));
  hosts[hosts.length - 1]?.({ ...stamp, id: ++counter, date });
  AccessibilityInfo.announceForAccessibility(t('Pasaportuna damgalandı') + ': ' + stamp.title + (stamp.newCity && stamp.city ? '. ' + t('Yeni şehir rozeti') + ': ' + stamp.city : ''));
}

/**
 * Bir yer "gidildi" olarak işaretlenmeden HEMEN ÖNCE çağır (yeni şehir olup olmadığı eski listeye göre bulunur).
 * Zaten gidilmiş bir yerin işareti kaldırılıyorsa hiçbir şey yapmaz.
 */
export function useVisitCelebration() {
  const { visitedPlaceIds, catalogPlaces, userPlaces } = useDiscovery();
  return (place: Place) => {
    // Üye olmadan ziyaret işlenmez (hesap kartı açılır): damga da basılmaz.
    if (visitedPlaceIds.includes(place.id) || isGuest()) return;
    const city = cityForPlace(place);
    let newCity = false;
    if (city) {
      const lookup = new Map([...seedPlaces, ...userPlaces, ...catalogPlaces].map((item) => [item.id, item]));
      newCity = !visitedPlaceIds.some((id) => {
        const other = lookup.get(id);
        return Boolean(other && cityForPlace(other)?.id === city.id);
      });
    }
    show({ title: place.name, city: city?.name, newCity, ink: city?.ink && /^#[0-9a-f]{6}$/i.test(city.ink) ? city.ink : '#B23A2B' });
  };
}

export function PassportStampHost() {
  const [stamp, setStamp] = useState<Stamp | null>(null);
  useEffect(() => {
    hosts.push(setStamp);
    return () => {
      const index = hosts.lastIndexOf(setStamp);
      if (index >= 0) hosts.splice(index, 1);
    };
  }, []);
  return stamp ? <StampView key={stamp.id} stamp={stamp} onDone={() => setStamp((current) => (current?.id === stamp.id ? null : current))} /> : null;
}

function StampView({ stamp, onDone }: { stamp: Stamp; onDone: () => void }) {
  const reduceMotion = useReduceMotion();
  const press = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  const ink = useRef(new Animated.Value(0)).current;
  const badge = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const impact = setTimeout(() => haptics.success(), reduceMotion ? 0 : 140);
    Animated.parallel([
      Animated.timing(ink, { toValue: 1, duration: 110, useNativeDriver: true }),
      // Ağır, kısa bir yay: damga kâğıda çarpar, çok az geri seker.
      reduceMotion ? Animated.delay(0) : Animated.spring(press, { toValue: 1, stiffness: 420, damping: 17, mass: 0.9, useNativeDriver: true }),
    ]).start();
    if (stamp.newCity) {
      Animated.sequence([Animated.delay(reduceMotion ? 0 : 320),
        Animated.spring(badge, { toValue: 1, stiffness: 260, damping: 18, useNativeDriver: true })]).start();
    }
    const out = setTimeout(() => {
      Animated.parallel([
        Animated.timing(ink, { toValue: 0, duration: 260, useNativeDriver: true }),
        Animated.timing(badge, { toValue: 0, duration: 220, useNativeDriver: true }),
      ]).start(({ finished }) => { if (finished) onDone(); });
    }, stamp.newCity ? 2300 : 1600);
    return () => { clearTimeout(impact); clearTimeout(out); };
  }, [badge, ink, onDone, press, reduceMotion, stamp.newCity]);

  const scale = press.interpolate({ inputRange: [0, 1], outputRange: [1.75, 1] });
  const rotate = press.interpolate({ inputRange: [0, 1], outputRange: ['-16deg', '-9deg'] });
  return (
    <View pointerEvents="none" style={styles.layer}>
      <Animated.View style={[styles.stamp, { borderColor: stamp.ink, opacity: ink, transform: [{ scale }, { rotate }] }]}>
        <View style={[styles.inner, { borderColor: stamp.ink }]}>
          <Text style={[styles.kicker, { color: stamp.ink }]}>{t('GİTTİM')}</Text>
          <Text style={[styles.title, { color: stamp.ink }]} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.7}>{tx(stamp.title)}</Text>
          <View style={[styles.rule, { backgroundColor: stamp.ink }]} />
          <Text style={[styles.meta, { color: stamp.ink }]} numberOfLines={1}>{[stamp.city?.toLocaleUpperCase('tr-TR'), stamp.date].filter(Boolean).join(' · ')}</Text>
        </View>
      </Animated.View>
      {stamp.newCity && stamp.city ? <Animated.View style={[styles.badge, { backgroundColor: stamp.ink, opacity: badge,
        transform: [{ translateY: badge.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }, { scale: badge.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) }] }]}>
        <Text style={styles.badgeText}>{t('Yeni şehir rozeti')} · {stamp.city}</Text>
      </Animated.View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', zIndex: 1000, elevation: 1000 },
  stamp: { width: 196, height: 196, borderRadius: 98, borderWidth: 4, padding: 6, backgroundColor: '#FFFFFFD9' },
  inner: { flex: 1, borderRadius: 90, borderWidth: 1.5, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18, gap: 4 },
  kicker: { fontSize: 13, fontWeight: '900', letterSpacing: 4 },
  title: { fontFamily: serifBoldFont, fontSize: 21, lineHeight: 25, textAlign: 'center' },
  rule: { width: 46, height: 2, borderRadius: 1, opacity: 0.8, marginVertical: 2 },
  meta: { fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  badge: { marginTop: 18, paddingHorizontal: 16, paddingVertical: 9, borderRadius: 999 },
  badgeText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
});
