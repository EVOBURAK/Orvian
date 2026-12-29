import AsyncStorage from '@react-native-async-storage/async-storage';
import { relinkPhotoUris } from '../services/localPhotos';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { AppState, Platform } from 'react-native';
import { Alert } from '../services/appAlert';
import { googleSignInAvailable, revokeGoogle, signInWithGoogle as authenticateGoogle, signOutOfGoogle } from '../services/googleSignIn';
import { api, apiEnabled, ApiError, setApiToken, hasApiToken, onAccountSuspended } from '../services/social/api';
import { finishPasswordReset, loginEmail, needsCode, registerEmail, requestPasswordReset } from '../services/social/emailAccount';
import type { EmailAuthResult } from '../services/social/emailAccount';
import { socialStoreKey, readSocialSession, setPendingAppleToken, writeSocialSession } from '../services/social/session';
import { adoptGuestData, keepAsGuestData } from '../services/guestData';
import { setAccountGate } from '../services/accountGate';
import { t } from '../i18n';
import { forgetConversations } from '../services/forgetConversations';

/**
 * Orvian hesabı ve oturumu bu cihazda tutulur.
 *  - Apple ve Google: doğrulama sağlayıcıda yapılır; Orvian sabit kullanıcı kimliğini saklar.
 *  - Google, Google'ın doğruladığı e-posta bu cihazdaki bir hesabınkiyle aynıysa o hesaba bağlanır (`googleSub`):
 *    gezi verisi ve topluluk profili aynı kalır, e-posta şifresi de çalışmaya devam eder.
 *  - E-posta: şifre asla düz metin saklanmaz; rastgele tuzla SHA-256 (çok turlu) özeti iOS Anahtar Zinciri /
 *    Android Keystore'da (expo-secure-store) durur.
 * Hesap oturumu AsyncStorage'da tutulur.
 *  - E-posta hesabı ayrıca Orvian sunucusuna bağlanır (9 Aralık 2026): şifre sunucuda da PBKDF2 özetiyle durur, böylece
 *    başka cihazdan e-postayla girilir, şifre unutulunca e-postaya gelen kodla sıfırlanır. Sunucuya ulaşılamazsa hesap
 *    yalnız cihazda açılır; sonraki girişte bağlanır.
 */
export type Account = {
  id: string; name: string; email?: string; provider: 'apple' | 'email' | 'google'; createdAt: string;
  /** Bu hesaba bağlı Google hesabının kimliği (`sub`). Google ile açılan hesaplarda da dolu. */
  googleSub?: string;
  /** Sağlayıcıdan gelen profil fotoğrafı adresi (Google). */
  photo?: string;
  /** E-posta hesabı: sunucuya bağlı mı (başka cihazdan giriş ve şifre sıfırlama bununla çalışır). */
  serverLinked?: boolean;
  /** E-posta hesabı: adres koda doğrulandı mı. */
  emailVerified?: boolean;
  /** Yaş adımını geçti mi (components/account/AgeGate). Doğum tarihi hiçbir yerde saklanmaz. */
  ageConfirmed?: boolean;
};
type StoredAccount = Account & { salt?: string; hash?: string };
type Session = { mode: 'account'; accountId: string };
type StoredSession = Session | { mode: 'guest' };
/**
 * 'guest': üye olmadan kullanım. Bakmak açık, kaydetmek ve planlamak hesap ister; neyin neden açık kaldığı
 * services/accountGate.ts'te.
 */
export type AuthStatus = 'loading' | 'signedOut' | 'guest' | 'signedIn';

const ACCOUNTS_KEY = 'roamly.accounts.v1';
const SESSION_KEY = 'roamly.auth.session.v1';
const HASH_ROUNDS = 120;

// Accounts from the closed beta predate the December reset. A local Apple or
// Google id can be reused, so detach its old profile before any cloud sync.
const BETA_CUTOFF = Date.parse('2026-12-12T19:50:12Z');
async function retireBetaAccounts() {
  const marker = 'orvian.migration.closedBeta.v1';
  if (!apiEnabled || await AsyncStorage.getItem(marker)) return;
  const accounts = await readAccounts();
  const old = accounts.filter(item => Date.parse(item.createdAt) <= BETA_CUTOFF);
  if (!old.length) { await AsyncStorage.setItem(marker,'1'); return; }
  const ids = new Set(old.map(item => item.id));
  const backupKey = 'roamly.backup.v1';
  const savedBackup = await AsyncStorage.getItem(backupKey);
  let backup:Record<string,unknown> = {};
  try { backup=JSON.parse(savedBackup||'{}')||{}; } catch {}
  for (const id of ids) {
    delete backup[id];
    await SecureStore.deleteItemAsync(socialStoreKey(id));
  }
  await AsyncStorage.setItem(backupKey, JSON.stringify(backup));
  await AsyncStorage.multiRemove(['roamly.discovery.v1', ...old.flatMap(({id}) => [
    'roamly.discovery.v1:'+id, 'roamly.tool.profile.cover.'+id,
  ])]);
  const sessionData = await AsyncStorage.getItem(SESSION_KEY);
  let current:Session|null=null;
  try { current = JSON.parse(sessionData||'null'); } catch {}
  if (current && ids.has(current.accountId)) await AsyncStorage.removeItem(SESSION_KEY);
  await writeAccounts(accounts.filter(item => !ids.has(item.id)));
  await AsyncStorage.setItem(marker,'1');
}

async function readAccounts(): Promise<StoredAccount[]> {
  try {
    const raw = await SecureStore.getItemAsync(ACCOUNTS_KEY);
    const parsed = raw ? JSON.parse(relinkPhotoUris(raw)) as StoredAccount[] : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeAccounts(accounts: StoredAccount[]) {
  await SecureStore.setItemAsync(ACCOUNTS_KEY, JSON.stringify(accounts));
}

function hex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function hashPassword(password: string, salt: string) {
  let digest = salt + ':' + password;
  for (let round = 0; round < HASH_ROUNDS; round += 1) {
    digest = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, salt + digest);
  }
  return digest;
}

/** Zamanlamaya dayalı karşılaştırma sızıntısını azaltmak için sabit süreli eşitlik. */
function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return diff === 0;
}

const publicAccount = ({ salt: _salt, hash: _hash, ...account }: StoredAccount): Account => account;
export const normalizeEmail = (email: string) => email.trim().toLocaleLowerCase('en-US');
export const isValidEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());

/** Şifre gücü: 0 (zayıf) – 3 (güçlü). */
export function passwordStrength(password: string) {
  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[A-ZÇĞİÖŞÜ]/.test(password) && /[a-zçğıöşü]/.test(password)) score += 1;
  if (/\d/.test(password) && /[^A-Za-z0-9ÇĞİÖŞÜçğıöşü]/.test(password)) score += 1;
  return password.length < 6 ? 0 : score;
}

type AuthValue = {
  status: AuthStatus;
  account: Account | null;
  appleAvailable: boolean;
  googleAvailable: boolean;
  signUpWithEmail: (input: { name: string; email: string; password: string }) => Promise<Account>;
  signInWithEmail: (email: string, password: string) => Promise<Account>;
  /** E-postayla giriş kodu bekleniyor (her girişte; kod e-postaya gönderildi). Bu sırada giriş kodu ekranı açılır. */
  loginChallenge: { email: string } | null;
  confirmLoginCode: (code: string) => Promise<void>;
  resendLoginCode: () => Promise<void>;
  cancelLoginChallenge: () => void;
  signInWithApple: () => Promise<Account | null>;
  signInWithGoogle: () => Promise<Account | null>;
  /** Şifre sıfırlama kodunu e-postaya gönderir. */
  requestPasswordReset: (email: string) => Promise<void>;
  /** Koddan sonra yeni şifreyle oturum açar (hesap bu cihazda yoksa sunucudan gelir). */
  resetPassword: (email: string, code: string, password: string) => Promise<Account>;
  /** Cihazdaki e-posta hesabını sunucuya bağlar (eski hesaplar için; şifre ister). */
  linkEmailAccount: (password: string) => Promise<void>;
  /** Hesabın e-posta durumunu günceller (doğrulandı / bağlandı). */
  markEmail: (patch: { verified?: boolean; linked?: boolean }) => Promise<void>;
  signOut: () => Promise<void>;
  /** Hesabın yaş sınırını geçtiğini işaretler. */
  confirmAge: () => Promise<void>;
  /** Yaşı tutmayan kişinin hesabını bu telefondan kaldırır; gezileri kalır, üye olmadan devam eder. */
  leaveAsGuest: () => Promise<void>;
  /** Üye olmadan devam eder. Kayıtlar yalnız bu telefonda durur; sonradan hesap açılırsa hesaba aktarılır. */
  continueAsGuest: () => Promise<void>;
  /** Misafirken giriş ekranı açık mı. Vazgeçilince uygulamaya kaldığı sekmeden dönülür. */
  signInOpen: boolean;
  openSignIn: () => void;
  closeSignIn: () => void;
  /** Hesabı ve şifre özetini bu cihazdan kalıcı olarak siler (App Store: hesap silme zorunlu). */
  deleteAccount: () => Promise<void>;
  /**
   * Apple hesabı silinirken Apple'daki "Apple ile giriş" iznini de geri alır (App Store 5.1.1(v), Apple TN3194).
   * Apple'dan taze bir yetki kodu ister (kısa bir Apple onayı açılır); vazgeçilirse ya da sunucu hazır değilse silme yine sürer.
   */
  revokeAppleAccess: () => Promise<void>;
};

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [account, setAccount] = useState<Account | null>(null);
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [signInOpen, setSignInOpen] = useState(false);

  useEffect(() => {
    let active = true;
    // E-posta ve Google oturumları, Apple düğmesinin durumunu beklemez.
    const appleAvailability = Platform.OS === 'ios'
      ? Promise.resolve().then(() => AppleAuthentication.isAvailableAsync()).catch(() => false)
      : Promise.resolve(false);
    void appleAvailability.then((available) => {
      if (active) setAppleAvailable(available && process.env.EXPO_PUBLIC_VEROYA_DISABLE_NATIVE_APPLE_SIGN_IN !== 'true');
    });
    (async () => {
      try {
        await retireBetaAccounts();
        const raw = await AsyncStorage.getItem(SESSION_KEY);
        if (!active) return;
        const session = raw ? JSON.parse(raw) as StoredSession : null;
        if (session?.mode === 'guest') { setStatus('guest'); return; }
        if (session?.mode !== 'account' || typeof session.accountId !== 'string') {
          setStatus('signedOut');
          return;
        }
        const found = (await readAccounts()).find((item) => item.id === session.accountId);
        if (!found) { if (active) setStatus('signedOut'); return; }
        // Apple hesabıyla girişin iptal edilip edilmediğini sistemden sor.
        const verifyApple = found.provider === 'apple' && await appleAvailability;
        if (!active) return;
        if (verifyApple) {
          const state = await AppleAuthentication.getCredentialStateAsync(found.id.replace(/^apple:/, '')).catch(() => null);
          if (state === AppleAuthentication.AppleAuthenticationCredentialState.REVOKED
            || state === AppleAuthentication.AppleAuthenticationCredentialState.NOT_FOUND) {
            await AsyncStorage.removeItem(SESSION_KEY);
            if (active) setStatus('signedOut');
            return;
          }
        }
        if (active) { setAccount(publicAccount(found)); setStatus('signedIn'); }
      } catch {
        if (active) setStatus('signedOut');
      }
    })();
    return () => { active = false; };
  }, []);

  const startSession = useCallback(async (next: StoredAccount) => {
    // Misafirken kaydedilen yerler, geziler ve rotalar açılan hesaba geçer (yalnız doğrudan misafirlikten girilirse).
    const previous = await AsyncStorage.getItem(SESSION_KEY).catch(() => null);
    if (previous?.includes('"guest"')) await adoptGuestData(next.id).catch(() => undefined);
    await AsyncStorage.setItem(SESSION_KEY, JSON.stringify({ mode: 'account', accountId: next.id } satisfies Session));
    const visible = publicAccount(next);
    setAccount(visible);
    setStatus('signedIn');
    setSignInOpen(false);
    return visible;
  }, []);

  const continueAsGuest = useCallback(async () => {
    await AsyncStorage.setItem(SESSION_KEY, JSON.stringify({ mode: 'guest' } satisfies StoredSession)).catch(() => undefined);
    setApiToken(undefined);
    setAccount(null);
    setSignInOpen(false);
    setStatus('guest');
  }, []);
  const openSignIn = useCallback(() => setSignInOpen(true), []);
  const closeSignIn = useCallback(() => setSignInOpen(false), []);
  useLayoutEffect(() => { setAccountGate(status === 'guest' ? openSignIn : undefined); }, [status, openSignIn]);

  /*
   * HER GİRİŞTE E-POSTA KODU (11 Aralık 2026, istisnasız): şifre bu cihazda kayıtlı olsa bile oturum, e-postaya
   * giden 6 haneli kod girilmeden açılmaz. Sunucu şifreyi denetleyip kodu gönderir; kod girilince oturum anahtarını
   * verir. Sunucuya ulaşılamazsa giriş yapılamaz. Kayıtta kod zaten zorunlu (EmailVerifyGate).
   */
  type Challenge = {
    email: string;
    /** Kodu sunucuda doğrular ve oturumu açar. */
    confirm: (code: string) => Promise<Account>;
    resend: () => Promise<void>;
    resolve: (account: Account) => void;
    reject: (error: Error) => void;
  };
  const challenge = useRef<Challenge | null>(null);
  const [loginChallenge, setLoginChallenge] = useState<{ email: string } | null>(null);
  const openChallenge = useCallback((email: string, confirm: Challenge['confirm'], resend: Challenge['resend']) => new Promise<Account>((resolve, reject) => {
    challenge.current?.reject(new Error(t('Giriş iptal edildi.')));
    challenge.current = { email, confirm, resend, resolve, reject };
    setLoginChallenge({ email });
  }), []);
  const beginChallenge = useCallback((email: string, password: string) => openChallenge(email,
    async (code) => {
      const result = await loginEmail(email, password, code);
      if (!result.token) throw new Error(t('Kod hatalı ya da süresi geçmiş. Yeni kod iste.'));
      return adoptServerLogin(email, password, result);
    },
    async () => { await loginEmail(email, password); }), [openChallenge]); // eslint-disable-line react-hooks/exhaustive-deps

  const signUpWithEmail = useCallback(async ({ name, email, password }: { name: string; email: string; password: string }) => {
    const address = normalizeEmail(email);
    if (!name.trim()) throw new Error(t('Adını yaz.'));
    if (!isValidEmail(address)) throw new Error(t('Geçerli bir e-posta adresi yaz.'));
    if (password.length < 8) throw new Error(t('Şifre en az 8 karakter olmalı.'));
    const accounts = await readAccounts();
    if (accounts.some((item) => item.provider === 'email' && item.email === address)) throw new Error(t('Bu e-postayla bu cihazda zaten bir hesap var. Giriş yap.'));
    if (accounts.some((item) => item.provider === 'google' && item.email === address)) throw new Error(t('Bu e-posta bu cihazda Google hesabınla açılmış. Google ile giriş yap.'));
    // Önce sunucu: e-posta orada başka bir hesaba aitse burada durulur. Hesap açılışında e-posta kodu zorunlu
    // (11 Aralık 2026), kod sunucudan geldiği için sunucuya ulaşılamazsa hesap açılmaz.
    let server: EmailAuthResult | undefined;
    if (apiEnabled) {
      let result;
      try {
        result = await registerEmail({ email: address, password, name: name.trim() });
      } catch (error) {
        if (error instanceof ApiError && error.status > 0 && error.status < 500) throw new Error(error.message);
        throw new Error(t('Sunucuya ulaşılamadı. Hesap açmak için doğrulama kodu gerekiyor; internetini kontrol edip tekrar dene.'));
      }
      // Bu e-posta sunucuda zaten bu şifreyle kayıtlı (ör. uygulama silinip kurulmuş): giriş sayılır, kod istenir.
      if (needsCode(result)) return beginChallenge(address, password);
      server = result;
    }
    const salt = hex(Crypto.getRandomBytes(16));
    const created: StoredAccount = {
      id: 'email:' + Crypto.randomUUID(), name: name.trim(), email: address, provider: 'email',
      createdAt: new Date().toISOString(), salt, hash: await hashPassword(password, salt),
      serverLinked: Boolean(server), emailVerified: server?.verified ?? false,
    };
    if (server?.token) await writeSocialSession(created.id, { token: server.token, user: server.user });
    await writeAccounts([...accounts, created]);
    return startSession(created);
  }, [beginChallenge, startSession]);

  /** Sunucudan gelen e-posta oturumunu bu cihazdaki hesaba yazar (yoksa hesabı açar) ve oturumu başlatır. */
  const adoptServerLogin = useCallback(async (address: string, password: string, result: EmailAuthResult & { token: string }) => {
    const accounts = await readAccounts();
    const found = accounts.find((item) => item.provider === 'email' && item.email === address);
    const salt = hex(Crypto.getRandomBytes(16));
    const next: StoredAccount = {
      ...(found ?? { id: 'email:' + Crypto.randomUUID(), name: result.user.name, email: address, provider: 'email' as const, createdAt: new Date().toISOString() }),
      salt, hash: await hashPassword(password, salt), serverLinked: true, emailVerified: result.verified,
    };
    const previous = found ? await readSocialSession(found.id) : undefined;
    await writeSocialSession(next.id, { ...previous, token: result.token, user: result.user, avatarSource: previous?.user.id === result.user.id ? previous.avatarSource : undefined });
    await writeAccounts([...accounts.filter((item) => item.id !== next.id), next]);
    return startSession(next);
  }, [startSession]);

  /** Cihazdaki hesabı sunucuya bağlar: var olan topluluk profiline e-posta + şifre eklenir. */
  const linkToServer = useCallback(async (found: StoredAccount, password: string) => {
    if (!apiEnabled || !found.email) return found;
    const session = await readSocialSession(found.id);
    const result = await registerEmail({ email: found.email, password, name: found.name }, session?.token);
    if (needsCode(result)) throw new Error(t('Bu e-posta başka bir Orvian hesabına bağlı. Giriş yap ya da şifreni sıfırla.'));
    if (result.token) await writeSocialSession(found.id, { ...session, token: result.token, user: result.user, avatarSource: undefined });
    const next = { ...found, serverLinked: true, emailVerified: result.verified };
    const accounts = await readAccounts();
    await writeAccounts(accounts.map((item) => (item.id === next.id ? next : item)));
    return next;
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    const address = normalizeEmail(email);
    const found = (await readAccounts()).find((item) => item.provider === 'email' && item.email === address);
    const localMatch = Boolean(found?.salt && found.hash && safeEqual(await hashPassword(password, found.salt), found.hash));
    // Sunucu yoksa (yalnız geliştirme) eski davranış: cihazdaki hesap.
    if (!apiEnabled) {
      if (found && localMatch) return startSession(found);
      throw new Error(t('E-posta veya şifre hatalı.'));
    }
    try {
      await loginEmail(address, password);
    } catch (error) {
      // Hiç sunucuya bağlanmamış eski (yalnız cihazdaki) hesap: şimdi bağlanır; e-posta doğrulama kodu (EmailVerifyGate) zorunlu.
      if (error instanceof ApiError && error.status === 401 && found && localMatch && !found.serverLinked) {
        try {
          return startSession(await linkToServer(found, password));
        } catch (problem) {
          throw new Error(problem instanceof ApiError && problem.status === 0 ? t('Sunucuya ulaşılamadı. İnternetini kontrol edip tekrar dene.') : (problem as Error).message);
        }
      }
      if (error instanceof ApiError && error.status === 0) throw new Error(t('Sunucuya ulaşılamadı. Giriş kodu için internet gerekiyor; bağlantını kontrol edip tekrar dene.'));
      if (error instanceof ApiError && error.status === 429) throw new Error(error.message);
      throw new Error(t('E-posta veya şifre hatalı.'));
    }
    return beginChallenge(address, password);
  }, [beginChallenge, linkToServer, startSession]);

  const confirmLoginCode = useCallback(async (code: string) => {
    const current = challenge.current;
    if (!current) throw new Error(t('Giriş süresi doldu. Tekrar giriş yap.'));
    let account: Account;
    try {
      account = await current.confirm(code.replace(/\D/g, ''));
    } catch (error) {
      throw new Error(error instanceof ApiError && error.status === 0 ? t('Sunucuya ulaşılamadı. İnternetini kontrol edip tekrar dene.') : (error as Error).message);
    }
    if (challenge.current === current) challenge.current = null;
    setLoginChallenge(null);
    current.resolve(account);
  }, []);

  const resendLoginCode = useCallback(async () => {
    const current = challenge.current;
    if (!current) throw new Error(t('Giriş süresi doldu. Tekrar giriş yap.'));
    try {
      await current.resend();
    } catch (error) {
      throw new Error(error instanceof ApiError && error.status === 0 ? t('Sunucuya ulaşılamadı. İnternetini kontrol edip tekrar dene.') : (error as Error).message);
    }
  }, []);

  const cancelLoginChallenge = useCallback(() => {
    challenge.current?.reject(new Error(t('Giriş iptal edildi.')));
    challenge.current = null;
    setLoginChallenge(null);
  }, []);

  const sendPasswordReset = useCallback(async (email: string) => {
    const address = normalizeEmail(email);
    if (!isValidEmail(address)) throw new Error(t('Geçerli bir e-posta adresi yaz.'));
    if (!apiEnabled) throw new Error(t('Şifre sıfırlama için sunucu bağlantısı gerekiyor.'));
    try {
      await requestPasswordReset(address);
    } catch (error) {
      throw new Error(error instanceof ApiError && error.status === 0 ? t('Sunucuya ulaşılamadı. İnternetini kontrol edip tekrar dene.') : (error as Error).message);
    }
  }, []);

  const resetPassword = useCallback(async (email: string, code: string, password: string) => {
    const address = normalizeEmail(email);
    if (password.length < 8) throw new Error(t('Şifre en az 8 karakter olmalı.'));
    try {
      return await adoptServerLogin(address, password, await finishPasswordReset(address, code.trim(), password));
    } catch (error) {
      throw new Error(error instanceof ApiError && error.status === 0 ? t('Sunucuya ulaşılamadı. İnternetini kontrol edip tekrar dene.') : (error as Error).message);
    }
  }, [adoptServerLogin]);

  const patchAccount = useCallback(async (patch: Partial<Account>) => {
    if (!account) return;
    const accounts = await readAccounts();
    const found = accounts.find((item) => item.id === account.id);
    if (!found) return;
    const next = { ...found, ...patch };
    await writeAccounts(accounts.map((item) => (item.id === next.id ? next : item)));
    setAccount(publicAccount(next));
  }, [account]);
  const markEmail = useCallback((patch: { verified?: boolean; linked?: boolean }) => patchAccount({
    ...(patch.verified === undefined ? {} : { emailVerified: patch.verified }), ...(patch.linked === undefined ? {} : { serverLinked: patch.linked }),
  }), [patchAccount]);
  const confirmAge = useCallback(() => patchAccount({ ageConfirmed: true }), [patchAccount]);

  const linkEmailAccount = useCallback(async (password: string) => {
    if (!account || account.provider !== 'email') return;
    const found = (await readAccounts()).find((item) => item.id === account.id);
    if (!found?.salt || !found.hash || !safeEqual(await hashPassword(password, found.salt), found.hash)) throw new Error(t('Şifre hatalı.'));
    try {
      setAccount(publicAccount(await linkToServer(found, password)));
    } catch (error) {
      throw new Error(error instanceof ApiError && error.status === 0 ? t('Sunucuya ulaşılamadı. İnternetini kontrol edip tekrar dene.') : (error as Error).message);
    }
  }, [account, linkToServer]);

  const signInWithProvider = useCallback(async (provider: 'apple' | 'google', { subject, name, email }: {
    subject: string; name?: string; email?: string;
  }) => {
    const id = provider + ':' + subject;
    const accounts = await readAccounts();
    const existing = accounts.find((item) => item.id === id);
    const next: StoredAccount = existing
      ? { ...existing, name: name || existing.name, email: email ?? existing.email }
      : { id, name: name || 'Gezgin', email, provider, createdAt: new Date().toISOString() };
    await writeAccounts([...accounts.filter((item) => item.id !== id), next]);
    return startSession(next);
  }, [startSession]);

  const signInWithApple = useCallback(async () => {
    try {
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
      });
      // Apple, ad ve e-postayı yalnızca ilk girişte verir; sonraki girişlerde saklanan bilgi kullanılır.
      const given = [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(' ');
      // Kimlik belgesi topluluk profilini Apple kimliğine bağlamak için bir kez kullanılır (yeni cihazda aynı profil + yedek).
      setPendingAppleToken(credential.user, credential.identityToken);
      return await signInWithProvider('apple', { subject: credential.user, name: given, email: credential.email ?? undefined });
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && (error as { code?: string }).code === 'ERR_REQUEST_CANCELED') return null;
      throw new Error(t('Apple ile giriş tamamlanamadı. Tekrar dene.'));
    }
  }, [signInWithProvider]);

  const signInWithGoogle = useCallback(async () => {
    const identity = await authenticateGoogle();
    if (!identity) return null;
    const { subject, name, email, emailVerified, photo, idToken } = identity;
    // Her Google girişinde de Google hesabının e-postasına kod gider (11 Aralık 2026, istisnasız).
    if (apiEnabled) {
      if (!idToken) throw new Error(t('Google kimliği alınamadı. Tekrar dene.'));
      const sendGoogleCode = (code?: string) => api<{ codeRequired?: boolean; ok?: boolean; email?: string }>('/v1/auth/google/code',
        { method: 'POST', body: code === undefined ? { idToken } : { idToken, code }, auth: false, timeoutMs: 15_000 });
      let sent;
      try {
        sent = await sendGoogleCode();
      } catch (error) {
        if (error instanceof ApiError && error.status === 0) throw new Error(t('Sunucuya ulaşılamadı. Giriş kodu için internet gerekiyor; bağlantını kontrol edip tekrar dene.'));
        throw new Error((error as Error).message || t('Google ile giriş tamamlanamadı.'));
      }
      return openChallenge(sent.email ?? email ?? t('Google e-postan'), async (code) => {
        const result = await sendGoogleCode(code);
        if (!result.ok) throw new Error(t('Kod hatalı ya da süresi geçmiş. Yeni kod iste.'));
        return finishGoogle();
      }, async () => { await sendGoogleCode(); });
    }
    return finishGoogle();

    async function finishGoogle() {
    const accounts = await readAccounts();
    // Önce bu Google hesabına bağlı hesap, yoksa Google'ın doğruladığı aynı e-postalı hesap (e-posta hesabı öncelikli).
    const linked = accounts.find((item) => item.id === 'google:' + subject || item.googleSub === subject);
    const sameEmail = !linked && email && emailVerified
      ? accounts.filter((item) => item.email === email && !item.googleSub)
        .sort((a, b) => Number(b.provider === 'email') - Number(a.provider === 'email'))[0]
      : undefined;
    const existing = linked ?? sameEmail;
    const next: StoredAccount = existing
      ? { ...existing, googleSub: subject, name: existing.name || name || 'Gezgin', email: existing.email ?? email, photo: photo ?? existing.photo }
      : { id: 'google:' + subject, name: name || 'Gezgin', email, provider: 'google', googleSub: subject, photo, createdAt: new Date().toISOString() };
    await writeAccounts([...accounts.filter((item) => item.id !== next.id), next]);
    return startSession(next);
    }
  }, [openChallenge, startSession]);

  const signOut = useCallback(async () => {
    setApiToken(undefined);
    if (account?.googleSub) await signOutOfGoogle().catch(()=>undefined);
    await AsyncStorage.removeItem(SESSION_KEY);
    setAccount(null);
    setStatus('signedOut');
  }, [account?.googleSub]);

  useEffect(() => {
    if (status !== 'signedIn' || !apiEnabled) return;
    let blocked = false;
    const unsubscribe = onAccountSuspended(() => {
      if (blocked) return;
      blocked = true;
      void signOut();
      Alert.alert('Orvian', t('Hesabın askıya alındı.'));
    });
    const check = () => {
      if (!blocked && AppState.currentState === 'active' && hasApiToken()) {
        void api('/v1/me').catch(problem=>{
          if (!blocked && problem instanceof ApiError && problem.status===401) {
            blocked=true;
            if(account) void SecureStore.deleteItemAsync(socialStoreKey(account.id)).catch(()=>undefined);
            void signOut();
          }
        });
      }
    };
    const timer = setInterval(check, 120000);
    const subscription = AppState.addEventListener('change', check);
    return () => { blocked=true; unsubscribe(); clearInterval(timer); subscription.remove(); };
  }, [status, signOut,account]);

  const revokeAppleAccess = useCallback(async () => {
    if (Platform.OS !== 'ios' || account?.provider !== 'apple' || !apiEnabled) return;
    try {
      const credential = await AppleAuthentication.signInAsync({ requestedScopes: [] });
      // Başka bir Apple kimliğiyle onaylanırsa o hesabın izni geri alınmaz.
      if (!credential.authorizationCode || credential.user !== account.id.replace(/^apple:/, '')) return;
      await api('/v1/auth/apple/revoke', { method: 'POST', auth: false, body: { authorizationCode: credential.authorizationCode }, timeoutMs: 15_000 });
    } catch {
      // Vazgeçildi ya da sunucu hazır değil: hesap yine silinir (Apple bunu da kabul eder; izin Ayarlar › Apple Kimliği'nden kaldırılabilir).
    }
  }, [account]);

  const deleteAccount = useCallback(async () => {
    // Google izni de geri alınır: bir sonraki Google girişi sıfırdan izin ister.
    if (account?.googleSub) await revokeGoogle();
    if (account) {
      await writeAccounts((await readAccounts()).filter((item) => item.id !== account.id));
      await forgetConversations(account.id).catch(() => undefined);
    }
    await AsyncStorage.removeItem(SESSION_KEY);
    setAccount(null);
    setStatus('signedOut');
  }, [account]);

  const leaveAsGuest = useCallback(async () => {
    if (!account) return;
    await keepAsGuestData(account.id).catch(() => undefined);
    if (account.googleSub) await revokeGoogle();
    await writeAccounts((await readAccounts()).filter((item) => item.id !== account.id));
    await continueAsGuest();
  }, [account, continueAsGuest]);

  const value = useMemo<AuthValue>(() => ({
    status, account, appleAvailable, googleAvailable: googleSignInAvailable, signUpWithEmail, signInWithEmail,
    loginChallenge, confirmLoginCode, resendLoginCode, cancelLoginChallenge,
    signInWithApple, signInWithGoogle, requestPasswordReset: sendPasswordReset, resetPassword, linkEmailAccount, markEmail, signOut, deleteAccount,
    confirmAge, leaveAsGuest, revokeAppleAccess, continueAsGuest, signInOpen: status === 'guest' && signInOpen, openSignIn, closeSignIn,
  }), [status, account, appleAvailable, signUpWithEmail, signInWithEmail, loginChallenge, confirmLoginCode, resendLoginCode, cancelLoginChallenge,
    signInWithApple, signInWithGoogle, sendPasswordReset, resetPassword, linkEmailAccount, markEmail, signOut, deleteAccount, confirmAge, leaveAsGuest, revokeAppleAccess,
    continueAsGuest, signInOpen, openSignIn, closeSignIn]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth, AuthProvider içinde kullanılmalı.');
  return value;
}
