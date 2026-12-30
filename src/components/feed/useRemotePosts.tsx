import { useCallback, useMemo } from 'react';
import { useDiscovery } from '../../context/DiscoveryContext';
import { useSocial } from '../../context/SocialContext';
import type { Place } from '../../data/places';
import { t, tx } from '../../i18n';
import { ageLabel } from '../../services/age';
import { Alert } from '../../services/appAlert';
import type { AlertButton } from '../../services/appAlert';
import { haptics } from '../../services/haptics';
import type { RemotePost, SocialPerson } from '../../services/social/api';
import { groupName, removeGroupPost } from '../../services/social/groups';
import type { useRemoteFeed } from '../../services/social/useRemoteFeed';
import { useOwnFace } from '../business/useOwnFace';
import { FeedCard } from './FeedCard';
import { remoteToPost, sharePost } from './postTools';

/* Sunucudaki paylaşımların kartı ve seçenekleri: Akış, grup sayfası ve kişi profili aynı kartı kullanır. */
type Feed = Pick<ReturnType<typeof useRemoteFeed>, 'toggleLike' | 'remove' | 'hide'>;
const problemText = (problem: unknown) => problem instanceof Error ? tx(problem.message) : t('Tekrar dene.');

export function useRemoteCard({ toggleLike, now, onComments, onMenu, onPerson, onGroup, onPhoto, onPlace }: Pick<Feed, 'toggleLike'> & {
  now: number; onComments: (post: RemotePost) => void; onMenu: (post: RemotePost) => void; onPhoto: (post: RemotePost) => void;
  onPerson?: (person: SocialPerson) => void;
  /** Verilmezse grubun adı kartta yazmaz (grubun kendi sayfası). */
  onGroup?: (group: { id: string; name: string }) => void; onPlace?: (place: Place) => void;
}) {
  const { profileName, savedPostIds, toggleSavedPost } = useDiscovery();
  const profilePhotoUri = useOwnFace();
  const { me, relationOf, setFriend } = useSocial();
  const saved = useMemo(() => new Set(savedPostIds), [savedPostIds]);
  return useCallback((shared: RemotePost, place?: Place) => {
    const post = remoteToPost(shared), own = shared.author.id === me?.id;
    const person: SocialPerson = { ...shared.author, bio: null };
    const relation = own || !onPerson ? 'self' : relationOf(shared.author.id);
    return <FeedCard author={own ? profileName || shared.author.name : shared.author.name} plus={own ? me?.plus : shared.author.plus} biz={own ? me?.biz : shared.author.biz} mark={own ? me?.mark : shared.author.mark}
      avatar={own ? profilePhotoUri ?? shared.author.avatar : shared.author.avatar} time={ageLabel(shared.createdAt, now)}
      note={shared.visibility === 'friends' ? t('Arkadaşlar') : undefined} group={shared.group && onGroup ? groupName(shared.group) : undefined}
      location={shared.location ?? undefined} title={shared.title ?? undefined} body={shared.text}
      photo={shared.photo ? { source: { uri: shared.photo }, label: shared.title ?? undefined } : undefined} photoAspectRatio={shared.aspect ?? undefined}
      liked={shared.liked} likeCount={shared.likes} commentCount={shared.comments} saved={saved.has(post.id)}
      // Arkadaş değilsek: Ekle → İstek gitti (dokununca geri çek); o istek attıysa Kabul et.
      friend={relation === 'friend' || relation === 'self' ? undefined : {
        label: relation === 'outgoing' ? t('İstek gitti') : relation === 'incoming' ? t('Kabul et') : t('Ekle'), done: relation === 'outgoing',
        toggle: () => {
          haptics.selection();
          void setFriend(person, relation === 'outgoing' ? 'remove' : 'add').catch((problem: unknown) => Alert.alert(t('Olmadı'), problemText(problem)));
        } }}
      onLike={() => { haptics.light(); void toggleLike(shared); }} onSave={() => { haptics.light(); toggleSavedPost(post.id); }}
      onShare={() => { void sharePost(post, place, shared); }} onComment={() => { haptics.selection(); onComments(shared); }} onMore={() => onMenu(shared)}
      onAuthor={own || !onPerson ? undefined : () => { haptics.selection(); onPerson(person); }}
      onGroup={shared.group && onGroup ? () => { haptics.selection(); onGroup(shared.group!); } : undefined}
      onPlace={place && onPlace ? () => { haptics.light(); onPlace(place); } : undefined} onPhoto={() => onPhoto(shared)} />;
  }, [me, now, onComments, onGroup, onMenu, onPerson, onPhoto, onPlace, profileName, profilePhotoUri, relationOf, saved, setFriend, toggleLike, toggleSavedPost]);
}

/** Gönderinin "…" düğmesi: kendininkini sil; başkasınınkini şikâyet et, kişiyi engelle, yöneticiysen gruptan çıkar. */
export function useRemoteMenu({ remove, hide }: Pick<Feed, 'remove' | 'hide'>) {
  const { me, report, block } = useSocial();
  return useCallback((shared: RemotePost, { extra = [], manages, onRemoved }: { extra?: AlertButton[]; manages?: boolean; onRemoved?: () => void } = {}) => {
    const cancel: AlertButton = { text: t('Vazgeç'), style: 'cancel' };
    const { author, group } = shared;
    const send = (reason: string) => {
      report('post:' + shared.id, reason).then(() => {
        hide((item) => item.id === shared.id);
        Alert.alert(t('Teşekkürler'), t('Paylaşım incelenecek ve senden gizlendi.'));
      }).catch(() => Alert.alert(t('Gönderilemedi'), t('Tekrar dene.')));
    };
    const buttons = [...extra];
    if (author.id === me?.id) buttons.push({ text: t('Paylaşımı sil'), style: 'destructive', onPress: () => Alert.alert(t('Paylaşım silinsin mi?'), t('Paylaşım herkesten ve bu cihazdan kaldırılır.'), [cancel, { text: t('Sil'), style: 'destructive', onPress: () => {
      remove(shared).then(() => { haptics.success(); onRemoved?.(); }).catch(() => Alert.alert(t('Sunucudan silinemedi'), t('İnternet bağlantını kontrol edip tekrar dene.')));
    } }]) });
    else {
      if (manages && group) buttons.push({ text: t('Gruptan çıkar'), onPress: () => {
        removeGroupPost(group.id, shared.id).then(() => { haptics.success(); hide((item) => item.id === shared.id); }).catch((problem: unknown) => Alert.alert(t('Olmadı'), problemText(problem)));
      } });
      buttons.push({ text: t('Şikâyet et'), onPress: () => Alert.alert(t('Neden şikâyet ediyorsun?'), undefined, [
        { text: t('Uygunsuz içerik'), onPress: () => send('uygunsuz') }, { text: t('Spam ya da reklam'), onPress: () => send('spam') },
        { text: t('Yanlış ya da tehlikeli bilgi'), onPress: () => send('yanlış') }, cancel]) });
      buttons.push({ text: t('{name} kişisini engelle', { name: author.name }), style: 'destructive', onPress: () => Alert.alert(t('{name} engellensin mi?', { name: author.name }), t('Birbirinizin paylaşımlarını görmezsiniz ve arkadaşlığınız biter.'), [cancel, { text: t('Engelle'), style: 'destructive', onPress: () => {
        block(author.id).then(() => { hide((item) => item.author.id === author.id); haptics.success(); }).catch(() => Alert.alert(t('Engellenemedi'), t('Tekrar dene.')));
      } }]) });
    }
    Alert.alert(shared.title || t('Gönderi seçenekleri'), undefined, [...buttons, cancel]);
  }, [block, hide, me?.id, remove, report]);
}
