import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, TextInput, View } from 'react-native';
import { Alert } from '../../services/appAlert';
import { Pressable } from '../Pressable';
import { profileInitials } from '../../context/DiscoveryContext';
import { useSocial } from '../../context/SocialContext';
import { haptics } from '../../services/haptics';
import type { Relation, SocialPerson } from '../../services/social/api';
import { SignInPrompt } from '../account/SignInPrompt';
import { Scene } from '../Scene';
import { Sheet } from '../Sheet';
import { useKeepMounted } from '../useKeepMounted';
import { TravelMaterial, travel } from '../TravelUI';
import { liquid } from '../liquid';

import { t, tx, tSplit } from '../../i18n';
import { PersonName } from '../PlusBadge';
import { JellyGlyph } from '../JellyIcon';
/*
 * ARKADAŞLAR (8 Aralık 2026): kişi arama (ad ya da @kullanıcıadı), gelen istekler, arkadaşlar, gönderilen istekler.
 * Profil ekranındaki "Arkadaşlar" kartından ve Akış'taki kişi düğmesinden açılır. Sunucu yoksa açıklama gösterir.
 */
export function PeopleSheet({ visible, onClose, onDismiss, startWithSearch, onChat }: {
  visible: boolean; onClose: () => void; onDismiss?: () => void; startWithSearch?: boolean; onChat?: (person: SocialPerson) => void;
}) {
  const social = useSocial();
  const [query, setQuery] = useState('');
  const { results, searching, failed } = usePeopleSearch(query);

  useEffect(() => {
    if (visible) void social.refreshFriends();
    else setQuery('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const searchingNow = query.trim().length >= 2;
  return <Sheet title={t('Arkadaşlar')} visible={visible} onClose={onClose} onDismiss={onDismiss} appearance="minimal">
    {!social.enabled ? <Notice icon="cloud-offline-outline" title={t('Topluluk henüz açılmadı')} detail={t('Arkadaş ekleme ve ortak akış, Orvian sunucusu açılınca çalışır.')} />
      : social.status === 'guest' ? <SignInPrompt bare icon="people-outline" title={t('Arkadaşlarını bul')} detail={t('Arkadaş eklemek ve birlikte gezi planlamak için hesabınla giriş yap.')} />
      : social.status === 'connecting' ? <View style={styles.center}><ActivityIndicator color={travel.pine} /><Text style={styles.muted}>{t('Bağlanıyor…')}</Text></View>
        : social.status === 'error' ? <Notice icon="wifi-outline" title={t('Bağlanılamadı')} detail={social.error ?? t('İnternet bağlantını kontrol et.')} action={[t('Tekrar dene'), social.connect]} />
          : <View style={styles.section}>
            {social.me ? <Text style={styles.me}>{tSplit('Senin kullanıcı adın {handle}', 'handle')[0]}<Text style={styles.handle}>@{social.me.handle}</Text>{tSplit('Senin kullanıcı adın {handle}', 'handle')[1]}</Text> : null}
            <View style={styles.searchBar}>
              <TravelMaterial radius={22} />
              <Ionicons name="search-outline" size={19} color={travel.pine} />
              <TextInput accessibilityLabel={t('Kişi ara')} placeholder={t('Ad ya da @kullanıcıadı')} placeholderTextColor={travel.faint}
                value={query} onChangeText={setQuery} autoFocus={startWithSearch} autoCapitalize="none" autoCorrect={false}
                returnKeyType="search" style={styles.input} />
              {searching ? <ActivityIndicator color={travel.pine} style={styles.spinner} /> : query ? <Pressable accessibilityRole="button" accessibilityLabel={t('Aramayı temizle')}
                onPress={() => setQuery('')} hitSlop={10} style={styles.clear}><Ionicons name="close-circle" size={19} color={travel.faint} /></Pressable> : null}
            </View>

            {searchingNow ? <Group title={results.length ? t('Sonuçlar') : undefined}>
              {failed ? <Text style={styles.empty}>{tx(failed)}</Text>
                : !results.length && !searching ? <Text style={styles.empty}>{t('“{query}” ile kimse bulunamadı.', { query: query.trim() })}</Text>
                  : results.map((person, index) => <PersonRow key={person.id} person={person} divider={index > 0} onChat={onChat} />)}
            </Group> : <>
              {social.incoming.length ? <Group title={t('İstekler') + ' · ' + social.incoming.length}>
                {social.incoming.map((person, index) => <PersonRow key={person.id} person={person} divider={index > 0} />)}
              </Group> : null}
              <Group title={social.friends.length ? t('Arkadaşların') + ' · ' + social.friends.length : undefined}>
                {social.friends.length ? social.friends.map((person, index) => <PersonRow key={person.id} person={person} divider={index > 0} onChat={onChat} />)
                  : <View style={styles.emptyBlock}>
                    <Scene of="diger" />
                    <Text style={styles.emptyTitle}>{t('Henüz arkadaşın yok')}</Text>
                    <Text style={styles.muted}>{t('Yukarıdan adını yazarak arkadaşlarını bul. Arkadaşların, yalnız arkadaşlara açık paylaşımlarını görür.')}</Text>
                  </View>}
              </Group>
              {social.outgoing.length ? <Group title={t('Gönderdiğin istekler')}>
                {social.outgoing.map((person, index) => <PersonRow key={person.id} person={person} divider={index > 0} />)}
              </Group> : null}
            </>}
          </View>}
  </Sheet>;
}

/** Yazarken 300 ms bekleyip kişi ara; eski istek iptal. En az 2 harf. */
export function usePeopleSearch(query: string) {
  const { search } = useSocial();
  const [results, setResults] = useState<SocialPerson[]>([]);
  const [searching, setSearching] = useState(false);
  const [failed, setFailed] = useState<string>();
  useEffect(() => {
    const text = query.trim();
    if (text.length < 2) { setResults([]); setSearching(false); setFailed(undefined); return undefined; }
    const controller = new AbortController();
    setSearching(true);
    const timer = setTimeout(() => {
      search(text, controller.signal)
        .then((found) => { if (!controller.signal.aborted) { setResults(found); setFailed(undefined); } })
        .catch((problem: unknown) => { if (!controller.signal.aborted) setFailed(problem instanceof Error ? problem.message : t('Arama yapılamadı')); })
        .finally(() => { if (!controller.signal.aborted) setSearching(false); });
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, search]);
  return { results, searching, failed };
}

/** Akış aramasında "Kişiler" bölümü: yazılan ada uyan kullanıcılar, yanlarında Ekle düğmesi. Sonuç yoksa hiçbir şey çizmez. */
export function PeopleSearchResults({ query }: { query: string }) {
  const social = useSocial();
  const { results, searching } = usePeopleSearch(social.status === 'ready' ? query : '');
  if (!results.length && !searching) return null;
  return <Group title={t('Kişiler')}>
    {searching && !results.length ? <ActivityIndicator color={travel.pine} style={styles.inlineSpinner} />
      : results.slice(0, 5).map((person, index) => <PersonRow key={person.id} person={person} divider={index > 0} />)}
  </Group>;
}

export function PersonAvatar({ name, avatar, size = 44 }: { name: string; avatar: string | null | undefined; size?: number }) {
  const [failed, setFailed] = useState(false);
  const shape = { width: size, height: size, borderRadius: size / 2 };
  if (avatar && !failed) return <Image source={{ uri: avatar }} onError={() => setFailed(true)} style={[styles.avatar, shape]} accessibilityIgnoresInvertColors />;
  return <View style={[styles.avatar, styles.initials, shape]}><Text style={[styles.initialsText, { fontSize: size * 0.36 }]}>{profileInitials(name)}</Text></View>;
}

const relationButton: Record<Relation, { label: string; icon: 'person-add' | 'checkmark' | 'time-outline' | 'checkmark-done' | 'person'; primary: boolean } | null> = {
  none: { label: 'Ekle', icon: 'person-add', primary: true },
  incoming: { label: 'Kabul et', icon: 'checkmark', primary: true },
  outgoing: { label: 'İstek gitti', icon: 'time-outline', primary: false },
  friend: { label: 'Arkadaş', icon: 'checkmark-done', primary: false },
  self: null,
};

/** Kişi satırı: avatar, ad, @kullanıcıadı ve ilişkiye göre tek düğme (Ekle / Kabul et / İstek gitti / Arkadaş). */
export function PersonRow({ person, divider, onChat }: { person: SocialPerson; divider?: boolean; onChat?: (person: SocialPerson) => void }) {
  const social = useSocial();
  const relation = social.relationOf(person.id) === 'none' && person.relation ? person.relation : social.relationOf(person.id);
  const [busy, setBusy] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileMounted = useKeepMounted(profileOpen);
  const Profile = profileMounted
    ? (require('./PersonProfileSheet') as typeof import('./PersonProfileSheet')).PersonProfileSheet : undefined;
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);
  const button = relationButton[relation];

  async function run(action: 'add' | 'remove') {
    setBusy(true);
    try {
      await social.setFriend(person, action);
      if (action === 'add') haptics.success(); else haptics.selection();
    } catch (problem) {
      Alert.alert(t('Olmadı'), problem instanceof Error ? tx(problem.message) : t('Tekrar dene.'));
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  function press() {
    if (relation === 'none' || relation === 'incoming') { void run('add'); return; }
    const title = relation === 'friend' ? t('{name} arkadaşlıktan çıkarılsın mı?', { name: person.name }) : t('İstek geri çekilsin mi?');
    Alert.alert(title, undefined, [
      { text: t('Vazgeç'), style: 'cancel' },
      { text: relation === 'friend' ? t('Çıkar') : t('Geri çek'), style: 'destructive', onPress: () => { void run('remove'); } },
    ]);
  }

  function more() {
    Alert.alert(person.name, '@' + person.handle, [
      ...(relation === 'incoming' ? [{ text: t('İsteği reddet'), onPress: () => { void run('remove'); } }] : []),
      ...(relation === 'friend' && onChat ? [{ text: t('Arkadaşlıktan çıkar'), onPress: press }] : []),
      { text: t('Şikâyet et'), onPress: () => { void social.report('user:' + person.id, 'kişi').then(() => Alert.alert(t('Teşekkürler'), t('Şikâyetin incelenecek.'))).catch(() => undefined); } },
      { text: t('Engelle'), style: 'destructive', onPress: () => {
        Alert.alert(t('{name} engellensin mi?', { name: person.name }), t('Birbirinizin paylaşımlarını görmezsiniz ve arkadaşlığınız biter.'), [
          { text: t('Vazgeç'), style: 'cancel' },
          { text: t('Engelle'), style: 'destructive', onPress: () => { void social.block(person.id).then(() => haptics.success()).catch(() => undefined); } },
        ]);
      } },
      { text: t('Kapat'), style: 'cancel' },
    ]);
  }

  // Dokununca kişinin profili açılır; basılı tutunca eski seçenekler (reddet / şikâyet / engelle).
  return <View style={[styles.row, divider && styles.divider]}>
    <Pressable accessibilityRole="button" accessibilityLabel={t('{name} profilini aç', { name: person.name })} onPress={() => { haptics.selection(); setProfileOpen(true); }}>
      <PersonAvatar name={person.name} avatar={person.avatar} />
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={t('{name} profilini aç', { name: person.name })} accessibilityHint={t('Seçenekler için basılı tut')}
      onPress={() => { haptics.selection(); setProfileOpen(true); }} onLongPress={more} style={styles.copy}>
      <PersonName style={styles.name} name={person.name} plus={person.plus} biz={person.biz} mark={person.mark} />
      <Text style={styles.muted} numberOfLines={1}>@{person.handle}{relation === 'incoming' ? ' · ' + t('seni eklemek istiyor') : ''}</Text>
    </Pressable>
    {onChat && relation === 'friend' ? <Pressable accessibilityRole="button" accessibilityLabel={t('{name} ile mesajlaş', { name: person.name })}
      onPress={() => onChat(person)} onLongPress={press}
      style={({ pressed }) => [styles.action, styles.actionQuiet, { minWidth: 44, minHeight: 44 }, pressed && styles.pressed]}>
      <Ionicons name="chatbubble-outline" size={19} color={travel.pine} />
    </Pressable> : button ? <Pressable accessibilityRole="button" accessibilityLabel={person.name + ', ' + t(button.label)} disabled={busy} onPress={press}
      style={({ pressed }) => [styles.action, button.primary ? styles.actionPrimary : styles.actionQuiet, pressed && styles.pressed]}>
      {busy ? <ActivityIndicator size="small" color={button.primary ? travel.inverse : travel.pine} />
        : <Ionicons name={button.icon} size={15} color={button.primary ? travel.inverse : travel.pine} />}
      <Text style={[styles.actionText, !button.primary && styles.actionTextQuiet]}>{tx(button.label)}</Text>
    </Pressable> : null}
    {Profile ? <Profile person={profileOpen ? person : null} onClose={() => setProfileOpen(false)} /> : null}
  </View>;
}

function Group({ title, children }: { title?: string; children: React.ReactNode }) {
  return <View style={styles.groupWrap}>
    {title ? <Text style={styles.groupTitle}>{tx(title)}</Text> : null}
    <View style={styles.group}><TravelMaterial radius={23} />{children}</View>
  </View>;
}

function Notice({ icon, title, detail, action }: { icon: 'cloud-offline-outline' | 'wifi-outline'; title: string; detail: string; action?: [string, () => void] }) {
  return <View style={styles.emptyBlock}>
    <JellyGlyph name={icon} size={28} color={travel.pine} />
    <Text style={styles.emptyTitle}>{tx(title)}</Text>
    <Text style={styles.muted}>{tx(detail)}</Text>
    {action ? <Pressable accessibilityRole="button" onPress={action[1]} style={[styles.action, styles.actionPrimary, styles.noticeAction]}>
      <Text style={styles.actionText}>{tx(action[0])}</Text>
    </Pressable> : null}
  </View>;
}

const styles = StyleSheet.create({
  section: { gap: 14 },
  center: { alignItems: 'center', gap: 8, paddingVertical: 30 },
  me: { color: travel.muted, fontSize: 13 },
  handle: { color: travel.pine, fontWeight: '700' },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingLeft: 13, minHeight: 48, borderRadius: 22 },
  input: { flex: 1, minWidth: 0, minHeight: 46, fontSize: 16, color: travel.ink },
  spinner: { marginRight: 12 },
  clear: { paddingHorizontal: 12, minHeight: 44, justifyContent: 'center' },
  groupWrap: { gap: 6 },
  groupTitle: { fontSize: 13, fontWeight: '700', color: travel.muted, marginLeft: 4 },
  group: { borderRadius: 23, borderCurve: 'continuous', paddingHorizontal: 12 },
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 9 },
  divider: { borderTopColor: travel.line, borderTopWidth: StyleSheet.hairlineWidth },
  avatar: { backgroundColor: travel.mint },
  initials: { alignItems: 'center', justifyContent: 'center' },
  initialsText: { color: travel.pine, fontWeight: '800' },
  copy: { flex: 1, minWidth: 0, gap: 1, minHeight: 44, justifyContent: 'center' },
  name: { color: travel.ink, fontSize: 15, fontWeight: '700' },
  muted: { color: travel.muted, fontSize: 13, lineHeight: 18, textAlign: 'left' },
  action: { minHeight: 36, minWidth: 44, paddingHorizontal: 12, borderRadius: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  actionPrimary: { ...liquid.primary },
  actionQuiet: { ...liquid.quiet },
  actionText: { color: travel.inverse, fontSize: 13, fontWeight: '700' },
  actionTextQuiet: { color: travel.pine },
  pressed: { opacity: 0.7 },
  empty: { color: travel.muted, paddingVertical: 16, textAlign: 'center' },
  emptyBlock: { alignItems: 'center', gap: 6, paddingVertical: 22, paddingHorizontal: 10 },
  emptyTitle: { color: travel.ink, fontSize: 16, fontWeight: '800' },
  noticeAction: { marginTop: 8, minHeight: 44, paddingHorizontal: 20 },
  inlineSpinner: { paddingVertical: 14 },
});
