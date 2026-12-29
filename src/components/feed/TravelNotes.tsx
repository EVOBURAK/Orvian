import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Keyboard, StyleSheet, Text, TextInput, View } from 'react-native';
import { Alert } from '../../services/appAlert';
import { useSocial } from '../../context/SocialContext';
import type { Card } from '../../features/journey/Community';
import { t, tx } from '../../i18n';
import { ageLabel } from '../../services/age';
import { haptics } from '../../services/haptics';
import { api, ApiError } from '../../services/social/api';
import { Pressable } from '../Pressable';
import { travel } from '../TravelUI';
import { liquid } from '../liquid';

/*
 * TOPLULUK: gezginlerin kısa notları ve soruları. Tek, ortak akış: il seçilmez; isteyen notuna konum ekler.
 */
/** Konum eklenmemiş notun sunucudaki yeri (il alanı boş bırakılamıyor). */
export const anywhere = 'Türkiye';
const maxLength = 400;

export function TravelNotes({ home, openProfile }: { home: string; openProfile: (handle: string) => void }) {
  const { me, status } = useSocial();
  const [text, setText] = useState('');
  const [tagged, setTagged] = useState(false);
  const [rows, setRows] = useState<Card[]>();
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (status !== 'ready') return undefined;
    const controller = new AbortController();
    const load = (city: string) => api<{ rows: Card[] }>('/v1/journey/cards?kind=club&city=' + encodeURIComponent(city), { signal: controller.signal });
    setFailed(false);
    load('')
      // Ortak akışı bilmeyen eski sunucu ilsiz isteği reddeder: bulunulan ilin notları gösterilir.
      .catch((problem: unknown) => { if (problem instanceof ApiError && problem.status === 400) return load(home || 'İstanbul'); throw problem; })
      .then((result) => { if (!controller.signal.aborted) setRows(result.rows); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [home, me?.id, status, version]);

  const send = useCallback(async (action: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    Keyboard.dismiss();
    try {
      await action();
      haptics.success();
      setVersion((value) => value + 1);
    } catch (problem) {
      Alert.alert(t('İşlem tamamlanamadı'), problem instanceof ApiError ? tx(problem.message) : undefined);
    } finally {
      setBusy(false);
    }
  }, [busy]);
  const note = text.trim();
  const share = () => send(async () => {
    const city = tagged && home ? home : anywhere;
    await api('/v1/journey/cards', { method: 'POST', body: { kind: 'club', city, title: city, detail: note } });
    setText('');
  });
  const options = (row: Card) => {
    const mine = row.owner === me?.id;
    const label = t(mine ? 'Sil' : 'Şikâyet et');
    Alert.alert(label, row.detail || row.title, [{ text: t('Vazgeç'), style: 'cancel' }, { text: label, style: 'destructive', onPress: () => {
      void send(() => api('/v1/journey/' + (mine ? 'cards/' : 'action/') + encodeURIComponent(row.id),
        mine ? { method: 'DELETE' } : { method: 'POST', body: { kind: 'report' } }));
    } }]);
  };

  if (status !== 'ready') return <Text style={styles.body}>{t('Paylaşımları görmek için hesabına bağlan.')}</Text>;
  return <View style={styles.board}>
    <View style={styles.card}>
      <TextInput multiline maxLength={maxLength} editable={!busy} value={text} onChangeText={setText} accessibilityLabel={t('Gezginlere sor ya da bir ipucu paylaş')}
        placeholder={t('Gezginlere sor ya da bir ipucu paylaş')} placeholderTextColor={travel.faint} style={[styles.body, styles.input]} />
      <View style={styles.line}>
        {home ? <Pressable accessibilityRole="switch" accessibilityState={{ checked: tagged }} accessibilityLabel={t('Konum ekle') + ', ' + home}
          onPress={() => { haptics.selection(); setTagged((value) => !value); }} style={[styles.tag, tagged && styles.tagOn]}>
          <Ionicons name={tagged ? 'location' : 'location-outline'} size={15} color={tagged ? '#FFFFFF' : travel.pine} />
          <Text numberOfLines={1} style={[styles.tagText, tagged && styles.tagTextOn]}>{tagged ? home : t('Konum ekle')}</Text>
        </Pressable> : null}
        <Text style={styles.counter}>{text.length > maxLength - 100 ? maxLength - text.length : ''}</Text>
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: !note || busy, busy }} disabled={!note || busy} onPress={() => { void share(); }}
          style={({ pressed }) => [styles.send, (!note || busy) && styles.dim, pressed && styles.pressed]}>
          {busy ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Ionicons name="paper-plane-outline" size={17} color="#FFFFFF" />}
          <Text style={styles.sendText}>{t('Paylaş')}</Text>
        </Pressable>
      </View>
    </View>
    {failed ? <Pressable accessibilityRole="button" onPress={() => setVersion((value) => value + 1)} style={styles.retry}>
      <Text style={styles.name}>{t('Topluluk paylaşımları yüklenemedi · Tekrar dene')}</Text>
    </Pressable> : !rows ? <ActivityIndicator color={travel.pine} accessibilityLabel={t('Yükleniyor…')} style={styles.retry} />
      : !rows.length ? <Text style={[styles.body, styles.empty]}>{t('Henüz not yok. İlk soruyu ya da ipucunu sen yaz.')}</Text>
        : rows.map((row) => {
          const place = row.city === anywhere ? '' : row.city;
          return <View key={row.id} style={styles.card}>
            <View style={styles.line}>
              <Pressable accessibilityRole="button" disabled={!row.handle || row.owner === me?.id} onPress={() => openProfile(row.handle)} style={styles.person}>
                <View style={styles.avatar}><Text style={styles.initial}>{(row.name ?? '').slice(0, 1).toLocaleUpperCase('tr')}</Text></View>
                <View style={styles.who}>
                  <Text numberOfLines={1} style={styles.name}>{row.name}</Text>
                  <Text numberOfLines={1} style={styles.when}>{[ageLabel(row.created), place].filter(Boolean).join(' · ')}</Text>
                </View>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={t('Diğer seçenekler')} hitSlop={10} onPress={() => options(row)}>
                <Ionicons name="ellipsis-horizontal" size={20} color={travel.muted} />
              </Pressable>
            </View>
            <Text selectable style={styles.body}>{row.title === row.city && row.detail ? row.detail : [row.title, row.detail].filter(Boolean).join('\n')}</Text>
          </View>;
        })}
  </View>;
}

const styles = StyleSheet.create({
  board: { gap: 12 },
  card: { padding: 16, gap: 11, backgroundColor: '#FFFFFF', borderRadius: 24, borderCurve: 'continuous', borderWidth: 1, borderColor: '#E8DFF7' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  input: { minHeight: 62, textAlignVertical: 'top', paddingVertical: 0 },
  body: { fontSize: 16, lineHeight: 23, color: travel.ink },
  tag: { flexShrink: 1, minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, borderRadius: 18, backgroundColor: travel.mint },
  tagOn: { ...liquid.primary, boxShadow: undefined },
  tagText: { flexShrink: 1, color: travel.pine, fontSize: 13, fontWeight: '700' },
  tagTextOn: { color: '#FFFFFF' },
  counter: { flex: 1, textAlign: 'right', color: travel.muted, fontSize: 12, fontVariant: ['tabular-nums'] },
  send: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 19, ...liquid.primary, borderRadius: 22 },
  sendText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  dim: { opacity: 0.5 },
  retry: { minHeight: 60, alignItems: 'center', justifyContent: 'center' },
  empty: { textAlign: 'center', color: travel.muted, paddingVertical: 18 },
  person: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.mint },
  initial: { fontSize: 15, fontWeight: '800', color: travel.pine },
  who: { flex: 1, minWidth: 0 },
  name: { color: travel.ink, fontWeight: '800', fontSize: 15 },
  when: { color: travel.muted, fontSize: 12, marginTop: 1 },
  pressed: { opacity: 0.7 },
});
