import { StyleSheet, View } from 'react-native';

export function ChatMark({ size = 23, color = '#5F3DCB', surface = '#F5EEFF' }: { size?: number; color?: string; surface?: string }) {
  return <View pointerEvents="none" accessible={false} style={{ width: size, height: size }}>
    <View style={[styles.back, { borderColor: color }]} />
    <View style={[styles.front, { borderColor: color, backgroundColor: surface }]} />
    <View style={[styles.tail, { borderColor: color, backgroundColor: surface }]} />
    <View style={styles.dots}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <View style={[styles.dot, { backgroundColor: color }]} />
    </View>
  </View>;
}

const styles = StyleSheet.create({
  back: { position: 'absolute', top: '31%', left: '30%', width: '67%', height: '60%', borderWidth: 1.6, borderRadius: 6, borderBottomRightRadius: 2 },
  front: { position: 'absolute', top: '8%', left: '4%', width: '75%', height: '63%', borderWidth: 1.7, borderRadius: 7 },
  tail: { position: 'absolute', left: '17%', top: '61%', width: '19%', height: '17%', borderLeftWidth: 1.6, borderBottomWidth: 1.6,
    transform: [{ skewY: '-25deg' }], borderBottomLeftRadius: 1 },
  dots: { position: 'absolute', left: '28%', top: '29%', flexDirection: 'row', gap: 2.3 },
  dot: { width: 2.5, height: 2.5, borderRadius: 1.4 },
});
