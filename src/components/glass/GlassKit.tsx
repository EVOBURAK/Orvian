import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useState } from 'react';
import type { ComponentProps, PropsWithChildren, ReactNode } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '../Pressable';
import type { ImageSourcePropType, StyleProp, ViewStyle } from 'react-native';
import { cartoonPlaceIcon } from '../../data/cartoonPlaceIcon';
import type { Place } from '../../data/places';
import { haptics } from '../../services/haptics';
import { formatDistance } from '../../i18n/routeUnits';
import { colors, spacing } from '../../theme';
import { CartoonIcon } from '../CartoonIcon';
import { Glass } from '../Glass';
import { SpringPressable } from '../motion';
import { usePlacePhoto } from '../usePlacePhoto';

import { t, tArea, tType, tx, upper } from '../../i18n';
import { placeDescription } from '../../i18n/places';
import { JellyGlyph } from '../JellyIcon';
/*
 * VEYORA × APPLE LIQUID GLASS TASARIM KİTİ (2 Aralık 2026) — bütün ekranların ortak dili, sıfırdan.
 *
 * İlkeler (iOS 26):
 *  - İçerik önde, denetimler cam: düğmeler, kapsüller, çipler ve yüzen başlıklar Liquid Glass; içerik (fotoğraf, liste)
 *    düz ve sakin.
 *  - Büyük başlık (34 pt, kalın, sıkı aralık) + üstünde küçük gri satır (selam, tarih, bağlam).
 *  - Fotoğraf kartları büyük köşeli (28 pt); yazı fotoğrafın üstünde şeffaf "clear" cam şeritte.
 *  - Listeler iOS gruplu liste: beyaz, 16 pt köşe, simge kutusu + başlık + alt satır + sağ ok.
 *  - Ana eylem "belirgin cam" (marka renginde), ikinciller düz cam.
 *  - Opaklığı 1'in altında olan ebeveyn içinde ilk kez çizilen cam iOS'ta görünmez kalır: solma animasyonu yok.
 */

type IconName = ComponentProps<typeof Ionicons>['name'];

export const glass = {
  card: 28,
  tile: 22,
  group: 18,
  gutter: 20,
} as const;

/* ───────────── Başlıklar ───────────── */

/** iOS büyük başlığı: üstte küçük gri satır, büyük kalın başlık, sağda cam düğmeler. */
export function LargeTitle({ eyebrow, title, trailing }: { eyebrow?: string; title: string; trailing?: ReactNode }) {
  return <View style={styles.largeTitle}>
    <View style={styles.flex}>
      {eyebrow ? <Text style={styles.eyebrow} numberOfLines={1}>{tx(eyebrow)}</Text> : null}
      <Text accessibilityRole="header" style={styles.title} numberOfLines={1} adjustsFontSizeToFit>{tx(title)}</Text>
    </View>
    {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
  </View>;
}

/** Bölüm başlığı: kalın başlık + isteğe bağlı "Tümü" bağlantısı. */
export function SectionTitle({ title, subtitle, action, onAction }: { title: string; subtitle?: string; action?: string; onAction?: () => void }) {
  return <View style={styles.section}>
    <View style={styles.flex}>
      <Text accessibilityRole="header" style={styles.sectionTitle} numberOfLines={1}>{tx(title)}</Text>
      {subtitle ? <Text style={styles.sectionSubtitle} numberOfLines={1}>{tx(subtitle)}</Text> : null}
    </View>
    {action && onAction ? <Pressable accessibilityRole="button" accessibilityLabel={title + ', ' + action} hitSlop={10} onPress={() => { haptics.selection(); onAction(); }}
      style={styles.sectionAction}>
      <Text style={styles.sectionActionText}>{tx(action)}</Text>
      <Ionicons name="chevron-forward" size={14} color={colors.green} />
    </Pressable> : null}
  </View>;
}

/* ───────────── Cam denetimler ───────────── */

/** Yuvarlak cam düğme (44 pt). `prominent`: marka renginde belirgin cam. */
export function GlassIconButton({ icon, label, onPress, size = 44, prominent, color, image, initials }: {
  icon?: IconName; label: string; onPress: () => void; size?: number; prominent?: boolean; color?: string; image?: ImageSourcePropType; initials?: string;
}) {
  return <Glass interactive prominent={prominent} tint={prominent ? colors.green : undefined} style={{ width: size, height: size, borderRadius: size / 2 }}>
    <Pressable accessibilityRole="button" accessibilityLabel={tx(label)} hitSlop={6} onPress={() => { haptics.selection(); onPress(); }} style={styles.center}>
      {image ? <Image source={image} style={{ width: size - 6, height: size - 6, borderRadius: (size - 6) / 2 }} />
        : initials ? <Text style={styles.initials}>{tx(initials)}</Text>
          : icon ? <Ionicons name={icon} size={Math.round(size * 0.45)} color={prominent ? colors.onDark : color ?? colors.ink} /> : null}
    </Pressable>
  </Glass>;
}

/** Cam kapsül (bağlam, konum, hava gibi küçük bilgiler; dokunulabilir). */
export function GlassCapsule({ icon, text, onPress, label, prominent, trailingIcon, style }: {
  icon?: IconName; text: string; onPress?: () => void; label?: string; prominent?: boolean; trailingIcon?: IconName; style?: StyleProp<ViewStyle>;
}) {
  const ink = prominent ? colors.onDark : colors.ink;
  const body = <>
    {icon ? <Ionicons name={icon} size={15} color={prominent ? colors.onDark : colors.green} /> : null}
    <Text style={[styles.capsuleText, { color: ink }]} numberOfLines={1}>{tx(text)}</Text>
    {trailingIcon ? <Ionicons name={trailingIcon} size={13} color={prominent ? colors.onDarkMuted : colors.muted} /> : null}
  </>;
  return <Glass interactive={Boolean(onPress)} prominent={prominent} tint={prominent ? colors.green : undefined} style={[styles.capsule, style]}>
    {onPress ? <Pressable accessibilityRole="button" accessibilityLabel={label ?? text} onPress={() => { haptics.selection(); onPress(); }} style={styles.capsuleHit}>{body}</Pressable>
      : <View style={styles.capsuleHit}>{body}</View>}
  </Glass>;
}

/** Büyük cam arama alanı (dokununca arama sayfası açılır). */
export function GlassSearchField({ placeholder, onPress, trailing }: { placeholder: string; onPress: () => void; trailing?: ReactNode }) {
  return <Glass interactive style={styles.search}>
    <Pressable accessibilityRole="search" accessibilityLabel={tx(placeholder)} onPress={() => { haptics.selection(); onPress(); }} style={styles.searchHit}>
      <Ionicons name="search" size={19} color={colors.muted} />
      <Text style={styles.searchText} numberOfLines={1}>{tx(placeholder)}</Text>
      {trailing}
    </Pressable>
  </Glass>;
}

/** Yatay kayan cam çipler; seçili olan belirgin cam. */
export function GlassChips<T extends string>({ items, value, onChange }: {
  items: ReadonlyArray<{ id: T; label: string; icon?: IconName }>; value: T; onChange: (value: T) => void;
}) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.chips}>
    {items.map((item) => {
      const active = item.id === value;
      return <Glass key={item.id} interactive prominent={active} tint={active ? colors.green : undefined} style={styles.chip}>
        <Pressable accessibilityRole="tab" accessibilityState={{ selected: active }} accessibilityLabel={tx(item.label)}
          onPress={() => { if (!active) { haptics.selection(); onChange(item.id); } }} style={styles.chipHit}>
          {item.icon ? <Ionicons name={item.icon} size={15} color={active ? colors.onDark : colors.green} /> : null}
          <Text style={[styles.chipText, active && styles.onDark]}>{tx(item.label)}</Text>
        </Pressable>
      </Glass>;
    })}
  </ScrollView>;
}

/** Ana eylem düğmesi: geniş, belirgin cam (marka renginde). `secondary`: düz cam. */
export function GlassButton({ title, icon, onPress, secondary, busy, style }: {
  title: string; icon?: IconName; onPress: () => void; secondary?: boolean; busy?: boolean; style?: StyleProp<ViewStyle>;
}) {
  return <Glass interactive prominent={!secondary} tint={secondary ? undefined : colors.green} style={[styles.button, style]}>
    <Pressable accessibilityRole="button" accessibilityLabel={tx(title)} accessibilityState={{ busy }} disabled={busy}
      onPress={() => { haptics.light(); onPress(); }} style={styles.buttonHit}>
      {icon ? <Ionicons name={icon} size={18} color={secondary ? colors.green : colors.onDark} /> : null}
      <Text style={[styles.buttonText, secondary && { color: colors.green }]}>{tx(title)}</Text>
    </Pressable>
  </Glass>;
}

/** Kare hızlı eylem kutusu (cam): renkli simge dairesi, başlık, alt satır. */
export function GlassTile({ icon, color, title, subtitle, onPress }: { icon: IconName; color: string; title: string; subtitle?: string; onPress: () => void }) {
  return <SpringPressable accessibilityRole="button" accessibilityLabel={title + (subtitle ? ', ' + subtitle : '')} scaleTo={0.96}
    onPress={() => { haptics.light(); onPress(); }} style={styles.tile}>
    <Glass pointerEvents="none" style={StyleSheet.absoluteFill} />
    <View style={[styles.tileIcon, { backgroundColor: color }]}><Ionicons name={icon} size={19} color={colors.onDark} /></View>
    <View>
      <Text style={styles.tileTitle} numberOfLines={1}>{tx(title)}</Text>
      {subtitle ? <Text style={styles.tileSubtitle} numberOfLines={1}>{tx(subtitle)}</Text> : null}
    </View>
  </SpringPressable>;
}

/** Sayı kutusu (cam): büyük değer + küçük etiket. */
export function GlassStat({ value, label, onPress }: { value: string | number; label: string; onPress?: () => void }) {
  return <Pressable accessibilityRole={onPress ? 'button' : 'text'} accessibilityLabel={value + ' ' + label} disabled={!onPress}
    onPress={onPress ? () => { haptics.selection(); onPress(); } : undefined} style={({ pressed }) => [styles.stat, pressed && styles.pressed]}>
    <Glass pointerEvents="none" style={StyleSheet.absoluteFill} />
    <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>{tx(value)}</Text>
    <Text style={styles.statLabel} numberOfLines={1}>{tx(label)}</Text>
  </Pressable>;
}

/* ───────────── Gruplu liste ───────────── */

/** iOS gruplu liste kutusu: başlık, beyaz yuvarlak grup, alt not. */
export function InsetGroup({ title, footer, children }: PropsWithChildren<{ title?: string; footer?: string }>) {
  return <View style={styles.groupWrap}>
    {title ? <Text style={styles.groupTitle}>{upper(tx(title))}</Text> : null}
    <View style={styles.group}>{children}</View>
    {footer ? <Text style={styles.groupFooter}>{tx(footer)}</Text> : null}
  </View>;
}

/** Gruplu liste satırı: renkli simge kutusu, başlık, alt satır, sağda değer ve ok. */
export function ListRow({ icon, color = colors.green, title, subtitle, value, onPress, last, trailing, destructive }: {
  icon?: IconName; color?: string; title: string; subtitle?: string; value?: string; onPress?: () => void; last?: boolean; trailing?: ReactNode; destructive?: boolean;
}) {
  return <Pressable accessibilityRole={onPress ? 'button' : 'text'} accessibilityLabel={[title, subtitle, value].filter(Boolean).map(tx).join(', ')} disabled={!onPress}
    onPress={onPress ? () => { haptics.selection(); onPress(); } : undefined} style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
    {icon ? <View style={[styles.rowIcon, { backgroundColor: destructive ? '#E5484D' : color }]}><Ionicons name={icon} size={17} color={colors.onDark} /></View> : null}
    <View style={[styles.rowBody, !last && styles.rowDivider]}>
      <View style={styles.flex}>
        <Text style={[styles.rowTitle, destructive && { color: '#E5484D' }]} numberOfLines={1}>{tx(title)}</Text>
        {subtitle ? <Text style={styles.rowSubtitle} numberOfLines={2}>{tx(subtitle)}</Text> : null}
      </View>
      {value ? <Text style={styles.rowValue} numberOfLines={1}>{tx(value)}</Text> : null}
      {trailing ?? (onPress ? <Ionicons name="chevron-forward" size={16} color="#C4C4C7" /> : null)}
    </View>
  </Pressable>;
}

/* ───────────── Yer görselleri ───────────── */

/** Kategoriye göre fotoğrafsız zemin. */
export function placeTint(place: Place): [string, string] {
  switch (place.category) {
    case 'Tarih': case 'Mimari miras': return ['#E9C98B', '#B7782F'];
    case 'Doğa': case 'Yürüyüş': return ['#9ED3A8', '#3E8B4E'];
    case 'Manzara': return ['#9CC9E6', '#3E7CB1'];
    case 'Konaklama': return ['#C9B8E8', '#6F5BC4'];
    case 'Lezzet': return ['#F2C3A6', '#B4462B'];
    default: return ['#D8D0E6', '#6B6280'];
  }
}

/** Yerin fotoğrafı (yoksa kategori renginde zemin + çizgi film simgesi). */
export function PlaceImage({ place, style, iconSize = 64 }: { place: Place; style?: StyleProp<ViewStyle>; iconSize?: number }) {
  const { source } = usePlacePhoto(place);
  const [failed, setFailed] = useState(false);
  const [a, b] = placeTint(place);
  return <View style={[styles.imageBox, style]}>
    <LinearGradient colors={[a, b]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, styles.center]}>
      <CartoonIcon name={cartoonPlaceIcon(place)} size={iconSize} />
    </LinearGradient>
    {source && !failed ? <Image source={source} style={[StyleSheet.absoluteFill, { width: 'auto', height: 'auto' }]} resizeMode="cover" onError={() => setFailed(true)} accessible={false} /> : null}
  </View>;
}

/**
 * Fotoğraf kartı: tam görsel, köşede cam kaydet düğmesi, altta şeffaf cam şerit (tür · uzaklık, ad).
 * Apple'ın "fotoğraf üstünde clear glass" deseni.
 */
export const PhotoCard = memo(function PhotoCard({ place, width, height, distance, saved, visited, onOpen, onSave, large }: {
  place: Place; width: number; height: number; distance?: number; saved: boolean; visited?: boolean;
  onOpen: (place: Place) => void; onSave?: (place: Place) => void; large?: boolean;
}) {
  const meta = [tType(place.typeLabel ?? place.category), distance !== undefined && Number.isFinite(distance) ? formatDistance(distance) : tArea(place.district)].filter(Boolean).join(' · ');
  return <SpringPressable accessibilityRole="button" accessibilityLabel={place.name + ', ' + meta} scaleTo={0.97} onPress={() => onOpen(place)}
    style={[styles.photoCard, { width, height, borderRadius: large ? glass.card : glass.tile }]}>
    <PlaceImage place={place} style={StyleSheet.absoluteFill} iconSize={Math.round(width * 0.36)} />
    <LinearGradient pointerEvents="none" colors={['#00000000', '#00000000', '#0000004D']} locations={[0, 0.55, 1]} style={StyleSheet.absoluteFill} />
    <View style={styles.photoTop}>
      {visited ? <View style={styles.visited}><Ionicons name="checkmark" size={13} color={colors.onDark} /></View> : <View />}
      {onSave ? <Glass interactive clear dark style={styles.saveGlass}>
        <Pressable accessibilityRole="button" accessibilityLabel={saved ? t('Kayıtlardan çıkar') : t('Kaydet')} hitSlop={8}
          onPress={() => { haptics.light(); onSave(place); }} style={styles.center}>
          <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={17} color={colors.onDark} />
        </Pressable>
      </Glass> : null}
    </View>
    <Glass clear dark pointerEvents="none" style={[styles.caption, large && styles.captionLarge]}>
      <Text style={styles.captionMeta} numberOfLines={1}>{upper(meta)}</Text>
      <Text style={[styles.captionTitle, large && styles.captionTitleLarge]} numberOfLines={2}>{tx(place.name)}</Text>
      {large && place.description ? <Text style={styles.captionText} numberOfLines={2}>{placeDescription(place.description)}</Text> : null}
    </Glass>
  </SpringPressable>;
});

/** Liste satırı (yer): küçük fotoğraf, ad, tür · uzaklık, sağda kaydet. */
export const PlaceListRow = memo(function PlaceListRow({ place, distance, saved, visited, last, onOpen, onSave }: {
  place: Place; distance?: number; saved: boolean; visited?: boolean; last?: boolean; onOpen: (place: Place) => void; onSave?: (place: Place) => void;
}) {
  const meta = [tType(place.typeLabel ?? place.category), distance !== undefined && Number.isFinite(distance) ? formatDistance(distance) : tArea(place.district)].filter(Boolean).join(' · ');
  return <Pressable accessibilityRole="button" accessibilityLabel={place.name + ', ' + meta} onPress={() => { haptics.selection(); onOpen(place); }}
    style={({ pressed }) => [styles.placeRow, pressed && styles.rowPressed]}>
    <PlaceImage place={place} style={styles.placeThumb} iconSize={34} />
    <View style={[styles.rowBody, !last && styles.rowDivider]}>
      <View style={styles.flex}>
        <Text style={styles.rowTitle} numberOfLines={1}>{tx(place.name)}</Text>
        <Text style={styles.rowSubtitle} numberOfLines={1}>{tx(meta)}</Text>
      </View>
      {visited ? <Ionicons name="checkmark-circle" size={18} color={colors.green} /> : null}
      {onSave ? <Pressable accessibilityRole="button" accessibilityLabel={saved ? t('Kayıtlardan çıkar') : t('Kaydet')} hitSlop={10}
        onPress={() => { haptics.light(); onSave(place); }} style={styles.rowSave}>
        <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={19} color={saved ? colors.green : '#B4B4B8'} />
      </Pressable> : null}
    </View>
  </Pressable>;
});

/** Boş durum: büyük simge, başlık, açıklama, isteğe bağlı eylem. */
export function EmptyGlass({ icon, title, body, action }: { icon: IconName; title: string; body?: string; action?: ReactNode }) {
  return <View style={styles.empty}>
    <Glass style={styles.emptyIcon}><View style={styles.center}><JellyGlyph name={icon} size={30} color={colors.green} /></View></Glass>
    <Text style={styles.emptyTitle}>{tx(title)}</Text>
    {body ? <Text style={styles.emptyBody}>{tx(body)}</Text> : null}
    {action}
  </View>;
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  onDark: { color: colors.onDark },
  pressed: { opacity: 0.75 },
  bleed: { marginHorizontal: -glass.gutter, flexGrow: 0 },

  largeTitle: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, marginTop: spacing.xs },
  eyebrow: { fontSize: 13, fontWeight: '600', color: colors.muted, marginBottom: 2, letterSpacing: 0.2 },
  title: { fontSize: 34, lineHeight: 40, fontWeight: '800', letterSpacing: -0.9, color: colors.ink },
  trailing: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 2 },
  initials: { fontSize: 15, fontWeight: '800', color: colors.green },

  section: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, marginTop: 26, marginBottom: 12 },
  sectionTitle: { fontSize: 22, lineHeight: 27, fontWeight: '800', letterSpacing: -0.5, color: colors.ink },
  sectionSubtitle: { fontSize: 14, fontWeight: '500', color: colors.muted, marginTop: 1 },
  sectionAction: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingBottom: 3 },
  sectionActionText: { fontSize: 15, fontWeight: '600', color: colors.green },

  capsule: { height: 38, borderRadius: 19 },
  capsuleHit: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14 },
  capsuleText: { flexShrink: 1, fontSize: 14, fontWeight: '700' },

  search: { height: 52, borderRadius: 26 },
  searchHit: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18 },
  searchText: { flex: 1, fontSize: 17, fontWeight: '500', color: colors.muted },

  chips: { gap: 8, paddingHorizontal: glass.gutter, paddingVertical: 4 },
  chip: { height: 38, borderRadius: 19 },
  chipHit: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 15 },
  chipText: { fontSize: 15, fontWeight: '600', color: colors.ink },

  button: { height: 52, borderRadius: 26 },
  buttonHit: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 18 },
  buttonText: { fontSize: 17, fontWeight: '700', color: colors.onDark },

  tile: { flex: 1, minHeight: 104, borderRadius: glass.tile, padding: 14, justifyContent: 'space-between', overflow: 'hidden' },
  tileIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  tileTitle: { fontSize: 16, fontWeight: '700', color: colors.ink },
  tileSubtitle: { fontSize: 13, fontWeight: '500', color: colors.muted, marginTop: 1 },

  stat: { flex: 1, minHeight: 76, borderRadius: 20, paddingHorizontal: 12, justifyContent: 'center', overflow: 'hidden' },
  statValue: { fontSize: 26, fontWeight: '800', letterSpacing: -0.6, color: colors.ink, fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 12, fontWeight: '600', color: colors.muted },

  groupWrap: { marginTop: 22 },
  groupTitle: { fontSize: 13, fontWeight: '500', color: colors.muted, marginLeft: 16, marginBottom: 7, letterSpacing: 0.3 },
  group: { borderRadius: glass.group, backgroundColor: colors.surface, overflow: 'hidden' },
  groupFooter: { fontSize: 13, lineHeight: 18, color: colors.muted, marginHorizontal: 16, marginTop: 7 },
  row: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, minHeight: 50 },
  rowPressed: { backgroundColor: '#0000000D' },
  rowIcon: { width: 30, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center', marginRight: 14 },
  rowBody: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 50, paddingVertical: 10, paddingRight: 14 },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  rowTitle: { fontSize: 17, fontWeight: '500', color: colors.ink, letterSpacing: -0.2 },
  rowSubtitle: { fontSize: 14, color: colors.muted, marginTop: 1 },
  rowValue: { fontSize: 16, color: colors.muted, maxWidth: 150 },
  rowSave: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },

  imageBox: { overflow: 'hidden' },
  photoCard: { overflow: 'hidden', justifyContent: 'space-between', backgroundColor: colors.paperDeep },
  photoTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', padding: 10 },
  visited: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.green },
  saveGlass: { width: 36, height: 36, borderRadius: 18 },
  caption: { margin: 8, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 10, gap: 2 },
  captionLarge: { margin: 10, borderRadius: 22, paddingHorizontal: 16, paddingVertical: 14, gap: 4 },
  captionMeta: { fontSize: 11, fontWeight: '700', letterSpacing: 0.9, color: '#FFFFFFD9' },
  captionTitle: { fontSize: 17, lineHeight: 21, fontWeight: '800', color: colors.onDark, letterSpacing: -0.3 },
  captionTitleLarge: { fontSize: 26, lineHeight: 30, letterSpacing: -0.7 },
  captionText: { fontSize: 14, lineHeight: 19, color: '#FFFFFFE6' },

  placeRow: { flexDirection: 'row', alignItems: 'center', paddingLeft: 12 },
  placeThumb: { width: 52, height: 52, borderRadius: 12, marginRight: 12 },

  empty: { alignItems: 'center', gap: 8, paddingVertical: 32, paddingHorizontal: 24 },
  emptyIcon: { width: 64, height: 64, borderRadius: 32 },
  emptyTitle: { fontSize: 19, fontWeight: '700', color: colors.ink, textAlign: 'center' },
  emptyBody: { fontSize: 15, lineHeight: 21, color: colors.muted, textAlign: 'center' },
});
