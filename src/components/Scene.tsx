import { Image, StyleSheet, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { groupTopics, type GroupTopic } from '../data/groupTopics';

/** Boş ekranların çizimi: grup kapaklarıyla aynı seri, sayfa genişliğinde yuvarlak köşeli bir sahne. */
export function Scene({ of, small, style }: { of: GroupTopic; small?: boolean; style?: StyleProp<ViewStyle> }) {
  return <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[small ? styles.small : styles.wide, style]}>
    <Image source={small ? groupTopics[of].small : groupTopics[of].art} resizeMode="cover" fadeDuration={0} style={styles.fill} />
  </View>;
}

const styles = StyleSheet.create({
  wide: { alignSelf: 'stretch', width: '100%', maxWidth: 460, marginHorizontal: 'auto', aspectRatio: 16 / 9, borderRadius: 28, borderCurve: 'continuous', overflow: 'hidden', marginBottom: 12 },
  small: { width: 76, height: 76, borderRadius: 21, borderCurve: 'continuous', overflow: 'hidden' },
  fill: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, width: 'auto', height: 'auto' },
});
