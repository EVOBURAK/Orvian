import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { currentLocale, t } from '../../i18n';
import type { CalculatedRoute } from '../../routing/types';
import { bestDepartures, type Departure, type DepartureReason } from '../../services/bestTime';
import { haptics } from '../../services/haptics';
import { countPlus, plusNeeded } from '../../services/plusGate';
import { hazardMeta } from '../../services/tripInsights';
import { colors, spacing } from '../../theme';
import { PlusQuota } from '../PlusBanner';
import { Pressable } from '../Pressable';

/*
 * EN İYİ KALKIŞ SAATİ (30 Aralık 2026): rota panelinde, kalkış seçiminin altında. Çubuğun boyu ve rengi o saatte çıkmanın
 * ne kadar rahat olduğunu gösterir; dokununca kalkış o saate alınır, yol boyu hava ve varış ona göre yenilenir.
 */
const reasonText = (reason: DepartureReason) => t(reason === 'dark' ? 'Karanlıkta sürüş' : reason === 'late' ? 'Gece yarısından sonra' : reason === 'rush' ? 'Yoğun saat' : hazardMeta[reason].label);
const level = (score: number) => score >= 78 ? '#2E9E62' : score >= 55 ? '#E0A32E' : '#C8493B';

const hourText = (at: number) => new Date(at).toLocaleTimeString(currentLocale(), { hour: '2-digit', minute: '2-digit' });
function dayText(at: number) {
  const date = new Date(at), today = new Date();
  const days = Math.round((new Date(date).setHours(0, 0, 0, 0) - new Date(today).setHours(0, 0, 0, 0)) / 86_400_000);
  return days === 0 ? t('Bugün') : days === 1 ? t('Yarın') : date.toLocaleDateString(currentLocale(), { weekday: 'long' });
}

export function BestTime({ route, tone, value, onChoose }: { route: CalculatedRoute; tone: string; value?: number; onChoose: (at: number | undefined) => void }) {
  const [state, setState] = useState<'idle' | 'loading' | 'error' | { hours: Departure[]; best: Departure }>('idle');
  const request = useRef<AbortController | undefined>(undefined);
  // Rota değişince eski yolun saatleri kalmaz.
  useEffect(() => { setState('idle'); return () => request.current?.abort(); }, [route]);

  function find() {
    if (state === 'loading' || plusNeeded('bestTime')) return;
    haptics.selection();
    setState('loading');
    const controller = new AbortController();
    request.current = controller;
    bestDepartures(route, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (!result) { setState('error'); return; }
      countPlus('bestTime');
      haptics.success();
      setState(result);
      onChoose(result.best.at);
    }).catch(() => { if (!controller.signal.aborted) setState('error'); });
  }

  if (typeof state === 'string') return <View style={styles.wrap}>
    <Pressable accessibilityRole="button" accessibilityState={{ busy: state === 'loading' }} onPress={find} style={({ pressed }) => [styles.find, pressed && styles.pressed]}>
      {state === 'loading' ? <ActivityIndicator size="small" color={tone} /> : <Ionicons name="sparkles" size={17} color={tone} />}
      <Text style={styles.findText}>{t(state === 'loading' ? 'Önümüzdeki 36 saat karşılaştırılıyor…' : 'En iyi kalkış saatini bul')}</Text>
    </Pressable>
    {state === 'error' ? <Text style={styles.muted}>{t('Hava tahmini alınamadı. Biraz sonra tekrar dene.')}</Text> : state === 'idle' ? <PlusQuota feature="bestTime" /> : null}
  </View>;

  const { hours, best } = state;
  const shown = hours.find((hour) => hour.at === value) ?? best;
  return <View style={styles.box}>
    <View style={styles.head}>
      <Ionicons name={shown.at === best.at ? 'sparkles' : 'time'} size={17} color={tone} />
      <Text style={styles.title} accessibilityLiveRegion="polite">{(shown.at === best.at ? t('En iyi saat') + ' · ' : '') + dayText(shown.at) + ' ' + hourText(shown.at)}</Text>
      {shown.at !== best.at ? <Pressable accessibilityRole="button" hitSlop={8} onPress={() => { haptics.selection(); onChoose(best.at); }}><Text style={[styles.back, { color: tone }]}>{t('En iyiye dön')}</Text></Pressable> : null}
    </View>
    <Text style={styles.muted}>{shown.reasons.length ? shown.reasons.map(reasonText).join(' · ') : t('Yol açık görünüyor: gündüz ve yağışsız.')}</Text>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.bars} contentOffset={{ x: Math.max(0, hours.indexOf(best) * 20 - 120), y: 0 }}>
      {hours.map((hour, index) => {
        const on = hour === shown;
        const clock = new Date(hour.at).getHours();
        return <Pressable key={hour.at} accessibilityRole="button" accessibilityState={{ selected: on }}
          accessibilityLabel={[dayText(hour.at) + ' ' + hourText(hour.at), ...hour.reasons.map(reasonText)].join(', ')}
          onPress={() => { haptics.selection(); onChoose(hour.at); }} style={styles.slot}>
          <View style={styles.track}><View style={[styles.bar, { height: 8 + hour.score * 0.44, backgroundColor: level(hour.score) }, !on && styles.barOff]} /></View>
          <Text style={[styles.hour, on && styles.hourOn]}>{index === 0 || clock % 3 === 0 || on ? String(clock).padStart(2, '0') : ' '}</Text>
        </Pressable>;
      })}
    </ScrollView>
    <Text style={styles.muted}>{t('Hava tahmini, gün ışığı ve şehirlerin alışılmış yoğun saatleri. Canlı trafik değildir.')}</Text>
  </View>;
}

const styles = StyleSheet.create({
  wrap: { gap: 2 },
  find: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  findText: { flexShrink: 1, fontSize: 14.5, fontWeight: '700', color: colors.ink },
  box: { gap: 6, padding: spacing.sm, borderRadius: 18, borderCurve: 'continuous', borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  head: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  title: { flex: 1, minWidth: 0, fontSize: 15.5, fontWeight: '800', color: colors.ink },
  back: { fontSize: 13.5, fontWeight: '700' },
  muted: { fontSize: 13, lineHeight: 18, color: colors.muted },
  bars: { paddingVertical: 2 },
  slot: { width: 20, alignItems: 'center', gap: 3 },
  track: { height: 54, justifyContent: 'flex-end' },
  bar: { width: 14, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  barOff: { opacity: 0.45 },
  hour: { width: 24, textAlign: 'center', fontSize: 11, color: colors.muted, fontVariant: ['tabular-nums'] },
  hourOn: { fontWeight: '800', color: colors.ink },
  pressed: { opacity: 0.65 },
});
