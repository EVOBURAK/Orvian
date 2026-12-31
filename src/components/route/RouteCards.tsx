import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef } from 'react';
import type { ComponentRef } from 'react';
import type { LayoutChangeEvent } from 'react-native';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { dual, pin } from '../../appearance/darkColors';
import { t } from '../../i18n';
import { railX } from '../../i18n/direction';
import { arrivalTime, formatDistance, formatDuration } from '../../i18n/routeUnits';
import type { IconName } from '../../icons';
import { haptics } from '../../services/haptics';
import { TravelOrb } from '../OrvianMotion';
import { Pressable } from '../Pressable';
import { TravelIconButton, travel } from '../TravelUI';

/*
 * ROTA KARTLARI (1 Ocak 2027, Apple Haritalar düzeni): her yol bir kart, yana kaydırınca haritada da o yol seçilir.
 * Süre, varış saati, uzaklık ve yeşil "Git" hep aynı yerde. Kartlar panelin en altında sabittir: panel ne kadar açılırsa
 * açılsın yola çıkmak tek dokunuş.
 */
export type RouteCard = {
  id: string;
  seconds: number;
  meters: number;
  /** En iyi yolla arasındaki fark ("+4 dk"); ilk yolda boş. */
  delta?: string;
  /** "D565 üzerinden · 2 durak". */
  detail?: string;
  /** Yola çıkmadan bilinmesi gerekenler; en çok ikisi yazılır. */
  notices: Array<{ icon: IconName; text: string }>;
};

type Props = {
  width: number;
  cards: RouteCard[];
  active: number;
  onSelect: (index: number) => void;
  onGo: () => void;
  /** Başka yollar hâlâ aranıyor. */
  searching?: boolean;
  busy?: string;
  onCancel: () => void;
  error?: string;
  onRetry: () => void;
  note?: string;
  /** Kısa ekran: tek uyarı yazılır, harita görünür kalsın. */
  compact?: boolean;
  onHeight: (height: number) => void;
};

const EDGE = 14, GAP = 10, PEEK = 18;

export function RouteCards({ width, cards, active, onSelect, onGo, searching, busy, onCancel, error, onRetry, note, compact, onHeight }: Props) {
  const rail = useRef<ComponentRef<typeof ScrollView>>(null);
  const many = cards.length > 1;
  const card = width - EDGE * 2 - (many ? PEEK : 0);
  const step = card + GAP;
  const content = EDGE * 2 + cards.length * card + (cards.length - 1) * GAP;
  const shown = useRef(active);
  const count = useRef(cards.length);
  useEffect(() => {
    const moved = shown.current !== active, resized = count.current !== cards.length;
    shown.current = active;
    count.current = cards.length;
    if (moved || resized) rail.current?.scrollTo({ x: railX(Math.max(0, active) * step, content, width), animated: moved && !resized });
  }, [active, cards.length, content, step, width]);

  const measure = ({ nativeEvent }: LayoutChangeEvent) => onHeight(Math.round(nativeEvent.layout.height));
  if (!cards.length) return <View style={styles.wrap} onLayout={measure}>
    <View style={[styles.card, styles.state, { marginHorizontal: EDGE }]}>
      {busy ? <>
        <TravelOrb state="searching" color={travel.pine} size={26} />
        <Text accessibilityLiveRegion="polite" style={styles.stateText}>{busy}</Text>
        <TravelIconButton icon="close" label={t('Rota hesaplamayı iptal et')} onPress={onCancel} />
      </> : <>
        <Text accessibilityRole={error ? 'alert' : undefined} accessibilityLiveRegion="polite" style={[styles.stateText, error ? styles.error : null]}>{error || t('Rota hazır değil.')}</Text>
        <Pressable accessibilityRole="button" onPress={() => { haptics.light(); onRetry(); }} style={({ pressed }) => [styles.retry, pressed && styles.pressed]}>
          <Text style={styles.retryText} numberOfLines={2}>{error ? t('Yeniden dene') : t('Rota hesapla')}</Text>
        </Pressable>
      </>}
    </View>
  </View>;

  return <View style={styles.wrap} onLayout={measure}>
    <ScrollView ref={rail} horizontal showsHorizontalScrollIndicator={false} scrollEnabled={many} snapToInterval={step} disableIntervalMomentum decelerationRate="fast"
      contentOffset={{ x: railX(Math.max(0, active) * step, content, width), y: 0 }} contentContainerStyle={styles.rail}
      onMomentumScrollEnd={({ nativeEvent }) => {
        const next = Math.max(0, Math.min(cards.length - 1, Math.round(railX(nativeEvent.contentOffset.x, content, width) / step)));
        if (next === shown.current) return;
        shown.current = next;
        haptics.selection();
        onSelect(next);
      }}>
      {cards.map((item, index) => {
        const on = index === active;
        return <View key={item.id} style={[styles.card, { width: card }]}>
          <View style={styles.top}>
            <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} disabled={on}
              accessibilityLabel={[formatDuration(item.seconds), t('Varış') + ' ' + arrivalTime(item.seconds), formatDistance(item.meters), item.detail, ...item.notices.map(({ text }) => text)].filter(Boolean).join(', ')}
              onPress={() => { haptics.selection(); onSelect(index); }} style={styles.copy}>
              <View style={styles.head}>
                <Text style={styles.time} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{formatDuration(item.seconds)}</Text>
                {item.delta ? <Text style={styles.delta}>{item.delta}</Text> : null}
              </View>
              <Text style={styles.line} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{t('Varış')} {arrivalTime(item.seconds)} · {formatDistance(item.meters)}</Text>
              {item.detail ? <Text style={styles.line} numberOfLines={1}>{item.detail}</Text> : null}
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={on ? t('Navigasyonu başlat') : t('Bu yolu seç')}
              onPress={() => { if (on) { haptics.medium(); onGo(); } else { haptics.selection(); onSelect(index); } }}>
              <LinearGradient colors={[pin('#2FB65A'), pin('#17893F')]} style={styles.go}>
                <View style={styles.chevrons}>{[0, 1, 2].map((mark) => <Ionicons key={mark} name="chevron-up" size={20} color={pin('#FFFFFF')} style={mark ? styles.chevron : null} />)}</View>
                <Text style={styles.goText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{t('Git')}</Text>
              </LinearGradient>
            </Pressable>
          </View>
          {item.notices.slice(0, compact ? 1 : 2).map(({ icon, text }) => <View key={icon} style={styles.notice}>
            <View style={styles.noticeIcon}><Ionicons name={icon} size={13} color={pin('#FFFFFF')} /></View>
            <Text style={styles.noticeText} numberOfLines={2}>{text}</Text>
          </View>)}
        </View>;
      })}
    </ScrollView>
    {many || searching ? <View accessibilityLiveRegion="polite" accessibilityLabel={searching ? t('Alternatif yollar aranıyor…') : undefined} style={styles.dots}>
      {searching ? <Text style={styles.searching}>{t('Alternatif yollar aranıyor…')}</Text> : cards.map(({ id }, index) => <View key={id} style={[styles.dot, index === active && styles.dotOn]} />)}
    </View> : null}
    {note ? <Text style={styles.note}>{note}</Text> : null}
  </View>;
}

const styles = StyleSheet.create({
  wrap: { paddingTop: 10, gap: 8 },
  rail: { paddingHorizontal: EDGE, gap: GAP, alignItems: 'stretch' },
  card: { padding: 14, gap: 10, borderRadius: 26, borderCurve: 'continuous', backgroundColor: dual('#FFFFFFB8', '#FFFFFF14') },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  copy: { flex: 1, minWidth: 0, minHeight: 78, justifyContent: 'center', gap: 1, paddingStart: 4 },
  head: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  time: { flexShrink: 1, fontSize: 27, lineHeight: 33, fontWeight: '700', letterSpacing: -0.6, color: travel.ink, fontVariant: ['tabular-nums'] },
  delta: { fontSize: 14, fontWeight: '600', color: travel.muted, fontVariant: ['tabular-nums'] },
  line: { fontSize: 15.5, lineHeight: 21, color: travel.muted, fontVariant: ['tabular-nums'] },
  go: { width: 78, height: 78, borderRadius: 24, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', gap: 2 },
  chevrons: { alignItems: 'center' },
  chevron: { marginTop: -13 },
  goText: { maxWidth: 68, fontSize: 18, lineHeight: 22, fontWeight: '800', color: pin('#FFFFFF') },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingStart: 4 },
  noticeIcon: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: pin('#C8700E') },
  noticeText: { flex: 1, minWidth: 0, fontSize: 14, lineHeight: 19, color: travel.muted },
  dots: { minHeight: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: dual('#1C10352E', '#FFFFFF47') },
  dotOn: { backgroundColor: dual('#1C1035', '#FFFFFF') },
  searching: { fontSize: 12.5, lineHeight: 16, color: travel.muted },
  note: { fontSize: 12.5, lineHeight: 17, textAlign: 'center', paddingHorizontal: 20, color: travel.muted },
  state: { minHeight: 106, flexDirection: 'row', alignItems: 'center', gap: 12 },
  stateText: { flex: 1, minWidth: 0, fontSize: 15.5, lineHeight: 21, fontWeight: '600', color: travel.ink },
  error: { color: '#922C48' },
  retry: { maxWidth: 130, minHeight: 48, justifyContent: 'center', paddingHorizontal: 17, borderRadius: 24, borderCurve: 'continuous', backgroundColor: pin('#17893F') },
  retryText: { color: pin('#FFFFFF'), fontSize: 15, fontWeight: '800', textAlign: 'center' },
  pressed: { opacity: 0.7 },
});
