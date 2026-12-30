import { Ionicons } from '@react-native-vector-icons/ionicons';
import { memo, useState } from 'react';
import type { PropsWithChildren, ReactNode } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { Pressable } from './Pressable';
import type { StyleProp, ViewStyle } from 'react-native';
import type { Place } from '../data/places';
import type { IconName } from '../icons';
import { haptics } from '../services/haptics';
import { PhotoCredit } from './PhotoCredit';
import { TravelPanel, travel } from './TravelUI';
import { usePlacePhoto } from './usePlacePhoto';

import { currentLocale, t, tArea, tType, tx } from '../i18n';
import { JellyGlyph } from './JellyIcon';
export function Stat({ value, label, onPress }: { value: string | number; label: string; onPress?: () => void }) {
  const text = typeof value === 'number' ? value.toLocaleString(currentLocale()) : value;
  const body = <>
    <Text style={styles.statValue}>{tx(text)}</Text>
    <Text style={styles.statLabel}>{tx(label)}</Text>
  </>;
  return onPress ? <Pressable accessibilityRole="button" accessibilityLabel={text + ' ' + tx(label)} style={({ pressed }) => [styles.stat, pressed && styles.pressed]}
    onPress={() => { haptics.selection(); onPress(); }}>{body}</Pressable> : <View style={styles.stat}>{body}</View>;
}

export function Heading({ title, subtitle, action, onAction }: { title: string; subtitle?: string; action?: string; onAction?: () => void }) {
  return <View style={styles.heading}>
    <View style={styles.flex}>
      <Text accessibilityRole="header" style={styles.headingTitle}>{tx(title)}</Text>
      {subtitle ? <Text style={styles.secondaryText}>{tx(subtitle)}</Text> : null}
    </View>
    {action && onAction ? <Pressable accessibilityRole="button" accessibilityLabel={tx(title) + ', ' + tx(action)} onPress={() => { haptics.selection(); onAction(); }}
      style={({ pressed }) => [styles.headingAction, pressed && styles.pressed]}><Text style={styles.headingLink}>{tx(action)}</Text></Pressable> : null}
  </View>;
}

export function Group({ title, footer, children }: PropsWithChildren<{ title?: string; footer?: string }>) {
  return <View style={styles.groupWrap}>
    {title ? <Text accessibilityRole="header" style={styles.groupTitle}>{tx(title)}</Text> : null}
    <TravelPanel style={styles.group}>{children}</TravelPanel>
    {footer ? <Text style={styles.footer}>{tx(footer)}</Text> : null}
  </View>;
}

export function Row({ icon, title, subtitle, value, onPress, last, trailing, destructive, checked }: {
  icon?: IconName; title: string; subtitle?: string; value?: string; onPress?: () => void; last?: boolean; trailing?: ReactNode; destructive?: boolean; checked?: boolean;
}) {
  const body = <>
    {icon ? <View style={[styles.rowIcon, destructive && styles.rowIconDanger]} accessible={false}><JellyGlyph name={icon} size={20} color={destructive ? '#9A392D' : travel.pine} /></View> : null}
    <View style={styles.flex}>
      <Text style={[styles.rowTitle, destructive && styles.danger]}>{tx(title)}</Text>
      {subtitle ? <Text style={styles.secondaryText}>{tx(subtitle)}</Text> : null}
    </View>
    {value ? <Text style={styles.rowValue}>{tx(value)}</Text> : null}
    {onPress && trailing === undefined ? <Ionicons name="chevron-forward" size={16} color={travel.pine} /> : null}
  </>;
  return <View style={[styles.row, !last && styles.divider]}>
    {onPress ? <Pressable accessibilityRole={checked === undefined ? "button" : "radio"} accessibilityState={checked === undefined ? undefined : { checked }}
      accessibilityLabel={[title, subtitle, value].filter(Boolean).map(tx).join(', ')}
      onPress={() => { haptics.selection(); onPress(); }} style={({ pressed }) => [styles.rowBody, pressed && styles.pressed]}>{body}</Pressable>
      : <View style={styles.rowBody}>{body}</View>}
    {trailing === undefined ? null : <View style={styles.trailing}>{trailing}</View>}
  </View>;
}

export function EmptyState({ icon, title, body, action }: { icon: IconName; title: string; body?: string; action?: ReactNode }) {
  return <TravelPanel style={styles.empty}>
    <View style={[styles.rowIcon, styles.emptyIcon]}><JellyGlyph name={icon} size={24} color={travel.pine} /></View>
    <Text style={[styles.rowTitle, styles.centerText]}>{tx(title)}</Text>
    {body ? <Text style={[styles.secondaryText, styles.centerText]}>{tx(body)}</Text> : null}
    {action}
  </TravelPanel>;
}

export function PlaceImage({ place, style, iconSize = 24 }: { place: Place; style?: StyleProp<ViewStyle>; iconSize?: number }) {
  const { source } = usePlacePhoto(place);
  const [failed, setFailed] = useState<string>();
  const photoKey = place.id + ':' + (source ? Image.resolveAssetSource(source)?.uri ?? '' : '');
  return <View style={[styles.image, style]} accessible={false}>
    {source && failed !== photoKey ? <Image source={source} style={styles.imageFill}
      resizeMode="cover" accessible={false} onError={() => setFailed(photoKey)} />
      : <Ionicons name={place.icon} size={iconSize} color={travel.faint} />}
  </View>;
}

export const PlaceCard = memo(function PlaceCard({ place, width, visited, onOpen }: {
  place: Place; width: number; visited?: boolean; onOpen: (place: Place) => void;
}) {
  const { source, credit } = usePlacePhoto(place);
  const [failed, setFailed] = useState<string>();
  const photoKey = place.id + ':' + (source ? Image.resolveAssetSource(source)?.uri ?? '' : '');
  const showPhoto = !!source && failed !== photoKey;
  const meta = tArea(place.district) || tType(place.typeLabel || place.category);
  return <View style={[styles.placeCard, { width }]}>
    <Pressable accessibilityRole="button" accessibilityLabel={place.name + ', ' + meta + (visited ? ', ' + t('Gidildi') : '')}
      onPress={() => { haptics.selection(); onOpen(place); }} style={({ pressed }) => pressed && styles.pressed}>
      <View style={[styles.image, styles.cardImage]}>
        {source && showPhoto ? <Image source={source} style={styles.imageFill} resizeMode="cover" accessible={false} onError={() => setFailed(photoKey)} />
          : <Ionicons name={place.icon} size={26} color={travel.faint} />}
      </View>
      <View style={styles.cardText}>
        <Text numberOfLines={2} style={styles.rowTitle}>{tx(place.name)}</Text>
        <Text numberOfLines={1} style={styles.secondaryText}>{tx(meta)}</Text>
      </View>
    </Pressable>
    {showPhoto && credit ? <View style={styles.cardCredit}><PhotoCredit photo={credit} /></View> : null}
  </View>;
});

export const PlaceRow = memo(function PlaceRow({ place, saved, visited, last, onOpen, onSave }: {
  place: Place; saved: boolean; visited?: boolean; last?: boolean; onOpen: (place: Place) => void; onSave?: (place: Place) => void;
}) {
  const meta = [tType(place.typeLabel || place.category), tArea(place.district)].filter(Boolean).join(' · ');
  return <View style={[styles.row, !last && styles.divider]}>
    <Pressable accessibilityRole="button" accessibilityLabel={place.name + ', ' + meta + (visited ? ', ' + t('Gidildi') : '')}
      onPress={() => { haptics.selection(); onOpen(place); }} style={({ pressed }) => [styles.rowBody, pressed && styles.pressed]}>
      <PlaceImage place={place} style={styles.thumb} iconSize={19} />
      <View style={styles.flex}>
        <Text style={styles.rowTitle} numberOfLines={2}>{tx(place.name)}</Text>
        <Text style={styles.secondaryText} numberOfLines={2}>{tx(meta)}</Text>
      </View>
      {visited ? <Ionicons name="checkmark" size={16} color={travel.ink} /> : null}
      {!onSave && !visited ? <Ionicons name="chevron-forward" size={16} color={travel.faint} /> : null}
    </Pressable>
    {onSave ? <View style={styles.trailing}>
      <Pressable accessibilityRole="button" accessibilityState={{ selected: saved }}
        accessibilityLabel={saved ? t('{name} kaydını kaldır', { name: place.name }) : t('{name} yerini kaydet', { name: place.name })}
        onPress={() => { haptics.selection(); onSave(place); }}
        style={({ pressed }) => [styles.bookmark, saved && styles.bookmarkSelected, pressed && styles.pressed]}>
        <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={19} color={travel.ink} />
      </Pressable>
    </View> : null}
  </View>;
});

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.68 },
  stat: { flex: 1, minHeight: 58, paddingVertical: 7, paddingHorizontal: 2, gap: 2, alignItems: 'center', justifyContent: 'center' },
  statValue: { fontSize: 21, lineHeight: 26, color: travel.ink, fontWeight: '800', fontVariant: ['tabular-nums'], textAlign: 'center' },
  statLabel: { fontSize: 12, color: travel.muted, fontWeight: '600', textAlign: 'center' },
  heading: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10 },
  headingTitle: { fontSize: 21, lineHeight: 27, letterSpacing: -0.42, color: travel.ink, fontWeight: '800' },
  headingAction: { minHeight: 44, paddingLeft: 6, justifyContent: 'center' },
  headingLink: { color: travel.ink, textDecorationLine: 'underline', fontSize: 13, fontWeight: '700' },
  secondaryText: { color: travel.muted, fontSize: 13, lineHeight: 18 },
  groupWrap: { gap: 8 },
  groupTitle: { fontSize: 15, lineHeight: 20, color: travel.pine, fontWeight: '700', marginLeft: 2 },
  group: { borderRadius: 22 },
  footer: { fontSize: 12, lineHeight: 17, color: travel.muted },
  row: { flexDirection: 'row', alignItems: 'center' },
  rowBody: { flex: 1, minHeight: 55, paddingVertical: 9, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowIcon: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F0E9FC' },
  rowIconDanger: { backgroundColor: '#FDECEC' },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: travel.line },
  trailing: { marginRight: 12, flexShrink: 1 },
  bookmark: { width: 44, height: 44, borderRadius: 17, alignItems: 'center', justifyContent: 'center',
    backgroundColor: travel.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  bookmarkSelected: { backgroundColor: travel.mint },
  rowTitle: { fontSize: 15, lineHeight: 20, color: travel.ink, fontWeight: '600' },
  danger: { color: '#9A392D' },
  rowValue: { flexShrink: 1, maxWidth: '40%', color: travel.muted, textAlign: 'right', fontSize: 13 },
  empty: { paddingVertical: 21, paddingHorizontal: 14, borderRadius: 22, gap: 8, alignItems: 'center' },
  emptyIcon: { width: 45, height: 45, borderRadius: 16 },
  centerText: { textAlign: 'center' },
  image: { backgroundColor: travel.subtle, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  imageFill: { ...StyleSheet.absoluteFill, width: 'auto', height: 'auto' },
  thumb: { width: 42, height: 42, borderRadius: 12 },
  placeCard: { alignSelf: 'flex-start', borderRadius: 22, borderWidth: 1, borderColor: travel.line, backgroundColor: travel.surface, overflow: 'hidden' },
  cardImage: { width: '100%', aspectRatio: 1.62, maxHeight: 222 },
  cardText: { gap: 3, paddingHorizontal: 11, paddingVertical: 10 },
  cardCredit: { paddingHorizontal: 11, paddingBottom: 8 },
});
