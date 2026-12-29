import { Ionicons } from '@react-native-vector-icons/ionicons';
import { StyleSheet, Text, View } from 'react-native';
import { t, tx } from '../../i18n';
import { Pressable } from '../Pressable';
import { travel, TravelPanel } from '../TravelUI';

/** Türkiye dışından bakan kullanıcıya: neden kendi çevresini değil bir Türkiye şehrini gördüğü ve nasıl değiştireceği. */
export function AwayNotice({ city, onChoose, onClose }: { city: string; onChoose: () => void; onClose: () => void }) {
  return <TravelPanel style={styles.panel}>
    <View style={styles.icon}><Ionicons name="airplane" size={20} color={travel.accent} /></View>
    <View style={styles.copy}>
      <Text accessibilityRole="header" style={styles.title}>{t('Şu an Türkiye dışındasın')}</Text>
      <Text style={styles.text}>{t('Orvian şimdilik Türkiye’yi kapsıyor. {city} ile başladık; istediğin yeri arayıp haritada gezebilirsin.', { city: tx(city) })}</Text>
      <Pressable accessibilityRole="button" onPress={onChoose} hitSlop={8} style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
        <Text style={styles.actionText}>{t('Yer ara')}</Text>
        <Ionicons name="chevron-forward" size={16} color={travel.accent} />
      </Pressable>
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel={t('Kapat')} onPress={onClose} hitSlop={6} style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
      <Ionicons name="close" size={20} color={travel.faint} />
    </Pressable>
  </TravelPanel>;
}

const styles = StyleSheet.create({
  panel: { flexDirection: 'row', gap: 12, padding: 14, paddingRight: 6, borderRadius: 22, marginTop: 14 },
  icon: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.mint },
  copy: { flex: 1, gap: 3 },
  title: { color: travel.ink, fontSize: 16, fontWeight: '700' },
  text: { color: travel.muted, fontSize: 14, lineHeight: 20 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 3, alignSelf: 'flex-start', minHeight: 32 },
  actionText: { color: travel.accent, fontSize: 15, fontWeight: '700' },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginTop: -8 },
  pressed: { opacity: 0.6 },
});
