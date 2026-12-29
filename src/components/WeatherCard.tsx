import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import { Pressable } from './Pressable';
import type { ImageSourcePropType } from 'react-native';
import type { IconName } from '../icons';
import { weekday } from '../i18n/dates';
import { speedUnit } from '../i18n/routeUnits';
import { parseISODate } from '../services/dates';
import type { DailyForecast, WeatherKind, WeatherReport } from '../services/weather';
import { colors, radius, spacing, systemFont, type } from '../theme';
import { ActionButton, ui } from './ScreenKit';
import { Sheet } from './Sheet';
import { TravelButton, TravelPanel, travel } from './TravelUI';

import { t, tx, tType } from '../i18n';
type ThemeKey = WeatherKind | 'night' | 'neutral';
type WeatherTheme = { art: ImageSourcePropType; tint: [string, string]; accent: string; icon: IconName };
const themes: Record<ThemeKey, WeatherTheme> = {
  sunny: { art: require('../../assets/weather/sunny.webp'), tint: ['#FBF8EF', '#F3E6C9'], accent: '#805522', icon: 'sunny-outline' },
  cloudy: { art: require('../../assets/weather/cloudy.webp'), tint: ['#F8FAF8', '#E4ECEE'], accent: '#355E70', icon: 'partly-sunny-outline' },
  rainy: { art: require('../../assets/weather/rainy.webp'), tint: ['#F3F9FA', '#D8E9ED'], accent: '#2D596B', icon: 'rainy-outline' },
  stormy: { art: require('../../assets/weather/stormy.webp'), tint: ['#F5F4FA', '#E5E1EF'], accent: '#52486D', icon: 'thunderstorm-outline' },
  snowy: { art: require('../../assets/weather/snowy.webp'), tint: ['#F7FAFB', '#E6EEF5'], accent: '#315D77', icon: 'snow-outline' },
  foggy: { art: require('../../assets/weather/foggy.webp'), tint: ['#F7F8F3', '#E6EBE1'], accent: '#493D5E', icon: 'cloud-outline' },
  night: { art: require('../../assets/weather/night.webp'), tint: ['#F4F6FC', '#DFE7F4'], accent: '#39537E', icon: 'moon-outline' },
  neutral: { art: require('../../assets/weather/neutral.webp'), tint: ['#FBFAF5', '#E4EFE9'], accent: '#3F305A', icon: 'cloud-outline' },
};

type Props = {
  location: string;
  report?: WeatherReport;
  loading: boolean;
  stale: boolean;
};

export function WeatherCard({ location, report, loading, stale, onPress }: Props & { onPress: () => void }) {
  const current = report?.current;
  const theme = themeFor(report);
  const detail = current ? [degree(current.temperature), tType(current.label)].join(', ')
    : loading ? t('Güncelleniyor') : report?.days.length ? t('Günlük tahmin hazır') : t('Veri alınamadı');
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={[t('Hava durumu'), tx(location), detail, stale ? t('Son alınan veri') : ''].filter(Boolean).join(', ')}
      accessibilityHint={t('Hava durumu ayrıntılarını açar')} onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && ui.pressed]}>
      <LinearGradient colors={theme.tint} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0.65 }} style={styles.summary}>
        <Image source={theme.art} resizeMode="contain" accessible={false} style={styles.artwork} />
        <View style={styles.summaryCopy}>
          <Text style={[styles.sectionLabel, { color: theme.accent }]}>{t('Hava durumu')}</Text>
          {current ? <Text style={styles.temperature}>{degree(current.temperature)}</Text> : null}
          <Text style={styles.condition}>{current ? tType(current.label) : detail}</Text>
          <Text style={styles.location} numberOfLines={2}>{tx(location)}</Text>
        </View>
      </LinearGradient>
      <View style={styles.footer}>
        <View style={styles.footerText}>
          <Text style={styles.openText}>{report?.days.length ? t('{n} günlük tahmin', { n: report.days.length }) : t('Hava durumu ayrıntıları')}</Text>
          {stale ? <Text style={ui.muted}>{t('Son alınan veri')}</Text> : null}
        </View>
        {loading && !report ? <ActivityIndicator size="small" color={colors.greenDark} />
          : <Ionicons name="chevron-forward" size={17} color={colors.greenDark} />}
      </View>
    </Pressable>
  );
}

export function weatherIcon(report?: WeatherReport) {
  return themeFor(report).icon;
}

export function WeatherForecastSheet({ location, report, loading, stale, visible, onClose, onRetry, appearance }: Props & {
  visible: boolean; onClose: () => void; onRetry: () => void; appearance?: 'minimal';
}) {
  const minimal = appearance === 'minimal';
  const UpdateButton = minimal ? TravelButton : ActionButton;
  const current = report?.current;
  const days = report?.days ?? [];
  const theme = themeFor(report);
  const low = days.length ? Math.min(...days.map((day) => day.min)) : 0;
  const high = days.length ? Math.max(...days.map((day) => day.max)) : low;
  const spread = Math.max(1, high - low);
  return (
    <Sheet title={t('Hava durumu')} visible={visible} onClose={onClose} appearance={appearance} swipeToClose>
      {visible ? <View style={styles.sheet}>
        <LinearGradient colors={minimal ? ['#D8CEE9E0', '#EAF2F7'] : theme.tint} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0.7 }}
          style={[styles.summary, minimal && styles.glassSummary]}>
          {minimal ? <View style={styles.weatherMark}><Ionicons name={theme.icon} size={39} color={travel.ink} /></View>
            : <Image source={theme.art} resizeMode="contain" accessible={false} style={styles.artwork} />}
          <View style={styles.summaryCopy}>
            <Text style={[styles.sectionLabel, { color: minimal ? travel.muted : theme.accent }]}>{tx(location)}</Text>
            {current ? <Text style={styles.temperature}>{degree(current.temperature)}</Text> : null}
            <Text style={styles.condition}>{current ? tType(current.label) : t('Hava durumu')}</Text>
            {current?.apparentTemperature !== undefined ? <Text style={styles.location}>{t('Hissedilen {temp}', { temp: degree(current.apparentTemperature) })}</Text> : null}
            {current?.windKmh !== undefined ? <Text style={styles.location}>{t('Rüzgâr {speed}', { speed: current.windKmh + ' ' + speedUnit() })}</Text> : null}
          </View>
        </LinearGradient>
        {stale ? <Text accessibilityLiveRegion="polite" style={ui.muted}>{t('Bağlantı kurulamadı. Son alınan hava durumu gösteriliyor.')}</Text> : null}
        {days.length ? (
          <ForecastPanel minimal={minimal}>
            <Text accessibilityRole="header" style={styles.forecastTitle}>{t('{n} günlük tahmin', { n: days.length })}</Text>
            {days.map((day) => <ForecastRow key={day.date} day={day} today={day.date === report?.forecastStart} low={low} spread={spread} minimal={minimal} />)}
          </ForecastPanel>
        ) : null}
        {!report && loading ? <View style={styles.status}><ActivityIndicator color={colors.greenDark} /><Text style={ui.muted}>{t('Hava durumu güncelleniyor')}</Text></View> : null}
        {!report && !loading ? <Text accessibilityLiveRegion="polite" style={ui.muted}>{t('Hava durumu şu anda alınamadı.')}</Text> : null}
        <UpdateButton secondary title={t('Güncelle')} icon="refresh-outline" busy={loading} onPress={onRetry} />
        <Text style={styles.credit}>{t('Hava durumu verisi · Open-Meteo')}</Text>
      </View> : null}
    </Sheet>
  );
}

function ForecastPanel({ minimal, children }: { minimal: boolean; children: React.ReactNode }) {
  return minimal ? <TravelPanel style={styles.forecastGlass}>{children}</TravelPanel> : <View style={styles.forecast}>{children}</View>;
}

function ForecastRow({ day, today, low, spread, minimal }: { day: DailyForecast; today: boolean; low: number; spread: number; minimal: boolean }) {
  const date = parseISODate(day.date);
  const label = today ? t('Bugün') : date ? weekday(date) : day.date;
  const theme = themes[day.kind];
  const accent = minimal ? travel.ink : theme.accent;
  const left = ((day.min - low) / spread) * 100;
  const width = Math.max(5, ((day.max - day.min) / spread) * 100);
  return (
    <View accessible accessibilityLabel={[
      label, tType(day.label), t('En düşük {n} derece', { n: day.min }), t('En yüksek {n} derece', { n: day.max }),
      ...(day.rainChance === undefined ? [] : [t('Yağış olasılığı yüzde {n}', { n: day.rainChance })]),
    ].join(', ')} style={styles.forecastRow}>
      <View style={styles.dayLabel}>
        <Text style={styles.day}>{label}</Text>
        {day.rainChance !== undefined && day.rainChance > 0 ? <Text style={[styles.rain, minimal && styles.neutralRain]}>{t('Yağış %{n}', { n: day.rainChance })}</Text> : null}
      </View>
      <Ionicons name={theme.icon} size={19} color={accent} />
      <View style={styles.range}>
        <Text style={styles.minimum}>{degree(day.min)}</Text>
        <View style={styles.track}>
          <View style={[styles.fill, { left: Math.min(left, 100 - width) + '%', width: width + '%', backgroundColor: accent }]} />
        </View>
        <Text style={styles.maximum}>{degree(day.max)}</Text>
      </View>
    </View>
  );
}

function themeFor(report?: WeatherReport) {
  const current = report?.current;
  if (!current) return themes[report?.days[0]?.kind ?? 'neutral'];
  if (!current.isDay && current.kind === 'sunny') return themes.night;
  return themes[current.kind];
}

function degree(value: number) {
  return value + '°';
}

const styles = StyleSheet.create({
  weatherMark: { position: 'absolute', right: 24, top: 24 },
  neutralRain: { color: travel.muted },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, marginBottom: spacing.md },
  summary: { borderRadius: radius.lg, minHeight: 137, padding: spacing.md, position: 'relative', justifyContent: 'center', overflow: 'hidden' },
  glassSummary: { borderRadius: 30, borderCurve: 'continuous', borderWidth: 1, borderColor: '#FFFFFFA6', minHeight: 154, paddingHorizontal: 19 },
  summaryCopy: { maxWidth: '64%', gap: spacing.xxs },
  sectionLabel: { ...type.caption, fontWeight: '700' },
  temperature: { ...type.hero, fontFamily: systemFont, fontWeight: '700', color: colors.ink, fontSize: 39, lineHeight: 45, fontVariant: ['tabular-nums'], letterSpacing: -1.2 },
  condition: { ...type.headline, color: colors.ink },
  location: { ...type.caption, color: colors.muted },
  artwork: { position: 'absolute', width: '40%', height: '92%', top: '4%', right: spacing.xs },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 46, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  footerText: { flex: 1, gap: 2 },
  openText: { ...type.caption, color: colors.greenDark, fontWeight: '700' },
  sheet: { gap: spacing.md },
  forecast: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, paddingHorizontal: spacing.md },
  forecastGlass: { borderRadius: 27, paddingHorizontal: 14 },
  forecastTitle: { ...type.headline, color: colors.ink, paddingVertical: spacing.sm },
  forecastRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.xs, minHeight: 50,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  dayLabel: { flex: 1, minWidth: 0 },
  day: { ...type.caption, color: colors.ink, fontWeight: '700' },
  rain: { ...type.caption, color: '#315D77', fontSize: 11 },
  range: { flex: 1.5, flexDirection: 'row', alignItems: 'center', gap: spacing.xxs },
  minimum: { ...type.caption, minWidth: 28, color: colors.muted, fontVariant: ['tabular-nums'] },
  maximum: { ...type.caption, minWidth: 28, textAlign: 'right', color: colors.ink, fontWeight: '700', fontVariant: ['tabular-nums'] },
  track: { height: 4, flex: 1, borderRadius: 2, backgroundColor: colors.paperDeep, overflow: 'hidden' },
  fill: { position: 'absolute', height: 4, borderRadius: 2 },
  status: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  credit: { ...type.caption, color: colors.muted },
});
