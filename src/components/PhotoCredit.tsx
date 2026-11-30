import { Linking, StyleSheet, Text } from 'react-native';
import type { PlacePhoto } from '../data/placePhotos';
import { colors } from '../theme';

export function PhotoCredit({ photo, showSubject, onDark }: { photo: PlacePhoto; showSubject?: boolean; onDark?: boolean }) {
  return (
    <Text style={[styles.credit, onDark && styles.onDark]} numberOfLines={onDark ? 1 : undefined}>
      {showSubject && photo.subject ? photo.subject + ' · ' : ''}
      <Text accessibilityRole="link" style={styles.link} onPress={() => { Linking.openURL(photo.attributionUrl).catch(() => undefined); }}>{photo.author}</Text>
      {' · '}
      <Text accessibilityRole="link" style={styles.link} onPress={() => { Linking.openURL(photo.licenseUrl).catch(() => undefined); }}>{photo.license}</Text>
      {' · Önizleme kadrajı'}
    </Text>
  );
}

const styles = StyleSheet.create({
  credit: { fontSize: 11, lineHeight: 17, color: colors.muted },
  link: { textDecorationLine: 'underline' },
  onDark: { color: colors.onDark, fontSize: 10, lineHeight: 14 },
});
