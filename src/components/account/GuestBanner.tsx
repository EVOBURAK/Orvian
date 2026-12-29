import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Image, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../../context/AuthContext';
import { t } from '../../i18n';
import { haptics } from '../../services/haptics';
import { SpringPressable } from '../motion';
import { travel } from '../TravelUI';
import { liquid } from '../liquid';

const mascot = require('../../../assets/experience/orvian-profile-mascot.webp');

/** Keşfet'te üye olmayana tek satırlık davet; üyeye görünmez. */
export function GuestBanner() {
  const { status, openSignIn } = useAuth();
  if (status !== 'guest') return null;
  return <SpringPressable accessibilityRole="button" scaleTo={0.98} onPress={() => { haptics.selection(); openSignIn(); }} style={styles.card}>
    <Image source={mascot} accessible={false} resizeMode="contain" style={styles.art} />
    <View style={styles.copy}>
      <Text style={styles.title}>{t('Orvian’ın tamamını aç')}</Text>
      <Text style={styles.detail}>{t('Kaydet, planla, Orvian’a sor. Hesap açmak ücretsiz.')}</Text>
    </View>
    <View style={styles.go}><Ionicons name="arrow-forward" size={19} color="#FFFFFF" /></View>
  </SpringPressable>;
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12, paddingVertical: 12, paddingLeft: 12, paddingRight: 14,
    borderRadius: 26, borderCurve: 'continuous', backgroundColor: travel.mint },
  art: { width: 58, height: 68 },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: travel.ink, fontSize: 17, lineHeight: 22, fontWeight: '800', letterSpacing: -0.3 },
  detail: { color: travel.muted, fontSize: 14, lineHeight: 19 },
  go: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', ...liquid.primary },
});
