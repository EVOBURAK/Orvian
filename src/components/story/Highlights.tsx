import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Keyboard, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { t, tn, tx } from '../../i18n';
import { shortDate } from '../../i18n/dates';
import { Alert } from '../../services/appAlert';
import { haptics } from '../../services/haptics';
import { highlightsOf, onHighlightsChange, removeHighlight, saveHighlight, storyArchive } from '../../services/social/stories';
import type { Highlight, Story, StoryAuthor, StoryPerson } from '../../services/social/stories';
import { Pressable } from '../Pressable';
import { Sheet } from '../Sheet';
import { TravelButton, travel } from '../TravelUI';
import { StoryViewer } from './StoryViewer';

/*
 * ÖNE ÇIKANLAR (30 Aralık 2026): 24 saatlik hikâyelerin profilde kalan albümleri. Sunucu bilmiyorsa ya da
 * başkasının albümü yoksa satır hiç görünmez.
 */
const FACE = 68;
const problemText = (problem: unknown) => problem instanceof Error ? tx(problem.message) : t('Tekrar dene.');

export function HighlightsRow({ author, own = false, onMap }: { author: StoryAuthor; own?: boolean; onMap?: (place: { name: string; latitude: number; longitude: number }) => void }) {
  const [albums, setAlbums] = useState<Highlight[]>();
  const [open, setOpen] = useState<number>();
  const [editing, setEditing] = useState<Highlight | 'new'>();
  const { id } = author;
  const load = useCallback((signal?: AbortSignal) => highlightsOf(id, signal).then((rows) => { if (!signal?.aborted) setAlbums(rows); }).catch(() => undefined), [id]);
  useEffect(() => {
    const controller = new AbortController();
    setAlbums(undefined);
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);
  useEffect(() => own ? onHighlightsChange(() => { void load(); }) : undefined, [load, own]);
  if (!albums || (!own && !albums.length)) return null;
  const people = albums.map((album): StoryPerson => ({ author, friend: false, own, stories: album.stories, album: { id: album.id, title: album.title } }));
  return <View style={styles.block}>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.row}>
      {own ? <Pressable accessibilityRole="button" accessibilityLabel={t('Yeni öne çıkan')} onPress={() => { haptics.selection(); setEditing('new'); }} style={({ pressed }) => [styles.tile, pressed && styles.pressed]}>
        <View style={[styles.ring, styles.add]}><Ionicons name="add" size={30} color={travel.pine} /></View>
        <Text style={styles.label} numberOfLines={1}>{t('Yeni')}</Text>
      </Pressable> : null}
      {albums.map((album, index) => <Pressable key={album.id} accessibilityRole="button" accessibilityLabel={album.title + ', ' + tn('{n} hikâye', album.stories.length)}
        onPress={() => { haptics.selection(); setOpen(index); }} onLongPress={own ? () => { haptics.medium(); setEditing(album); } : undefined} style={({ pressed }) => [styles.tile, pressed && styles.pressed]}>
        <View style={styles.ring}>{album.stories[0]?.photo ? <Image source={{ uri: album.stories[0].photo }} style={styles.cover} resizeMode="cover" accessible={false} /> : <Ionicons name="images-outline" size={26} color={travel.muted} />}</View>
        <Text style={styles.label} numberOfLines={1}>{album.title}</Text>
      </Pressable>)}
    </ScrollView>
    {open !== undefined && people[open] ? <StoryViewer people={people} start={open} now={Date.now()} onClose={() => setOpen(undefined)} onMap={onMap}
      onEditAlbum={own ? (album) => setEditing(albums.find((item) => item.id === album.id)) : undefined} /> : null}
    {editing ? <HighlightEditor album={editing === 'new' ? undefined : editing} onClose={() => setEditing(undefined)} onSaved={() => setEditing(undefined)} /> : null}
  </View>;
}

/** Albüm kur ya da düzenle: ad ve arşivdeki hikâyelerden seçim. `story` verilirse o hikâye seçili gelir, var olan albümlere tek dokunuşla eklenir. */
export function HighlightEditor({ album, story, onClose, onSaved }: { album?: Highlight; story?: Story; onClose: () => void; onSaved: () => void }) {
  const { width } = useWindowDimensions();
  const [title, setTitle] = useState(album?.title ?? '');
  const [picked, setPicked] = useState<readonly string[]>(() => album?.stories.map(({ id }) => id) ?? (story ? [story.id] : []));
  const [archive, setArchive] = useState<Story[]>();
  const [albums, setAlbums] = useState<Highlight[]>([]);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback((signal?: AbortSignal) => {
    setFailed(false);
    storyArchive(signal).then((rows) => { if (!signal?.aborted) setArchive(rows); }).catch(() => { if (!signal?.aborted) setFailed(true); });
  }, []);
  useEffect(() => { const controller = new AbortController(); load(controller.signal); return () => controller.abort(); }, [load]);
  const owner = story ? 'me' : undefined;
  useEffect(() => {
    if (!owner) return undefined;
    const controller = new AbortController();
    highlightsOf('', controller.signal).then(setAlbums).catch(() => undefined);
    return () => controller.abort();
  }, [owner]);
  // Albümdeki eski hikâyeler arşivin ilk sayfasında olmayabilir: yine de listede dururlar.
  const known = new Set(archive?.map(({ id }) => id));
  const stories = [...(archive ?? []), ...(album?.stories.filter(({ id }) => !known.has(id)) ?? [])];
  const cell = Math.floor((Math.min(width, 700) - 36 - 16) / 3);

  async function save(name: string, ids: readonly string[], id?: string) {
    if (busy) return;
    Keyboard.dismiss();
    setBusy(true);
    try { await saveHighlight(name, [...ids], id); haptics.success(); onSaved(); } catch (problem) { Alert.alert(t('Kaydedilemedi'), problemText(problem)); setBusy(false); }
  }
  function remove() {
    if (!album) return;
    Alert.alert(t('Öne çıkan silinsin mi?'), t('Hikâyelerin arşivinde kalır.'), [{ text: t('Vazgeç'), style: 'cancel' }, { text: t('Sil'), style: 'destructive', onPress: () => {
      setBusy(true);
      removeHighlight(album.id).then(onSaved).catch((problem) => { Alert.alert(t('Silinemedi'), problemText(problem)); setBusy(false); });
    } }]);
  }
  return <Sheet appearance="minimal" visible avoidKeyboard title={album ? t('Öne çıkanı düzenle') : t('Öne çıkanlara ekle')} onClose={onClose}
    footer={<TravelButton title={album ? t('Kaydet') : t('Öne çıkan oluştur')} disabled={busy || !title.trim() || !picked.length} onPress={() => { void save(title.trim(), picked, album?.id); }} />}>
    <View style={styles.sheet}>
      {albums.length ? <>
        <Text style={styles.heading}>{t('Var olana ekle')}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.row} keyboardShouldPersistTaps="handled">
          {albums.map((item) => <Pressable key={item.id} accessibilityRole="button" disabled={busy} onPress={() => { void save(item.title, [...item.stories.map(({ id }) => id), ...picked], item.id); }} style={({ pressed }) => [styles.tile, pressed && styles.pressed]}>
            <View style={styles.ring}>{item.stories[0]?.photo ? <Image source={{ uri: item.stories[0].photo }} style={styles.cover} accessible={false} /> : null}</View>
            <Text style={styles.label} numberOfLines={1}>{item.title}</Text>
          </Pressable>)}
        </ScrollView>
        <Text style={styles.heading}>{t('Yeni öne çıkan')}</Text>
      </> : null}
      <View style={styles.field}><TextInput value={title} onChangeText={setTitle} maxLength={24} placeholder={t('Adı, örneğin Kapadokya')} placeholderTextColor={travel.muted} accessibilityLabel={t('Öne çıkanın adı')} style={styles.input} /></View>
      <Text style={styles.heading}>{t('Hikâyelerin')}{picked.length ? ' · ' + tn('{n} seçili', picked.length) : ''}</Text>
      {failed ? <TravelButton secondary title={t('Yüklenemedi, tekrar dene')} onPress={() => load()} />
        : !archive ? <ActivityIndicator color={travel.pine} style={styles.wait} />
          : !stories.length ? <Text style={styles.note}>{t('Paylaştığın hikâyeler burada birikir. İlk hikâyeni Akış’tan paylaşabilirsin.')}</Text>
            : <View style={styles.grid}>{stories.map((item) => {
              const on = picked.includes(item.id);
              return <Pressable key={item.id} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={(item.location ? item.location + ', ' : '') + shortDate(new Date(item.createdAt))}
                onPress={() => { haptics.selection(); setPicked((current) => on ? current.filter((id) => id !== item.id) : [...current, item.id]); }} style={{ width: cell, height: Math.round(cell * 1.6) }}>
                {item.photo ? <Image source={{ uri: item.photo }} style={[styles.shot, on && styles.shotOn]} resizeMode="cover" accessible={false} /> : null}
                <View style={styles.date}><Text style={styles.dateText}>{shortDate(new Date(item.createdAt))}</Text></View>
                <View style={[styles.check, on && styles.checkOn]}>{on ? <Ionicons name="checkmark" size={16} color="#FFFFFF" /> : null}</View>
              </Pressable>;
            })}</View>}
      {album ? <Pressable accessibilityRole="button" disabled={busy} onPress={remove} style={({ pressed }) => [styles.remove, pressed && styles.pressed]}><Text style={styles.removeText}>{t('Öne çıkanı sil')}</Text></Pressable> : null}
    </View>
  </Sheet>;
}

const styles = StyleSheet.create({
  block: { marginTop: 16 },
  bleed: { marginHorizontal: -18 },
  row: { paddingHorizontal: 18, gap: 14 },
  tile: { width: FACE + 8, alignItems: 'center', gap: 6 },
  ring: { width: FACE + 8, height: FACE + 8, borderRadius: FACE / 2 + 4, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: '#C9C2D6' },
  add: { borderStyle: 'dashed', borderColor: travel.pine },
  cover: { width: FACE, height: FACE, borderRadius: FACE / 2 },
  label: { alignSelf: 'stretch', color: travel.ink, fontSize: 13, lineHeight: 17, fontWeight: '600', textAlign: 'center' },
  sheet: { gap: 14, paddingBottom: 12 },
  heading: { color: travel.ink, fontSize: 18, lineHeight: 24, fontWeight: '800', letterSpacing: -0.3 },
  field: { minHeight: 54, justifyContent: 'center', borderRadius: 20, borderCurve: 'continuous', backgroundColor: travel.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  input: { minHeight: 54, paddingHorizontal: 17, color: travel.ink, fontSize: 17 },
  wait: { paddingVertical: 40 },
  note: { color: travel.muted, fontSize: 16, lineHeight: 23, paddingVertical: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  shot: { width: '100%', height: '100%', borderRadius: 14 },
  shotOn: { opacity: 0.72 },
  date: { position: 'absolute', start: 7, bottom: 7, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, backgroundColor: '#FFFFFFEB' },
  dateText: { color: travel.ink, fontSize: 12, lineHeight: 16, fontWeight: '700' },
  check: { position: 'absolute', top: 7, end: 7, width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#FFFFFF', backgroundColor: '#00000038' },
  checkOn: { backgroundColor: travel.pine },
  remove: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  removeText: { color: '#C4384F', fontSize: 16, fontWeight: '700' },
  pressed: { opacity: 0.64 },
});
