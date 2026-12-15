import { Orvian } from './Orvian';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { profileInitials } from '../context/DiscoveryContext';
import { passportCoverArtwork } from '../data/entryArtwork';
import { passportCovers } from '../data/passportStyle';
import type { PassportCoverId, PassportFrameId } from '../data/passportStyle';
import { colors, radius, spacing, type } from '../theme';

import { t } from '../i18n';
export function PassportBanner({ cover, compact = false, onArtReady }: {
  cover: PassportCoverId; compact?: boolean; onArtReady?: () => void;
}) {
  const design = passportCovers[cover];
  const art = passportCoverArtwork[cover];
  return (
    <View style={[styles.banner, compact && styles.miniBanner, { backgroundColor: design.dark }]}>
      {art ? <Image source={art} style={styles.fillImage} resizeMode="cover" accessible={false} onLoadEnd={onArtReady} fadeDuration={0} /> : null}
      <LinearGradient pointerEvents="none" colors={['#101D16E8', '#15251A54', '#11211800']} locations={[0, 0.48, 1]}
        start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
      <Orvian width={compact ? 78 : 105} />
      <Text style={styles.bannerTitle}>{t('Gezgin pasaportu')}</Text>
    </View>
  );
}

export function PassportPortrait({ uri, name, frame, accent, size = 88, onPhotoReady }: {
  uri?: string; name: string; frame: PassportFrameId; accent: string; size?: number; onPhotoReady?: () => void;
}) {
  const [failed, setFailed] = useState<string>();
  const hasPhoto = Boolean(uri && uri !== failed);
  const ring = frame === 'ring';
  const archival = frame === 'archive';
  const stamp = frame === 'stamp';
  const height = ring ? size : Math.round(size * 1.19);
  const outerRadius = ring ? size / 2 : archival ? 5 : stamp ? 15 : 12;
  const innerRadius = ring ? size / 2 : archival ? 3 : stamp ? 10 : 8;
  const borderColor = ring ? '#AA8143' : archival ? '#725842' : stamp ? '#A74A35' : accent;
  return (
    <View style={[styles.portrait, { width: size, height, padding: ring ? 5 : 4, borderColor, borderRadius: outerRadius },
      stamp && styles.stamp, ring && styles.ring, archival && styles.archival]}>
      <View style={[styles.portraitContent, { borderRadius: innerRadius, backgroundColor: accent + '19', borderColor },
        ring && styles.innerRing]}>
        {hasPhoto ? <Image source={{ uri }} style={styles.fillImage} resizeMode="cover" fadeDuration={0}
          onError={() => setFailed(uri)} onLoadEnd={onPhotoReady} accessibilityLabel={t('Profil fotoğrafı')} />
          : <Text style={[styles.initials, { color: accent, fontSize: Math.round(size * 0.31) }]}>{profileInitials(name)}</Text>}
      </View>
      {archival ? ['tl', 'tr', 'bl', 'br'].map((corner) => (
        <View pointerEvents="none" key={corner} style={[styles.corner, {
          [corner.startsWith('t') ? 'top' : 'bottom']: -1,
          [corner.endsWith('l') ? 'left' : 'right']: -1,
          [corner.startsWith('t') ? 'borderTopWidth' : 'borderBottomWidth']: 2,
          [corner.endsWith('l') ? 'borderLeftWidth' : 'borderRightWidth']: 2,
        }]} />
      )) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { minHeight: 111, justifyContent: 'flex-end', paddingHorizontal: spacing.md, paddingVertical: 13, overflow: 'hidden' },
  fillImage: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  miniBanner: { minHeight: 94, paddingVertical: spacing.xs },
  brand: { ...type.display, color: colors.onDark, fontSize: 34, lineHeight: 38 },
  brandCompact: { fontSize: 28, lineHeight: 33 },
  bannerTitle: { ...type.caption, color: '#FFF4E0', fontWeight: '600' },
  portrait: { borderWidth: 1.5, backgroundColor: colors.surface },
  stamp: { borderStyle: 'dashed', borderWidth: 2 },
  ring: { borderWidth: 2.5, backgroundColor: '#FCF1D9' },
  archival: { backgroundColor: '#F4E5D7' },
  portraitContent: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  innerRing: { borderWidth: 1 },
  initials: { fontFamily: type.title.fontFamily },
  corner: { position: 'absolute', width: 13, height: 13, borderColor: '#AA8143', borderRadius: radius.sm - 6 },
});
