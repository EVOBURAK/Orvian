import { useState, type ReactNode } from 'react';
import { Image, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { dual } from '../../appearance/darkColors';
import { profileInitials } from '../../context/DiscoveryContext';
import { currentLocale, t, tx } from '../../i18n';
import { haptics } from '../../services/haptics';
import { AccountBadge, AccountLabel, badgeOf, type Marked, PlusBadge } from '../PlusBadge';
import { Pressable } from '../Pressable';
import { travel } from '../TravelUI';

const { ink, muted, line } = travel;

/**
 * Profilin üst bölümü, kapağın hemen altında: portre, ad, tek satır künye, kısa tanıtım ve eylemler. Kendi profilin ve
 * başkasının profili aynı bileşeni kullanır. Portre kapağın üstüne taşar.
 */
export function ProfileIdentity({ name, plus, biz, mark, uri, accent, handle, city, badge, bio, onEdit, link, actions }: {
  name: string; uri?: string | null; accent: string; handle?: string; city?: string;
  /** Künyenin vurgulu son parçası: gezgin seviyesi ya da "Arkadaşın". */
  badge?: string; bio?: string | null;
  /** Yalnız kendi profilinde: portreye ve boş tanıtıma dokununca düzenleme açılır. */
  onEdit?: () => void;
  link?: ReactNode; actions?: ReactNode;
} & Marked) {
  const marks = { plus, biz, mark }, kind = badgeOf(marks);
  const { width, height } = useWindowDimensions();
  // Küçük telefonda sekme adları ilk ekranda, alt çubuğun üstünde kalsın.
  const size = width < 360 || height < 700 ? 96 : 116;
  const portrait = <ProfilePortrait name={name} uri={uri} accent={accent} size={size} />;
  const shown = name || t('Gezgin');
  const facts = [handle && '@' + handle, city && tx(city)].filter(Boolean).join(' · ');
  return <View style={styles.identity}>
    <View style={{ marginTop: -size / 2 - 4 }}>
      {onEdit ? <Pressable accessibilityRole="button" accessibilityLabel={t('Profil fotoğrafını düzenle')} onPress={onEdit}>{portrait}</Pressable> : portrait}
    </View>
    <View style={styles.nameRow}>
      <Text accessibilityRole="header" style={[styles.name, shown.length > 18 && styles.longName]}>{shown}</Text>
      <AccountBadge of={marks} size={25} explain />
      {plus && (kind === 'verified' || kind === 'creator') ? <PlusBadge size={25} explain /> : null}
    </View>
    <AccountLabel of={marks} />
    {facts || badge ? <Text style={styles.facts}>{facts}{facts && badge ? ' · ' : ''}{badge ? <Text style={[styles.badge, { color: accent }]}>{tx(badge)}</Text> : null}</Text> : null}
    {bio ? <Text style={styles.bio}>{bio}</Text>
      : onEdit ? <Pressable accessibilityRole="button" onPress={onEdit} hitSlop={8} style={({ pressed }) => [styles.noBio, pressed && styles.pressed]}>
        <Text style={styles.noBioText}>{t('Kendinden kısaca bahset')}</Text>
      </Pressable> : null}
    {link}
    {actions ? <View style={styles.actions}>{actions}</View> : null}
  </View>;
}

export function ProfilePortrait({ name, uri, accent, size, rim = 5 }: { name: string; uri?: string | null; accent: string; size: number; rim?: number }) {
  const [failedUri, setFailedUri] = useState<string>();
  const photo = uri && failedUri !== uri ? uri : undefined;
  return <View style={[styles.portrait, { width: size + rim * 2, height: size + rim * 2, borderRadius: size / 2 + rim, borderWidth: rim, backgroundColor: photo ? '#EDE4FB' : accent }]}>
    {photo ? <Image source={{ uri: photo }} style={styles.photo} resizeMode="cover" accessible={false} onError={() => setFailedUri(photo)} />
      : <Text allowFontScaling={false} style={[styles.initials, { fontSize: size * 0.36 }]}>{profileInitials(name || t('Gezgin'))}</Text>}
  </View>;
}

export type ProfileStat = { label: string; value?: number; /** "/81" gibi ek. */ of?: string; onPress?: () => void };
/** Sayı şeridi: kutu ve simge yok; dokununca ilgili bölüm açılır. */
export function ProfileStats({ items }: { items: readonly ProfileStat[] }) {
  const { fontScale } = useWindowDimensions();
  const wrap = fontScale >= 1.35;
  return <View style={[styles.stats, wrap && styles.statsWrap]}>
    {items.map(({ label, value, of, onPress }, index) => {
      const count = value?.toLocaleString(currentLocale()) ?? '–';
      const spoken = count + (of ?? '') + ' ' + tx(label);
      const content = <>
        <Text style={styles.value}>{count}{of ? <Text style={styles.of}>{of}</Text> : null}</Text>
        <Text style={styles.label} numberOfLines={1}>{tx(label)}</Text>
      </>;
      const style = [styles.stat, wrap ? styles.statWrap : index > 0 && styles.statLine];
      return onPress ? <Pressable key={label} accessibilityRole="button" accessibilityLabel={spoken} onPress={() => { haptics.selection(); onPress(); }}
        style={({ pressed }) => [style, pressed && styles.pressed]}>{content}</Pressable>
        : <View key={label} accessible accessibilityLabel={spoken} style={style}>{content}</View>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.6 },
  identity: { alignItems: 'center' },
  // Portrenin çerçevesi sayfanın zeminidir; çizgi rengi gibi çevrilmesin.
  portrait: { borderColor: dual('#F8F5FE', '#0F0A1B'), overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  photo: { width: '100%', height: '100%' },
  initials: { color: '#FFFFFF', fontWeight: '800', letterSpacing: -0.8 },
  nameRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, marginTop: 9, maxWidth: '100%' },
  name: { flexShrink: 1, color: ink, fontSize: 33, lineHeight: 39, fontWeight: '900', letterSpacing: -1.1, textAlign: 'center', includeFontPadding: false },
  longName: { fontSize: 27, lineHeight: 33, letterSpacing: -0.8 },
  facts: { color: muted, fontSize: 15, lineHeight: 21, fontWeight: '500', textAlign: 'center', marginTop: 3 },
  badge: { fontWeight: '800' },
  bio: { color: ink, fontSize: 16, lineHeight: 23, textAlign: 'center', marginTop: 11, maxWidth: 340 },
  noBio: { marginTop: 8, minHeight: 28, justifyContent: 'center' },
  noBioText: { color: travel.faint, fontSize: 15, lineHeight: 20, textDecorationLine: 'underline' },
  actions: { flexDirection: 'row', alignSelf: 'stretch', gap: 10, marginTop: 18 },
  stats: { flexDirection: 'row', marginTop: 16 },
  statsWrap: { flexWrap: 'wrap' },
  stat: { flex: 1, minWidth: 0, minHeight: 60, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', gap: 1 },
  statLine: { borderStartWidth: StyleSheet.hairlineWidth, borderColor: line },
  statWrap: { flexBasis: '50%', flexGrow: 1 },
  value: { color: ink, fontSize: 25, lineHeight: 30, fontWeight: '800', letterSpacing: -0.8, fontVariant: ['tabular-nums'] },
  of: { color: travel.faint, fontSize: 14, fontWeight: '700', letterSpacing: -0.2 },
  label: { color: muted, fontSize: 13, lineHeight: 17, fontWeight: '600', textAlign: 'center' },
});
