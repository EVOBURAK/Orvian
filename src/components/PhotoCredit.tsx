import { StyleSheet, Text } from 'react-native';
import type { PlacePhoto } from '../data/placePhotos';
import { openWebUrl } from '../services/safeUrl';
import { colors } from '../theme';
import { t } from '../i18n';

export function PhotoCredit({ photo, showSubject, onDark, short }: { photo: PlacePhoto; showSubject?: boolean; onDark?: boolean; short?: boolean }) {
  return (
    <Text style={[styles.credit, onDark && styles.onDark, short && styles.short]} numberOfLines={onDark || short ? 1 : undefined}>
      {showSubject && photo.subject ? photo.subject + ' · ' : ''}
      <Text accessibilityRole="link" style={styles.link} onPress={() => { openWebUrl(photo.attributionUrl); }}>{photo.author}</Text>
      {' · '}
      <Text accessibilityRole="link" style={styles.link} onPress={() => { openWebUrl(photo.licenseUrl); }}>{photo.license}</Text>
      {' · ' + t('Önizleme kadrajı')}
    </Text>
  );
}

const styles = StyleSheet.create({
  credit: { fontSize: 11, lineHeight: 17, color: colors.muted },
  link: { textDecorationLine: 'underline' },
  short: { fontSize: 10, lineHeight: 13 },
  onDark: { color: colors.onDark, fontSize: 10, lineHeight: 14 },
});
