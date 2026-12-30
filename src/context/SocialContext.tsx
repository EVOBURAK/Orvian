import { currentLanguage, t, tx } from '../i18n';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { Platform } from 'react-native';
import { useAppForeground } from '../services/appForeground';
import { googleIdToken } from '../services/googleSignIn';
import { forgetBusiness } from '../services/social/accounts';
import { api, apiEnabled, ApiError, setApiToken, uploadPhoto } from '../services/social/api';
import type { Relation, SocialPerson, SocialUser } from '../services/social/api';
import { fetchNotifications } from '../services/social/notifications';
import type { RemoteNotification } from '../services/social/notifications';
import {
  configureNotifications, expoPushToken, loadPushPreference, onNotificationReceived, onPushPreference,
  pushAvailable, pushPermission, requestPushPermission, setPushPreference,
} from '../services/pushNotifications';
import { loadNotificationTopics, mutedServerTopics, onNotificationTopics } from '../services/smartNotifications';
import { socialStoreKey, takePendingAppleToken } from '../services/social/session';
import type { SocialSession } from '../services/social/session';
import type { PushPermission, PushPreference } from '../services/pushNotifications';
import { useAuth } from './AuthContext';
import { forgetConversations } from '../services/forgetConversations';
import { useDiscovery } from './DiscoveryContext';

/*
 * TOPLULUK HESABI (8 Aralık 2026): uygulamadaki hesap (Apple / e-posta, cihazda) sunucuda bir profile bağlanır.
 * İlk açılışta profil adıyla kendiliğinden açılır; erişim anahtarı Keychain'de (expo-secure-store), hesap başına.
 * Profil adı ve fotoğrafı uygulamada değişince sunucuya da yazılır. Arkadaşlar, gelen/giden istekler burada tutulur.
 * Sunucu tanımlı değilse (EXPO_PUBLIC_ORVIAN_API_URL) her şey kapalı kalır: `enabled: false`.
 * Google'a bağlı hesaplarda profil, sunucuda Google kimliğine de bağlanır (POST /v1/auth/google, ID token sunucuda
 * Google'ın anahtarlarıyla doğrulanır): uygulama silinip kurulsa ya da başka cihazda Google ile girilse aynı profil döner.
 */
type Stored = SocialSession;
type GoogleAuth = { user: SocialUser; token?: string; restored?: boolean };
/** 'guest': üye olmadan kullanım. Topluluk bölümleri giriş kartı gösterir (`components/account/SignInPrompt`). */
type Status = 'off' | 'guest' | 'connecting' | 'ready' | 'error';
type FriendLists = { friends: SocialPerson[]; incoming: SocialPerson[]; outgoing: SocialPerson[] };

type Social = FriendLists & {
  enabled: boolean;
  status: Status;
  me?: SocialUser;
  error?: string;
  chooseHandle: (handle:string)=>Promise<void>;
  /** Orvian Plus üyeliği değişti: kendi rozetin. */
  markPlus: (plus: boolean) => void;
  /** Bağlantıyı yeniden dener; misafirde giriş ekranını açar. */
  connect: () => void;
  refreshFriends: () => Promise<void>;
  search: (query: string, signal?: AbortSignal) => Promise<SocialPerson[]>;
  relationOf: (userId: string) => Relation;
  /** add: istek gönder / gelen isteği kabul et. remove: arkadaşlıktan çıkar, isteği geri çek ya da reddet. */
  setFriend: (user: SocialPerson, action: 'add' | 'remove') => Promise<Relation>;
  block: (userId: string) => Promise<void>;
  /** `note`: yalnız yapay zekâ yanıtında, incelenecek soru ve yanıt. */
  report: (target: string, reason: string, note?: string) => Promise<void>;
  /** Sunucudaki profili ve bütün paylaşımları sil (uygulama hesabı silinirken). */
  deleteRemote: () => Promise<void>;
  /** Bildirimler: en yeni önce. `unread`: son açılıştan beri gelenler. `fresh`: az önce gelen (üst afiş için). */
  notifications: RemoteNotification[];
  unread: number;
  fresh?: RemoteNotification;
  dismissFresh: () => void;
  notificationsOpen: boolean;
  openNotifications: () => void;
  closeNotifications: () => void;
  refreshNotifications: () => Promise<void>;
  /** Push bildirimleri (kilit ekranı). `available`: yerel modül var (yeni derleme). */
  push: PushState;
  /** İzni ister, anahtarı sunucuya kaydeder. İzin kalıcı reddedildiyse 'denied' döner. */
  enablePush: () => Promise<PushPermission>;
  disablePush: () => Promise<void>;
  /** Kendine deneme bildirimi; dönen metin kullanıcıya gösterilir. */
  testPush: () => Promise<string>;
  /** Apple hesabında topluluk profili Apple kimliğine bağlı mı (yeni cihazda aynı profil ve yedek için). */
  appleLinked: boolean;
};
export type PushState = { available: boolean; preference: PushPreference; permission: PushPermission; registered: boolean };

const empty: FriendLists = { friends: [], incoming: [], outgoing: [] };
const SocialContext = createContext<Social>({
  ...empty, chooseHandle:async()=>{}, markPlus: () => undefined, enabled: false, status: 'off', connect: () => undefined, refreshFriends: async () => undefined,
  search: async () => [], relationOf: () => 'none', setFriend: async () => 'none', block: async () => undefined,
  report: async () => undefined, deleteRemote: async () => undefined,
  notifications: [], unread: 0, dismissFresh: () => undefined, notificationsOpen: false, openNotifications: () => undefined,
  closeNotifications: () => undefined, refreshNotifications: async () => undefined,
  push: { available: false, preference: undefined, permission: 'unavailable', registered: false },
  enablePush: async () => 'unavailable', disablePush: async () => undefined, testPush: async () => '', appleLinked: false,
});

const storeKey = socialStoreKey;

export function SocialProvider({ children }: PropsWithChildren) {
  const { status: authStatus, account, signOut, openSignIn, confirmAge } = useAuth();
  const { profileName, profilePhotoUri, updateProfile } = useDiscovery();
  const foreground = useAppForeground();
  const [connection, setStatus] = useState<Status>(apiEnabled ? 'connecting' : 'off');
  const guest = apiEnabled && authStatus === 'guest';
  const status: Status = guest ? 'guest' : connection;
  const [me, setMe] = useState<SocialUser>();
  const [error, setError] = useState<string>();
  const [lists, setLists] = useState<FriendLists>(empty);
  const [attempt, setAttempt] = useState(0);
  const [appleLinked, setAppleLinked] = useState(false);
  const stored = useRef<Stored | undefined>(undefined);
  const accountId = authStatus === 'signedIn' ? account?.id : undefined;
  const googleSub = authStatus === 'signedIn' ? account?.googleSub : undefined;
  const appleSub = authStatus === 'signedIn' && account?.provider === 'apple' ? account.id.replace(/^apple:/, '') : undefined;

  const save = useCallback(async (value: Stored) => {
    stored.current = value;
    if (accountId) await SecureStore.setItemAsync(storeKey(accountId), JSON.stringify(value)).catch(() => undefined);
  }, [accountId]);

  // Bağlan: kayıtlı anahtar varsa onu kullan, yoksa profil adıyla hesap aç.
  useEffect(() => {
    forgetBusiness();
    if (!apiEnabled || !accountId) { setApiToken(undefined); setMe(undefined); setLists(empty); setStatus(apiEnabled ? 'connecting' : 'off'); return undefined; }
    let active = true;
    setStatus('connecting');
    setError(undefined);
    void (async () => {
      try {
        const raw = await SecureStore.getItemAsync(storeKey(accountId));
        let value = raw ? JSON.parse(raw) as Stored : undefined;
        let offline = false, asked = false;
        if (value) {
          if(!active)return;
          setApiToken(value.token);
          // Tanınan hesap sunucuyu beklemeden açılır; cevap gelince bilgiler tazelenir.
          if (value.user.chosen) setMe(value.user);
          try {
            const fresh = await api<{ user: SocialUser }>('/v1/me');
            asked = true;
            value = { ...value, user: fresh.user };
          } catch (problem) {
            if (problem instanceof ApiError && problem.status === 401) {
              if (!active) return;
              await SecureStore.deleteItemAsync(storeKey(accountId)).catch(()=>undefined);
              if (active) await signOut();
              return;
            }
            else if (problem instanceof ApiError && problem.status === 0) offline = true;
            else throw problem;
          }
        }
        // Google'a bağlı hesap: profili Google kimliğine bağla ya da (yeni kurulumda) Google'a bağlı profili geri al.
        if (googleSub && !offline && value?.google !== googleSub) {
          const idToken = await googleIdToken();
          if (idToken) {
            const current: Stored | undefined = value;
            setApiToken(current?.token);
            try {
              const result = await api<GoogleAuth>('/v1/auth/google', {
                method: 'POST', auth: Boolean(current), body: { idToken, name: profileName || account?.name || 'Gezgin' },
              });
              const token = result.token ?? current?.token;
              if (token) {
                value = { token, user: result.user, google: googleSub, avatarSource: result.token ? undefined : current?.avatarSource };
                setApiToken(token);
                // Başka cihazda açılmış profil geri geldi: sunucudaki ad bu cihaza alınır (eşitleme onu ezmesin).
                if (result.restored && result.user.name.trim().length >= 2) updateProfile({ name: result.user.name });
              }
            } catch (problem) {
              // Sunucu Google girişini bilmiyorsa (eski sürüm / kimlik ayarlanmamış) eldeki ya da yeni anonim profille sürer.
              if (problem instanceof ApiError && problem.status === 0 && !current) throw problem;
              setApiToken(current?.token);
            }
          }
        }
        // Apple hesabı: girişte gelen kimlik belgesiyle profili Apple kimliğine bağla ya da (yeni cihazda) geri al.
        const appleToken = appleSub && !offline && value?.apple !== appleSub ? takePendingAppleToken(appleSub) : undefined;
        if (appleSub && appleToken) {
          const current: Stored | undefined = value;
          setApiToken(current?.token);
          try {
            const result = await api<GoogleAuth>('/v1/auth/apple', {
              method: 'POST', auth: Boolean(current), body: { identityToken: appleToken, name: profileName || account?.name || 'Gezgin' },
            });
            const token = result.token ?? current?.token;
            if (token) {
              value = { ...current, token, user: result.user, apple: appleSub, avatarSource: result.token ? undefined : current?.avatarSource };
              setApiToken(token);
              if (result.restored && result.user.name.trim().length >= 2) updateProfile({ name: result.user.name });
            }
          } catch (problem) {
            if (problem instanceof ApiError && problem.status === 0 && !current) throw problem;
            setApiToken(current?.token);
          }
        }
        if (!value) {
          // Never replace a missing or revoked credential with a guest profile.
          if(active)await signOut();
          return;
        }
        if (!active) return;
        if((value.user.chosen===undefined || value.user.ageConfirmed===undefined) && !offline && !asked){
          const fresh=await api<{user:SocialUser}>('/v1/me');
          value={...value,user:fresh.user};
        }
        if(!active)return;
        await save(value);
        setMe(value.user);
        setAppleLinked(Boolean(appleSub && value.apple === appleSub));
        setStatus('ready');
      } catch (problem) {
        if (!active) return;
        setStatus('error');
        setError(problem instanceof Error ? problem.message : t('Bağlanılamadı'));
      }
    })();
    return () => { active = false; };
    // Profil adı yalnız hesap açılırken kullanılır; değişikliği aşağıdaki eşitleme yazar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId, appleSub, attempt, googleSub, save, signOut]);

  useEffect(()=>{
    // Hazır ses kayıtları oturum istemez: misafir de sesli yönlendirmeyi kullanır.
    if(status!=='ready' && status!=='guest')return;
    const timer=setTimeout(()=>{
      const {preloadVoice,warmVoice}=require('../services/modelSpeech') as typeof import('../services/modelSpeech');
      preloadVoice();
      warmVoice(['start','walk-start','bike-start','right','left','continue','arrival','roundabout-2','updated','reroute']);
    },2000);
    return ()=>clearTimeout(timer);
  },[status]);

  // Yaş adımı hesaba bağlıdır: bir kez geçen, başka cihazda ve yeni kurulumda yeniden sorulmaz. Yalnız "geçti" bilgisi gider.
  const ageHere = account?.ageConfirmed, ageThere = me?.ageConfirmed;
  useEffect(() => {
    if (status !== 'ready' || Boolean(ageHere) === Boolean(ageThere)) return;
    if (ageThere) { void confirmAge().catch(() => undefined); return; }
    void api('/v1/me', { method: 'PATCH', body: { ageConfirmed: true } })
      .then(() => setMe((current) => current && { ...current, ageConfirmed: true })).catch(() => undefined);
  }, [ageHere, ageThere, confirmAge, status]);

  // Bağlantı koptuysa uygulama öne gelince yeniden dene.
  useEffect(() => {
    if (foreground && status === 'error') setAttempt((value) => value + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [foreground]);

  const refreshFriends = useCallback(async () => {
    if (status !== 'ready') return;
    try { setLists(await api<FriendLists>('/v1/friends')); } catch { /* eldekiyle devam */ }
  }, [status]);

  useEffect(() => {
    if (status !== 'ready' || !foreground) return undefined;
    void refreshFriends();
    const timer = setInterval(() => { void refreshFriends(); }, 90_000);
    return () => clearInterval(timer);
  }, [foreground, refreshFriends, status]);

  // Profil adı ve fotoğrafı eşitlemesi.
  useEffect(() => {
    if (status !== 'ready' || !me?.chosen) return undefined;
    const name = profileName.trim();
    const avatarChanged = (profilePhotoUri ?? '') !== (stored.current?.avatarSource ?? '');
    if ((name.length < 2 || name === me.name) && !avatarChanged) return undefined;
    let active = true;
    const timer = setTimeout(() => {
      void (async () => {
        const patch: { name?: string; avatar?: string | null } = {};
        if (name.length >= 2 && name !== me.name) patch.name = name;
        if (avatarChanged) patch.avatar = profilePhotoUri ? (await uploadPhoto(profilePhotoUri, 'avatar')).id : null;
        const result = await api<{ user: SocialUser }>('/v1/me', { method: 'PATCH', body: patch });
        if (!active || !stored.current || stored.current.user.id!==result.user.id || stored.current.user.handle!==result.user.handle) return;
        await save({ ...stored.current, user: result.user, avatarSource: profilePhotoUri });
        if(active && stored.current?.user===result.user)setMe(result.user);
      })().catch(() => undefined);
    }, 1_500);
    return () => { active = false; clearTimeout(timer); };
  }, [me, profileName, profilePhotoUri, save, status]);

  const search = useCallback(async (query: string, signal?: AbortSignal) => {
    if (status !== 'ready' || query.trim().length < 2) return [];
    return (await api<{ users: SocialPerson[] }>('/v1/users/search?q=' + encodeURIComponent(query.trim()), { signal })).users;
  }, [status]);

  const relationOf = useCallback((userId: string): Relation => {
    if (userId === me?.id) return 'self';
    if (lists.friends.some((item) => item.id === userId)) return 'friend';
    if (lists.incoming.some((item) => item.id === userId)) return 'incoming';
    if (lists.outgoing.some((item) => item.id === userId)) return 'outgoing';
    return 'none';
  }, [lists, me?.id]);

  const setFriend = useCallback(async (user: SocialPerson, action: 'add' | 'remove') => {
    const without = (list: SocialPerson[]) => list.filter((item) => item.id !== user.id);
    const result = await api<{ relation: Relation }>('/v1/friends/' + user.id, { method: action === 'add' ? 'POST' : 'DELETE' });
    setLists((current) => {
      const base = { friends: without(current.friends), incoming: without(current.incoming), outgoing: without(current.outgoing) };
      if (result.relation === 'friend') base.friends = [{ ...user, relation: 'friend', since: Date.now() }, ...base.friends];
      if (result.relation === 'outgoing') base.outgoing = [{ ...user, relation: 'outgoing', since: Date.now() }, ...base.outgoing];
      return base;
    });
    return result.relation;
  }, []);

  const block = useCallback(async (userId: string) => {
    await api('/v1/blocks/' + userId, { method: 'POST' });
    setLists((current) => ({
      friends: current.friends.filter((item) => item.id !== userId),
      incoming: current.incoming.filter((item) => item.id !== userId),
      outgoing: current.outgoing.filter((item) => item.id !== userId),
    }));
  }, []);

  const report = useCallback(async (target: string, reason: string, note?: string) => {
    await api('/v1/flags', { method: 'POST', body: { target, reason, note } });
  }, []);

  const deleteRemote = useCallback(async () => {
    if (status !== 'ready') return;
    await api('/v1/me', { method: 'DELETE' }).catch(() => undefined);
    if (me) await forgetConversations(me.id).catch(() => undefined);
    pushRegistration.current = undefined;
    setPushRegistered(false);
    if (accountId) await SecureStore.deleteItemAsync(storeKey(accountId)).catch(() => undefined);
    stored.current = undefined;
    setApiToken(undefined);
    setMe(undefined);
    setLists(empty);
  }, [accountId, me?.id, status]);

  const connect = useCallback(() => { if (guest) openSignIn(); else setAttempt((value) => value + 1); }, [guest, openSignIn]);

  // ---- bildirimler
  const [notifications, setNotifications] = useState<RemoteNotification[]>([]);
  const [seenAt, setSeenAt] = useState(Number.POSITIVE_INFINITY);
  const [fresh, setFresh] = useState<RemoteNotification>();
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const newest = useRef(0);
  const seenKey = accountId ? 'orvian.notifications.seen.' + accountId.replace(/[^A-Za-z0-9._-]/g, '_') : undefined;
  useEffect(() => {
    newest.current = 0;
    setNotifications([]);
    setFresh(undefined);
    if (!seenKey) return;
    void AsyncStorage.getItem(seenKey).then((raw) => setSeenAt(Number(raw) || 0)).catch(() => setSeenAt(0));
  }, [seenKey]);
  const refreshNotifications = useCallback(async () => {
    if (status !== 'ready') return;
    try {
      const list = await fetchNotifications();
      const top = list[0]?.at ?? 0;
      // İlk yüklemede afiş yok; sonraki yoklamalarda yeni gelen en üstteki gösterilir.
      if (newest.current && top > newest.current) setFresh(list[0]);
      newest.current = Math.max(newest.current, top, 1);
      setNotifications(list);
      // Arkadaşlık isteği geldiyse arkadaş listeleri de tazelenir.
      if (list.some((item) => item.type !== 'like' && item.type !== 'comment' && item.at > Date.now() - 120_000)) void refreshFriends();
    } catch { /* sonraki yoklamada */ }
  }, [refreshFriends, status]);
  useEffect(() => {
    if (status !== 'ready' || !foreground) return undefined;
    void refreshNotifications();
    const timer = setInterval(() => { void refreshNotifications(); }, 45_000);
    return () => clearInterval(timer);
  }, [foreground, refreshNotifications, status]);
  const unread = Number.isFinite(seenAt) ? notifications.filter((item) => item.at > seenAt).length : 0;
  const openNotifications = useCallback(() => {
    setFresh(undefined);
    setNotificationsOpen(true);
    void refreshNotifications();
  }, [refreshNotifications]);
  const closeNotifications = useCallback(() => {
    setNotificationsOpen(false);
    const now = Date.now();
    setSeenAt(now);
    if (seenKey) void AsyncStorage.setItem(seenKey, String(now)).catch(() => undefined);
  }, [seenKey]);
  const dismissFresh = useCallback(() => setFresh(undefined), []);

  // ---- push bildirimleri
  const [pushPreference, setPushPreferenceState] = useState<PushPreference>();
  const [permission, setPermission] = useState<PushPermission>(pushAvailable() ? 'undetermined' : 'unavailable');
  const [pushRegistered, setPushRegistered] = useState(false);
  /** Sunucuya kayıtlı anahtar ve kaydı yapan hesabın erişim anahtarı (hesap değişince eskisinden silmek için). */
  const pushRegistration = useRef<{ pushToken: string; apiToken: string; mute?: string } | undefined>(undefined);
  // Ayarlar'da kapatılan sunucu bildirim türleri (arkadaş paylaşımı, beğeni kutlaması, akşam özeti) kayıtla gider.
  const [muteKey, setMuteKey] = useState('');
  useEffect(() => {
    void loadNotificationTopics().then((state) => setMuteKey(mutedServerTopics(state).join(',')));
    return onNotificationTopics((state) => setMuteKey(mutedServerTopics(state).join(',')));
  }, []);
  useEffect(() => {
    configureNotifications();
    void loadPushPreference().then(setPushPreferenceState);
    return onPushPreference(setPushPreferenceState);
  }, []);
  useEffect(() => {
    if (foreground) void pushPermission().then(setPermission);
  }, [foreground]);

  const registerPush = useCallback(async () => {
    const apiToken = stored.current?.token;
    if (status !== 'ready' || !apiToken) return false;
    const pushToken = await expoPushToken();
    if (!pushToken) return false;
    const last = pushRegistration.current;
    if (last?.pushToken === pushToken && last.apiToken === apiToken && last.mute === muteKey) { setPushRegistered(true); return true; }
    try {
      await api('/v1/push-tokens', { method: 'POST', body: { token: pushToken, tone: 2, lang: currentLanguage(), platform: Platform.OS, mute: muteKey ? muteKey.split(',') : [] } });
      pushRegistration.current = { pushToken, apiToken, mute: muteKey };
      setPushRegistered(true);
      return true;
    } catch { return false; }
  }, [muteKey, status]);

  // Açıksa her açılışta / öne gelişte anahtarı tazele (anahtar değişebilir, izin Ayarlar'dan kapatılmış olabilir).
  useEffect(() => {
    if (status !== 'ready' || pushPreference !== 'on' || !foreground) return;
    void registerPush();
  }, [foreground, pushPreference, registerPush, status]);

  // Hesap değişince (çıkış / başka hesap) cihaz eski hesaptan ayrılır: bildirimleri başkasına gitmesin.
  useEffect(() => {
    const last = pushRegistration.current;
    if (!last || (accountId && stored.current?.token === last.apiToken)) return;
    pushRegistration.current = undefined;
    setPushRegistered(false);
    void api('/v1/push-tokens', { method: 'DELETE', body: { token: last.pushToken }, bearer: last.apiToken }).catch(() => undefined);
  }, [accountId, me?.id]);

  // Uygulama öndeyken push gelirse liste hemen tazelenir (afiş uygulamanın kendi afişi).
  useEffect(() => onNotificationReceived(() => { void refreshNotifications(); }), [refreshNotifications]);

  const enablePush = useCallback(async () => {
    const result = await requestPushPermission();
    setPermission(result);
    if (result === 'granted') {
      setPushPreference('on');
      await registerPush();
    }
    return result;
  }, [registerPush]);

  const disablePush = useCallback(async () => {
    setPushPreference('off');
    const last = pushRegistration.current;
    pushRegistration.current = undefined;
    setPushRegistered(false);
    if (last) await api('/v1/push-tokens', { method: 'DELETE', body: { token: last.pushToken }, bearer: last.apiToken }).catch(() => undefined);
  }, []);

  const testPush = useCallback(async () => {
    if (!(await registerPush())) return t('Bu cihaz için bildirim anahtarı alınamadı. İzni ve internet bağlantını kontrol et.');
    try {
      await api('/v1/push-tokens/test', { method: 'POST' });
      return t('Deneme bildirimi gönderildi. Birkaç saniye içinde gelmeli.');
    } catch (problem) { return problem instanceof Error ? tx(problem.message) : t('Gönderilemedi'); }
  }, [registerPush]);

  const push = useMemo<PushState>(() => ({ available: pushAvailable(), preference: pushPreference, permission, registered: pushRegistered }),
    [permission, pushPreference, pushRegistered]);

  const chooseHandle=useCallback(async(handle:string)=>{
    const session=stored.current;
    if(!session)throw new Error(t('Oturum yok'));
    const {user}=await api<{user:SocialUser}>('/v1/me',{method:'PATCH',body:{handle},bearer:session.token});
    if(!user.chosen || user.handle!==handle || stored.current?.token!==session.token)throw new Error(t('Geçersiz kullanıcı adı'));
    await save({...stored.current,user});
    if(stored.current?.token!==session.token)throw new Error(t('Oturum değişti'));
    setMe(user);
  },[save]);
  /** Üyelik değişince Plus rozeti hemen yansır (PremiumContext). */
  const markPlus = useCallback((plus: boolean) => setMe((user) => user && Boolean(user.plus) !== plus ? { ...user, plus } : user), []);
  const value = useMemo<Social>(() => ({
    chooseHandle, markPlus,
    ...lists, enabled: apiEnabled, status, me, error, connect, appleLinked, refreshFriends, search, relationOf, setFriend, block, report, deleteRemote,
    notifications, unread, fresh, dismissFresh, notificationsOpen, openNotifications, closeNotifications, refreshNotifications,
    push, enablePush, disablePush, testPush,
  }), [chooseHandle, markPlus, appleLinked, block, connect, deleteRemote, error, lists, me, refreshFriends, relationOf, report, search, setFriend, status,
    notifications, unread, fresh, dismissFresh, notificationsOpen, openNotifications, closeNotifications, refreshNotifications,
    push, enablePush, disablePush, testPush]);
  return <SocialContext.Provider value={value}>{children}</SocialContext.Provider>;
}

export function useSocial() {
  return useContext(SocialContext);
}
