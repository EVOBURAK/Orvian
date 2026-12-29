import { Ionicons } from '@react-native-vector-icons/ionicons';
import { StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../../context/AuthContext';
import { t } from '../../i18n';
import type { IconName } from '../../icons';
import { haptics } from '../../services/haptics';
import { TravelButton, TravelMaterial, travel } from '../TravelUI';

/**
 * Hesap isteyen bir bölümün içinde duran giriş kartı. Bir düğmeye basınca açılan kart: AccountGate.tsx.
 * `bare`: zaten bir kartın ya da sayfanın içindeyse zeminsiz çizilir.
 */
export function SignInPrompt({ icon = 'person-circle-outline', title, detail, bare }: {
  icon?: IconName; title: string; detail: string; bare?: boolean;
}) {
  const { openSignIn } = useAuth();
  return <View style={[styles.box, bare && styles.bare]}>
    {bare ? null : <TravelMaterial radius={24} />}
    <View style={styles.icon}><Ionicons name={icon} size={25} color={travel.pine} /></View>
    <Text accessibilityRole="header" style={styles.title}>{title}</Text>
    <Text style={styles.detail}>{detail}</Text>
    <TravelButton title={t('Giriş yap ya da hesap aç')} style={styles.button} onPress={() => { haptics.selection(); openSignIn(); }} />
  </View>;
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', gap: 6, padding: 20, borderRadius: 24, borderCurve: 'continuous' },
  bare: { paddingHorizontal: 8, paddingVertical: 14 },
  icon: { width: 50, height: 50, borderRadius: 18, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', backgroundColor: travel.mint, marginBottom: 4 },
  title: { color: travel.ink, fontSize: 19, lineHeight: 24, fontWeight: '800', textAlign: 'center', letterSpacing: -0.3 },
  detail: { color: travel.muted, fontSize: 15, lineHeight: 21, textAlign: 'center', maxWidth: 380 },
  button: { alignSelf: 'stretch', marginTop: 10 },
});
