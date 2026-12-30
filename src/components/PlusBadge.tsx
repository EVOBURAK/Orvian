import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { StyleProp, TextStyle } from 'react-native';
import { StyleSheet, Text, View } from 'react-native';
import { pin } from '../appearance/darkColors';
import { t } from '../i18n';
import { Alert } from '../services/appAlert';
import { haptics } from '../services/haptics';
import { Pressable } from './Pressable';

/** Mavi tik: Orvian Plus üyesi. Kimlik doğrulaması değildir; dokununca bunu söyler (`explain`). */
export const plusBlue = '#1D9BF0';
export const businessGreen = pin('#12805C');
/** Üyelik sayfasının ve kartlarının zemini: iki temada da aynı lacivert. */
export const plusCover = [pin('#0A1A3C'), pin('#123F8F'), pin('#1D7FE0')] as const;

/** Kıvrımlı mühür: üst üste dönmüş üç yuvarlak kare ve beyaz tik. */
export function PlusBadge({ size = 16, explain = false }: { size?: number; explain?: boolean }) {
  const side = size * 0.78;
  const seal = <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    {['0deg', '30deg', '60deg'].map((rotate) => <View key={rotate} style={[styles.leaf, { width: side, height: side, borderRadius: side * 0.28, transform: [{ rotate }] }]} />)}
    <Ionicons name="checkmark-sharp" size={size * 0.62} color="#FFFFFF" />
  </View>;
  if (!explain) return <View accessible accessibilityLabel={t('Orvian Plus üyesi')}>{seal}</View>;
  return <Pressable accessibilityRole="button" accessibilityLabel={t('Orvian Plus üyesi')} hitSlop={12} onPress={() => {
    haptics.selection();
    Alert.alert(t('Orvian Plus üyesi'), t('Mavi tik bu hesabın Orvian Plus üyesi olduğunu gösterir. Kimlik doğrulaması değildir.'));
  }}>{seal}</Pressable>;
}

/** Onaylı işletme hesabı: yeşil dükkân işareti (30 Aralık 2026). */
export function BusinessBadge({ size = 16, explain = false }: { size?: number; explain?: boolean }) {
  const mark = <View style={[styles.shop, { width: size, height: size, borderRadius: size * 0.32 }]}><Ionicons name="storefront" size={size * 0.62} color="#FFFFFF" /></View>;
  if (!explain) return <View accessible accessibilityLabel={t('İşletme hesabı')}>{mark}</View>;
  return <Pressable accessibilityRole="button" accessibilityLabel={t('İşletme hesabı')} hitSlop={12} onPress={() => {
    haptics.selection();
    Alert.alert(t('İşletme hesabı'), t('Bu hesabın bilgilerini Orvian ekibi inceledi ve işletme olarak onayladı.'));
  }}>{mark}</Pressable>;
}

/** Kişi adı; Plus üyesiyse yanında mavi tik, işletmeyse dükkân işareti. */
export function PersonName({ name, plus, biz, style, size, lines = 1 }: { name: string; plus?: boolean; biz?: string; style?: StyleProp<TextStyle>; size?: number; lines?: number }) {
  const marked = plus || biz;
  const text = <Text style={[style, marked && styles.shrink]} numberOfLines={lines}>{name}</Text>;
  return marked ? <View style={styles.row}>{text}{plus ? <PlusBadge size={size} /> : null}{biz ? <BusinessBadge size={size} /> : null}</View> : text;
}

/** Yalnız Plus'ta seçilen görünümün köşesindeki küçük işaret. */
export function PlusCorner() {
  return <View pointerEvents="none" style={styles.corner}><PlusBadge size={20} /></View>;
}

const styles = StyleSheet.create({
  corner: { position: 'absolute', right: 1, top: 1 },
  leaf: { position: 'absolute', backgroundColor: plusBlue, borderCurve: 'continuous' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 4, minWidth: 0, flexShrink: 1 },
  shop: { alignItems: 'center', justifyContent: 'center', borderCurve: 'continuous', backgroundColor: businessGreen },
  shrink: { flexShrink: 1 },
});
