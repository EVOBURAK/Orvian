import { Ionicons } from '@react-native-vector-icons/ionicons';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Image, StyleSheet, Switch, Text, View } from 'react-native';
import { groupTopics, topicIds, type GroupTopic } from '../../data/groupTopics';
import { findProvince } from '../../data/provinces';
import { t, tx } from '../../i18n';
import { haptics } from '../../services/haptics';
import { openPlus } from '../../services/plusGate';
import { api, ApiError, uploadPhoto } from '../../services/social/api';
import { applyGroup, createGroup, type Group } from '../../services/social/groups';
import { liquid } from '../liquid';
import { Pressable } from '../Pressable';
import { Sheet } from '../Sheet';
import { TravelButton, travel } from '../TravelUI';
import { GroupCover, GroupField } from './GroupParts';

/** Yeni grup ya da (yönetici) grup bilgileri. Grubun adı ve konusu sonradan değişmez. */
export function GroupEditor({ group, onClose, onSaved }: { group?: Group; onClose: () => void; onSaved: (group: Group) => void }) {
  const [name, setName] = useState('');
  const [topic, setTopic] = useState<GroupTopic>((group?.topic as GroupTopic) ?? 'yuruyus');
  const [about, setAbout] = useState(group?.about ?? '');
  const [city, setCity] = useState(group?.city ?? '');
  const [open, setOpen] = useState(group?.open ?? true);
  const [photo, setPhoto] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function choose() {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.82 });
      if (!result.canceled) setPhoto(result.assets[0].uri);
    } catch { setError(t('Fotoğraf arşivi açılamadı.')); }
  }
  async function save() {
    if (!group && name.trim().length < 3) { haptics.warning(); setError(t('Grubun adı en az 3 harf olmalı.')); return; }
    setBusy(true);
    setError('');
    try {
      const cover = photo ? (await uploadPhoto(photo)).id : undefined;
      const input = { about: about.trim(), city: findProvince(city.trim())?.name ?? city.trim(), open, cover };
      const saved = group ? (await api<{ group: Group }>('/v1/groups/' + group.id, { method: 'PATCH', body: input })).group : await createGroup({ ...input, name: name.trim(), topic });
      applyGroup(saved.id, saved);
      haptics.success();
      onSaved(saved);
    } catch (problem) {
      if (problem instanceof ApiError && problem.plus) openPlus('groups');
      setError(problem instanceof Error ? tx(problem.message) : t('Tekrar dene.'));
    } finally { setBusy(false); }
  }

  return <Sheet title={group ? t('Grubu düzenle') : t('Grup kur')} visible onClose={onClose} appearance="minimal" avoidKeyboard
    footer={<TravelButton title={group ? t('Kaydet') : t('Grubu kur')} icon="checkmark" busy={busy} onPress={() => { void save(); }} />}>
    <View style={styles.form}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Kapak fotoğrafı seç')} onPress={() => { void choose(); }} style={({ pressed }) => pressed && styles.pressed}>
        <GroupCover group={{ topic, cover: photo ?? group?.cover ?? null }} key={photo ?? topic} shade large style={styles.cover}>
          <View style={styles.coverRow}><Ionicons name="camera" size={19} color="#FFFFFF" /><Text style={styles.coverText}>{t('Kapak fotoğrafı seç')}</Text></View>
        </GroupCover>
      </Pressable>
      {group ? null : <>
        <GroupField label={t('Grubun adı')} value={name} onChangeText={(value) => { setName(value); setError(''); }} placeholder={t('Ankara Dağ Ekibi')} maxLength={40} />
        <View style={styles.box}>
          <Text style={styles.label}>{t('Konu')}</Text>
          <View style={styles.topics} accessibilityRole="radiogroup">
            {topicIds.map((id) => {
              const selected = id === topic;
              return <Pressable key={id} accessibilityRole="radio" accessibilityState={{ selected }} accessibilityLabel={t(groupTopics[id].label)} onPress={() => { haptics.selection(); setTopic(id); }}
                style={({ pressed }) => [styles.topic, selected && styles.topicOn, pressed && styles.pressed]}>
                <Image source={groupTopics[id].small} resizeMode="cover" fadeDuration={0} accessible={false} style={styles.topicArt} />
                <Text style={[styles.topicText, selected && styles.topicTextOn]} numberOfLines={2}>{t(groupTopics[id].label)}</Text>
              </Pressable>;
            })}
          </View>
        </View>
      </>}
      <GroupField label={t('Şehir (isteğe bağlı)')} value={city} onChangeText={setCity} placeholder="Ankara" maxLength={40} />
      <GroupField label={t('Grubu anlat')} value={about} onChangeText={setAbout} placeholder={t('Kimler katılsın, neler yapıyorsunuz?')} maxLength={300} multiline />
      <View style={styles.switchRow}>
        <View style={styles.flex}>
          <Text style={styles.switchTitle}>{t('Herkes katılabilsin')}</Text>
          <Text style={styles.switchText}>{open ? t('Paylaşımları herkes görür, isteyen hemen katılır.') : t('Paylaşımları yalnız üyeler görür, katılmak isteyeni sen onaylarsın.')}</Text>
        </View>
        <Switch accessibilityLabel={t('Herkes katılabilsin')} value={open} onValueChange={(value) => { haptics.selection(); setOpen(value); }} trackColor={{ true: travel.pine }} />
      </View>
      {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
    </View>
  </Sheet>;
}

const styles = StyleSheet.create({
  form: { gap: 17 },
  pressed: { opacity: 0.7 },
  flex: { flex: 1, minWidth: 0, gap: 2 },
  cover: { height: 170, borderRadius: 28, padding: 16 },
  coverRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  coverText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  box: { gap: 10 },
  label: { color: travel.ink, fontSize: 15, fontWeight: '700' },
  topics: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  topic: { flexBasis: '30%', flexGrow: 1, maxWidth: '48%', borderRadius: 18, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: travel.surface, borderWidth: 2, borderColor: travel.line },
  topicOn: { borderColor: travel.pine },
  topicArt: { width: '100%', height: 58 },
  topicText: { minHeight: 36, textAlign: 'center', textAlignVertical: 'center', color: travel.ink, fontSize: 13.5, lineHeight: 18, fontWeight: '700', paddingHorizontal: 6, paddingVertical: 8 },
  topicTextOn: { color: travel.pine },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 15, borderRadius: 22, borderCurve: 'continuous', ...liquid.quiet },
  switchTitle: { color: travel.ink, fontSize: 16, lineHeight: 21, fontWeight: '800' },
  switchText: { color: travel.muted, fontSize: 14, lineHeight: 19 },
  error: { color: '#B4232E', fontSize: 15, lineHeight: 20, fontWeight: '700' },
});
