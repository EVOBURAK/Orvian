import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useSocial } from '../../../context/SocialContext';
import { t } from '../../../i18n';
import { haptics } from '../../../services/haptics';
import { foldText } from '../../../services/social/messageText';
import { Pressable } from '../../Pressable';
import { Sheet } from '../../Sheet';
import { TravelButton } from '../../TravelUI';
import { PersonAvatar } from '../PeopleSheet';
import { PersonName } from '../../PlusBadge';
import { chat } from './ChatParts';

const LIMIT = 5;
/** Mesajı başka arkadaşlara ilet: en çok beş kişi seçilir. */
export function ForwardSheet({ visible, preview, onClose, onSend }: { visible: boolean; preview: string; onClose: () => void; onSend: (friendIds: string[]) => void }) {
  const { friends } = useSocial();
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const term = foldText(query.trim());
  const shown = useMemo(() => term ? friends.filter((friend) => foldText(friend.name + ' ' + friend.handle).includes(term)) : friends, [friends, term]);
  function toggle(id: string) {
    haptics.selection();
    setPicked((list) => list.includes(id) ? list.filter((item) => item !== id) : list.length < LIMIT ? [...list, id] : list);
  }
  return <Sheet title={t('İlet')} visible={visible} onClose={onClose} appearance="minimal" avoidKeyboard
    footer={<TravelButton title={picked.length > 1 ? t('{n} kişiye gönder', { n: picked.length }) : t('Gönder')} icon="arrow-up" disabled={!picked.length} onPress={() => onSend(picked)} />}>
    <View style={styles.preview}><View style={styles.bar} /><Text style={styles.previewText} numberOfLines={2}>{preview}</Text></View>
    {friends.length > 6 ? <View style={styles.search}>
      <Ionicons name="search-outline" size={20} color={chat.accent} />
      <TextInput accessibilityLabel={t('Arkadaş ara')} placeholder={t('Arkadaş ara')} placeholderTextColor={chat.muted} value={query} onChangeText={setQuery} autoCorrect={false} style={styles.input} />
    </View> : null}
    {shown.map((friend) => {
      const selected = picked.includes(friend.id);
      return <Pressable key={friend.id} accessibilityRole="checkbox" accessibilityState={{ checked: selected }} accessibilityLabel={friend.name} onPress={() => toggle(friend.id)}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
        <PersonAvatar name={friend.name} avatar={friend.avatar} size={44} />
        <View style={styles.copy}>
          <PersonName style={styles.name} name={friend.name} plus={friend.plus} biz={friend.biz} mark={friend.mark} />
          <Text style={styles.handle} numberOfLines={1}>@{friend.handle}</Text>
        </View>
        <Ionicons name={selected ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={selected ? chat.accent : '#C9BDD6'} />
      </Pressable>;
    })}
    {!shown.length ? <Text style={styles.empty}>{t('Arkadaş bulunamadı')}</Text> : null}
  </Sheet>;
}

const styles = StyleSheet.create({
  preview: { flexDirection: 'row', gap: 10, padding: 11, borderRadius: 16, borderCurve: 'continuous', backgroundColor: '#F2EAFB', marginBottom: 10 },
  bar: { width: 3, borderRadius: 2, backgroundColor: chat.accent },
  previewText: { flex: 1, color: chat.ink, fontSize: 14, lineHeight: 19 },
  search: { minHeight: 46, borderColor: '#E7DBF2', borderWidth: 1, borderRadius: 17, alignItems: 'center', backgroundColor: '#FFFFFF', flexDirection: 'row', gap: 9, paddingHorizontal: 12, marginBottom: 6 },
  input: { flex: 1, color: chat.ink, minHeight: 44, fontSize: 16 },
  row: { minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 4 },
  pressed: { opacity: 0.6 },
  copy: { flex: 1, minWidth: 0 },
  name: { color: chat.ink, fontSize: 16, fontWeight: '800' },
  handle: { color: chat.muted, fontSize: 13, lineHeight: 18 },
  empty: { color: chat.muted, fontSize: 15, textAlign: 'center', paddingVertical: 24 },
});
