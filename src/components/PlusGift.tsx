import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSocial } from '../context/SocialContext';
import { t } from '../i18n';
import { Alert } from '../services/appAlert';
import { haptics } from '../services/haptics';
import { api, apiEnabled, type SocialPerson } from '../services/social/api';
import { Pressable } from './Pressable';
import { PersonAvatar } from './social/PeopleSheet';
import { travel } from './TravelUI';

/** Üyenin aylık hediyesi: bir arkadaşına 7 gün Orvian Plus (server/api/plus.js giftRoute). Sunucu bilmiyorsa görünmez. */
export function PlusGift() {
  const { status, friends } = useSocial();
  const [left, setLeft] = useState<number>();
  const [busy, setBusy] = useState<string>();
  useEffect(() => {
    if (!apiEnabled || status !== 'ready') return undefined;
    const stop = new AbortController();
    void api<{ left: number }>('/v1/plus/gift', { signal: stop.signal }).then((answer) => setLeft(answer.left), () => undefined);
    return () => stop.abort();
  }, [status]);
  const people = friends.filter((person) => !person.plus);
  if (left === undefined || (left && !people.length)) return null;
  async function send(person: SocialPerson) {
    setBusy(person.id);
    try {
      await api('/v1/plus/gift', { method: 'POST', body: { to: person.id } });
      haptics.success();
      setLeft(0);
      Alert.alert(t('Hediyen gitti'), t('{name} 7 gün boyunca Orvian Plus kullanacak.', { name: person.name }));
    } catch (error) {
      Alert.alert(t('Hediye gönderilemedi'), error instanceof Error ? t(error.message) : t('Biraz sonra tekrar dene.'));
    } finally { setBusy(undefined); }
  }
  return <View style={styles.card}>
    <Text style={styles.title}>{t(left ? 'Bir arkadaşına 7 gün hediye et' : 'Bu ayki hediyeni gönderdin')}</Text>
    <Text style={styles.detail}>{t(left ? 'Her ay bir hediyen var. Kime gitsin?' : 'Yenisi gelecek ayın ilk günü açılır.')}</Text>
    {left ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.people}>
      {people.map((person) => <Pressable key={person.id} accessibilityRole="button" accessibilityLabel={t('{name} için hediye gönder', { name: person.name })} disabled={Boolean(busy)}
        onPress={() => Alert.alert(t('{name} için hediye gönderilsin mi?', { name: person.name }), t('Bu ayki tek hediyen bu olacak.'), [
          { text: t('Vazgeç'), style: 'cancel' }, { text: t('Gönder'), onPress: () => { void send(person); } }])}
        style={({ pressed }) => [styles.person, (pressed || busy === person.id) && styles.pressed]}>
        <PersonAvatar name={person.name} avatar={person.avatar} size={56} />
        <Text style={styles.name} numberOfLines={1}>{person.name}</Text>
      </Pressable>)}
    </ScrollView> : null}
  </View>;
}

const styles = StyleSheet.create({
  card: { padding: 16, gap: 3, borderRadius: 26, borderCurve: 'continuous', borderWidth: 1, borderColor: travel.line, backgroundColor: travel.surface },
  title: { color: travel.ink, fontSize: 17, lineHeight: 22, fontWeight: '800' },
  detail: { color: travel.muted, fontSize: 14, lineHeight: 19 },
  people: { gap: 12, paddingTop: 10 },
  person: { width: 72, alignItems: 'center', gap: 5 },
  name: { color: travel.ink, fontSize: 13, fontWeight: '600' },
  pressed: { opacity: 0.55 },
});
