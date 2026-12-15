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
import { spacing, type } from '../theme';
import { profileLink, shareLink } from '../services/shareLinks';
import { CityBadge } from './CityBadge';
import { PassportBanner, PassportPortrait } from './PassportAppearance';
import { TravelButton, TravelPanel, travel } from './TravelUI';
import { Sheet } from './Sheet';

import { t, tx } from '../i18n';
type Props = {
  name: string;
  photo?: string;
  bio?: string;
  design: PassportStyle;
  visits: number;
  cityCount: number;
  badges: BadgeCity[];
  showcase: readonly Pick<Place, 'id' | 'name'>[];
  /** Sunucu hesabının kullanıcı adı: varsa herkese açık profil linki paylaşılabilir. */
  handle?: string;
  onClose: () => void;
};

export function ProfileShareSheet({ name, photo, bio, design, visits, cityCount, badges, showcase, handle, onClose }: Props) {
  const card = useRef<ComponentRef<typeof View>>(null);
  const [includePhoto, setIncludePhoto] = useState(false);
  const [includeBio, setIncludeBio] = useState(false);
  const [includeBadges, setIncludeBadges] = useState(false);
  const [includeShowcase, setIncludeShowcase] = useState(false);
  const [artReady, setArtReady] = useState(!passportCoverArtwork[design.cover]);
  const [photoReady, setPhotoReady] = useState(false);
  const [sharing, setSharing] = useState<'image' | 'text' | 'link' | null>(null);
  const link = profileLink(handle);
  const [error, setError] = useState('');
  const cover = passportCovers[design.cover];
  const visibleBadges = includeBadges ? badges.slice(0, 3) : [];
  const visibleShowcase = includeShowcase ? showcase.slice(0, 3) : [];
  const imageReady = artReady && (!includePhoto || !photo || photoReady);
  const canIncludePhoto = Boolean(photo && Platform.OS !== 'web');
  const hasOptions = canIncludePhoto || Boolean(bio) || badges.length > 0 || showcase.length > 0;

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
      await Sharing.shareAsync(file, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: 'Orvian pasaportunu paylaş' });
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
      const lines = [name + ' · Orvian gezgin pasaportu', visits + ' ziyaret · ' + cityCount + ' şehir'];
      if (includeBio && bio) lines.push(bio);
      if (visibleBadges.length) lines.push(visibleBadges.map((badge) => badge.name).join(' · '));
      if (visibleShowcase.length) lines.push(visibleShowcase.map((place) => place.name).join(' · '));
      if (link) lines.push(link);
      await Share.share({ message: lines.join('\n') }, { dialogTitle: 'Orvian profilini paylaş' });
    } catch {
      setError('Paylaşım açılamadı. Tekrar deneyebilirsin.');
    } finally {
      setSharing(null);
    }
  }

  async function shareProfileLink() {
    if (sharing || !link) return;
    setSharing('link');
    setError('');
    try {
      await shareLink(link, { title: name + ' · Orvian', note: name + ' Orvian’da: ' + visits + ' ziyaret, ' + cityCount + ' şehir.' });
    } finally {
      setSharing(null);
    }
  }

  return (
    <Sheet appearance="minimal" title={t('Profilini paylaş')} visible onClose={onClose}>
      <View style={styles.content}>
        <View ref={card} collapsable={false} style={styles.card}>
          <PassportBanner cover={design.cover} compact onArtReady={() => setArtReady(true)} />
          <View style={styles.body}>
            <PassportPortrait uri={includePhoto ? photo : undefined} name={name} frame={design.frame} accent={cover.ink}
              size={63} onPhotoReady={() => setPhotoReady(true)} />
            <View style={styles.flex}>
              <Text accessibilityRole="header" style={[styles.name, { color: cover.ink }]} numberOfLines={3}>{tx(name)}</Text>
              <Text style={styles.muted}>{visits} ziyaret · {cityCount} şehir</Text>
            </View>
          </View>
          {includeBio && bio ? <Text style={styles.bio}>{tx(bio)}</Text> : null}
          {visibleShowcase.length ? <View style={styles.showcase}>
            <Text style={styles.showcaseLabel}>{t('Vitrin')}</Text>
            {visibleShowcase.map((place) => <Text key={place.id} style={styles.showcasePlace}>{tx(place.name)}</Text>)}
          </View> : null}
          {visibleBadges.length ? (
            <View style={styles.badges}>
              {visibleBadges.map((badge) => (
                <View key={badge.id} style={styles.badge}>
                  <CityBadge city={badge} earned size={42} />
                  <Text style={styles.badgeLabel} numberOfLines={2}>{tx(badge.name)}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>

        {hasOptions ? <TravelPanel style={styles.options}>
          {canIncludePhoto ? <ShareOption
            label={t('Profil fotoğrafını ekle')} enabled={includePhoto} disabled={Boolean(sharing)}
            onChange={(value) => { setPhotoReady(false); setIncludePhoto(value); }} /> : null}
          {bio ? <ShareOption label={t('Kısa tanıtımını ekle')} enabled={includeBio} disabled={Boolean(sharing)} onChange={setIncludeBio} /> : null}
          {showcase.length ? <ShareOption label={t('Vitrindeki yerleri ekle')} enabled={includeShowcase} disabled={Boolean(sharing)} onChange={setIncludeShowcase} /> : null}
          {badges.length ? <ShareOption
            label={t('Son şehir rozetlerini ekle')} enabled={includeBadges} disabled={Boolean(sharing)} onChange={setIncludeBadges} /> : null}
        </TravelPanel> : null}
        {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{tx(error)}</Text> : null}
        {link ? <TravelButton icon="link-outline" title={'Profil linkini paylaş · @' + handle} busy={sharing === 'link'} onPress={shareProfileLink} /> : null}
        {Platform.OS !== 'web' ? <TravelButton icon="image-outline" title={imageReady ? 'Görseli paylaş' : 'Önizleme hazırlanıyor'}
          busy={sharing === 'image' || !imageReady} onPress={shareImage} secondary={Boolean(link)} /> : null}
        <TravelButton icon="document-text-outline" title={t('Metin olarak paylaş')} secondary busy={sharing === 'text'} onPress={shareText} />
      </View>
    </Sheet>
  );
}

function ShareOption({ label, enabled, disabled, onChange }: {
  label: string; enabled: boolean; disabled: boolean; onChange: (value: boolean) => void;
}) {
  return (
    <View style={styles.option}>
      <Text style={[styles.optionLabel, styles.flex]}>{tx(label)}</Text>
      <Switch accessibilityLabel={label} value={enabled} disabled={disabled} onValueChange={onChange}
        trackColor={{ true: travel.pine, false: travel.mint }} ios_backgroundColor={travel.mint} />
    </View>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.sm },
  flex: { flex: 1, minWidth: 0 },
  muted: { fontSize: 13, color: travel.muted },
  optionLabel: { fontSize: 15, color: travel.ink, fontWeight: '600' },
  card: { backgroundColor: travel.surface, borderRadius: 26, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  body: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md },
  name: { fontWeight: '800', fontSize: 24, lineHeight: 29, marginBottom: 3 },
  showcase: { marginHorizontal: spacing.md, paddingVertical: spacing.sm, gap: 4, borderTopWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  showcaseLabel: { ...type.caption, color: travel.muted, fontWeight: '700' },
  showcasePlace: { ...type.headline, color: travel.ink },
  bio: { ...type.caption, color: travel.ink, paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
  badges: { flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: spacing.xs, paddingBottom: spacing.sm, gap: 5 },
  badge: { flex: 1, minWidth: 0, alignItems: 'center', gap: 4 },
  badgeLabel: { ...type.caption, color: travel.ink, textAlign: 'center', fontSize: 11 },
  options: { borderRadius: 22, paddingHorizontal: 13, paddingVertical: 4 },
  option: { minHeight: 47, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  error: { ...type.caption, color: travel.ink },
});
