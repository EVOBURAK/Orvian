import * as Sharing from 'expo-sharing';
import { useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Platform, Share, StyleSheet, Switch, Text, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import type { BadgeCity } from '../data/cityBadges';
import { passportCoverArtwork } from '../data/entryArtwork';
import { passportCovers } from '../data/passportStyle';
import type { PassportStyle } from '../data/passportStyle';
import type { Place } from '../data/places';
import { brand, colors, radius, serifFont, spacing, type } from '../theme';
import { CityBadge } from './CityBadge';
import { PassportBanner, PassportPortrait } from './PassportAppearance';
import { ActionButton, ui } from './ScreenKit';
import { Sheet } from './Sheet';

type Props = {
  name: string;
  photo?: string;
  bio?: string;
  design: PassportStyle;
  visits: number;
  cityCount: number;
  badges: BadgeCity[];
  showcase: readonly Pick<Place, 'id' | 'name'>[];
  onClose: () => void;
};

export function ProfileShareSheet({ name, photo, bio, design, visits, cityCount, badges, showcase, onClose }: Props) {
  const card = useRef<ComponentRef<typeof View>>(null);
  const [includePhoto, setIncludePhoto] = useState(false);
  const [includeBio, setIncludeBio] = useState(false);
  const [includeBadges, setIncludeBadges] = useState(false);
  const [includeShowcase, setIncludeShowcase] = useState(false);
  const [artReady, setArtReady] = useState(!passportCoverArtwork[design.cover]);
  const [photoReady, setPhotoReady] = useState(false);
  const [sharing, setSharing] = useState<'image' | 'text' | null>(null);
  const [error, setError] = useState('');
  const cover = passportCovers[design.cover];
  const visibleBadges = includeBadges ? badges.slice(0, 3) : [];
  const visibleShowcase = includeShowcase ? showcase.slice(0, 3) : [];
  const imageReady = artReady && (!includePhoto || !photo || photoReady);

  async function shareImage() {
    if (sharing || !imageReady || !card.current) return;
    setSharing('image');
    setError('');
    try {
      if (!await Sharing.isAvailableAsync()) {
        setError('Bu cihazda görsel paylaşımı kullanılamıyor. Metin olarak paylaşabilirsin.');
        return;
      }
      const file = await captureRef(card.current, { format: 'png', result: 'tmpfile' });
      await Sharing.shareAsync(file, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: 'Veyora pasaportunu paylaş' });
    } catch {
      setError('Paylaşım görseli hazırlanamadı. Tekrar dene veya metin olarak paylaş.');
    } finally {
      setSharing(null);
    }
  }

  async function shareText() {
    if (sharing) return;
    setSharing('text');
    setError('');
    try {
      const lines = [name + ' · Veyora gezgin pasaportu', visits + ' ziyaret · ' + cityCount + ' şehir'];
      if (includeBio && bio) lines.push(bio);
      if (visibleBadges.length) lines.push(visibleBadges.map((badge) => badge.name).join(' · '));
      if (visibleShowcase.length) lines.push(visibleShowcase.map((place) => place.name).join(' · '));
      await Share.share({ message: lines.join('\n') }, { dialogTitle: 'Veyora profilini paylaş' });
    } catch {
      setError('Paylaşım açılamadı. Tekrar deneyebilirsin.');
    } finally {
      setSharing(null);
    }
  }

  return (
    <Sheet title="Profilini paylaş" visible onClose={onClose}>
      <View style={styles.content}>
        <View ref={card} collapsable={false} style={styles.card}>
          <PassportBanner cover={design.cover} compact onArtReady={() => setArtReady(true)} />
          <View style={styles.body}>
            <PassportPortrait uri={includePhoto ? photo : undefined} name={name} frame={design.frame} accent={cover.ink}
              size={63} onPhotoReady={() => setPhotoReady(true)} />
            <View style={ui.flex}>
              <Text accessibilityRole="header" style={[styles.name, { color: cover.ink }]} numberOfLines={3}>{name}</Text>
              <Text style={ui.muted}>{visits} ziyaret · {cityCount} şehir</Text>
            </View>
          </View>
          {includeBio && bio ? <Text style={styles.bio}>{bio}</Text> : null}
          {visibleShowcase.length ? <View style={styles.showcase}>
            <Text style={styles.showcaseLabel}>Vitrin</Text>
            {visibleShowcase.map((place) => <Text key={place.id} style={styles.showcasePlace}>{place.name}</Text>)}
          </View> : null}
          {visibleBadges.length ? (
            <View style={styles.badges}>
              {visibleBadges.map((badge) => (
                <View key={badge.id} style={styles.badge}>
                  <CityBadge city={badge} earned size={42} />
                  <Text style={styles.badgeLabel} numberOfLines={2}>{badge.name}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>

        {photo && Platform.OS !== 'web' ? <ShareOption
          label="Profil fotoğrafını ekle" enabled={includePhoto} disabled={Boolean(sharing)}
          onChange={(value) => { setPhotoReady(false); setIncludePhoto(value); }} /> : null}
        {bio ? <ShareOption label="Kısa tanıtımını ekle" enabled={includeBio} disabled={Boolean(sharing)} onChange={setIncludeBio} /> : null}
        {showcase.length ? <ShareOption label="Vitrindeki yerleri ekle" enabled={includeShowcase} disabled={Boolean(sharing)} onChange={setIncludeShowcase} /> : null}
        {badges.length ? <ShareOption
          label="Son şehir rozetlerini ekle" enabled={includeBadges} disabled={Boolean(sharing)} onChange={setIncludeBadges} /> : null}
        {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
        {Platform.OS !== 'web' ? <ActionButton icon="image-outline" title={imageReady ? 'Görseli paylaş' : 'Önizleme hazırlanıyor'}
          busy={sharing === 'image' || !imageReady} onPress={shareImage} /> : null}
        <ActionButton icon="document-text-outline" title="Metin olarak paylaş" secondary busy={sharing === 'text'} onPress={shareText} />
      </View>
    </Sheet>
  );
}

function ShareOption({ label, enabled, disabled, onChange }: {
  label: string; enabled: boolean; disabled: boolean; onChange: (value: boolean) => void;
}) {
  return (
    <View style={styles.option}>
      <Text style={[ui.itemTitle, ui.flex]}>{label}</Text>
      <Switch accessibilityLabel={label} value={enabled} disabled={disabled} onValueChange={onChange}
        trackColor={{ true: colors.green, false: colors.line }} />
    </View>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.sm },
  card: { backgroundColor: brand.cream, borderRadius: radius.lg, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  body: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md },
  name: { ...type.title, fontFamily: serifFont, fontSize: 24, lineHeight: 29, marginBottom: 3 },
  showcase: { marginHorizontal: spacing.md, paddingVertical: spacing.sm, gap: 4, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  showcaseLabel: { ...type.caption, color: brand.goldInk, fontWeight: '700' },
  showcasePlace: { ...type.headline, color: brand.navy },
  bio: { ...type.caption, color: colors.ink, paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
  badges: { flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: spacing.xs, paddingBottom: spacing.sm, gap: 5 },
  badge: { flex: 1, minWidth: 0, alignItems: 'center', gap: 4 },
  badgeLabel: { ...type.caption, color: colors.ink, textAlign: 'center', fontSize: 11 },
  option: { minHeight: 45, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  error: { ...type.caption, color: colors.coral },
});
