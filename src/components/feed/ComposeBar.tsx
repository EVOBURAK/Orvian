import { Ionicons } from '@react-native-vector-icons/ionicons';
import { StyleSheet, Text, View } from 'react-native';
import { haptics } from '../../services/haptics';
import { Pressable } from '../Pressable';
import { PersonAvatar } from '../social/PeopleSheet';
import { travel } from '../TravelUI';

/** Paylaşım çubuğu: kendi fotoğrafın, soru ve kamera. Dokununca paylaşım sayfası açılır. */
export function ComposeBar({ name, avatar, text, onPress }: { name: string; avatar?: string | null; text: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={text} onPress={() => { haptics.selection(); onPress(); }} style={({ pressed }) => [styles.bar, pressed && styles.pressed]}>
    <PersonAvatar name={name} avatar={avatar} size={42} />
    <Text style={styles.text} numberOfLines={1}>{text}</Text>
    <View style={styles.camera}><Ionicons name="camera" size={21} color="#FFFFFF" /></View>
  </Pressable>;
}

const styles = StyleSheet.create({
  bar: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 9, borderRadius: 30, backgroundColor: travel.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  pressed: { opacity: 0.7 },
  text: { flex: 1, color: travel.muted, fontSize: 16.5, fontWeight: '500' },
  camera: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.pine },
});
