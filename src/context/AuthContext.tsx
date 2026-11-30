import AsyncStorage from '@react-native-async-storage/async-storage';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { Platform } from 'react-native';

/**
 * Hesaplar yalnızca bu cihazda tutulur (sunucu yok):
 *  - Apple ile Giriş: Apple'ın verdiği sabit kullanıcı kimliği saklanır; şifre yok.
 *  - E-posta: şifre asla düz metin saklanmaz; rastgele tuzla SHA-256 (çok turlu) özeti iOS Anahtar Zinciri /
 *    Android Keystore'da (expo-secure-store) durur.
 * Oturum bilgisi AsyncStorage'da. "Misafir" ile hesapsız devam edilebilir (App Store kuralı: giriş zorunlu değil).
 */
export type Account = { id: string; name: string; email?: string; provider: 'apple' | 'email'; createdAt: string };
type StoredAccount = Account & { salt?: string; hash?: string };
type Session = { mode: 'guest' } | { mode: 'account'; accountId: string };
export type AuthStatus = 'loading' | 'signedOut' | 'guest' | 'signedIn';

const ACCOUNTS_KEY = 'roamly.accounts.v1';
const SESSION_KEY = 'roamly.auth.session.v1';
const HASH_ROUNDS = 120;

async function readAccounts(): Promise<StoredAccount[]> {
  try {
    const raw = await SecureStore.getItemAsync(ACCOUNTS_KEY);
    const parsed = raw ? JSON.parse(raw) as StoredAccount[] : [];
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
  signUpWithEmail: (input: { name: string; email: string; password: string }) => Promise<Account>;
  signInWithEmail: (email: string, password: string) => Promise<Account>;
  signInWithApple: () => Promise<Account | null>;
  continueAsGuest: () => Promise<void>;
  signOut: () => Promise<void>;
  /** Hesabı ve şifre özetini bu cihazdan kalıcı olarak siler (App Store: hesap silme zorunlu). */
  deleteAccount: () => Promise<void>;
};

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [account, setAccount] = useState<Account | null>(null);
  const [appleAvailable, setAppleAvailable] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const available = Platform.OS === 'ios' ? await AppleAuthentication.isAvailableAsync().catch(() => false) : false;
      if (active) setAppleAvailable(available);
      try {
        const raw = await AsyncStorage.getItem(SESSION_KEY);
        const session = raw ? JSON.parse(raw) as Session : null;
        if (!session) { if (active) setStatus('signedOut'); return; }
        if (session.mode === 'guest') { if (active) setStatus('guest'); return; }
        const found = (await readAccounts()).find((item) => item.id === session.accountId);
        if (!found) { if (active) setStatus('signedOut'); return; }
        // Apple hesabıyla girişin iptal edilip edilmediğini sistemden sor.
        if (found.provider === 'apple' && available) {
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
    await AsyncStorage.setItem(SESSION_KEY, JSON.stringify({ mode: 'account', accountId: next.id } satisfies Session));
    const visible = publicAccount(next);
    setAccount(visible);
    setStatus('signedIn');
    return visible;
  }, []);

  const signUpWithEmail = useCallback(async ({ name, email, password }: { name: string; email: string; password: string }) => {
    const address = normalizeEmail(email);
    if (!name.trim()) throw new Error('Adını yaz.');
    if (!isValidEmail(address)) throw new Error('Geçerli bir e-posta adresi yaz.');
    if (password.length < 8) throw new Error('Şifre en az 8 karakter olmalı.');
    const accounts = await readAccounts();
    if (accounts.some((item) => item.provider === 'email' && item.email === address)) throw new Error('Bu e-postayla bu cihazda zaten bir hesap var. Giriş yap.');
    const salt = hex(Crypto.getRandomBytes(16));
    const created: StoredAccount = {
      id: 'email:' + Crypto.randomUUID(), name: name.trim(), email: address, provider: 'email',
      createdAt: new Date().toISOString(), salt, hash: await hashPassword(password, salt),
    };
    await writeAccounts([...accounts, created]);
    return startSession(created);
  }, [startSession]);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    const address = normalizeEmail(email);
    const found = (await readAccounts()).find((item) => item.provider === 'email' && item.email === address);
    // Hesap yok / şifre yanlış ayrımı yapılmaz: hangi e-postaların kayıtlı olduğu sızmasın.
    if (!found?.salt || !found.hash || !safeEqual(await hashPassword(password, found.salt), found.hash)) {
      throw new Error('E-posta veya şifre hatalı.');
    }
    return startSession(found);
  }, [startSession]);

  const signInWithApple = useCallback(async () => {
    try {
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
      });
      const id = 'apple:' + credential.user;
      const accounts = await readAccounts();
      const existing = accounts.find((item) => item.id === id);
      // Apple, ad ve e-postayı yalnızca ilk girişte verir; sonraki girişlerde saklanan bilgi kullanılır.
      const given = [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(' ');
      const next: StoredAccount = existing
        ? { ...existing, name: given || existing.name, email: credential.email ?? existing.email }
        : { id, name: given || 'Gezgin', email: credential.email ?? undefined, provider: 'apple', createdAt: new Date().toISOString() };
      await writeAccounts([...accounts.filter((item) => item.id !== id), next]);
      return startSession(next);
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && (error as { code?: string }).code === 'ERR_REQUEST_CANCELED') return null;
      throw new Error('Apple ile giriş tamamlanamadı. Tekrar dene.');
    }
  }, [startSession]);

  const continueAsGuest = useCallback(async () => {
    await AsyncStorage.setItem(SESSION_KEY, JSON.stringify({ mode: 'guest' } satisfies Session));
    setAccount(null);
    setStatus('guest');
  }, []);

  const signOut = useCallback(async () => {
    await AsyncStorage.removeItem(SESSION_KEY);
    setAccount(null);
    setStatus('signedOut');
  }, []);

  const deleteAccount = useCallback(async () => {
    if (account) await writeAccounts((await readAccounts()).filter((item) => item.id !== account.id));
    await AsyncStorage.removeItem(SESSION_KEY);
    setAccount(null);
    setStatus('signedOut');
  }, [account]);

  const value = useMemo<AuthValue>(() => ({
    status, account, appleAvailable, signUpWithEmail, signInWithEmail, signInWithApple, continueAsGuest, signOut, deleteAccount,
  }), [status, account, appleAvailable, signUpWithEmail, signInWithEmail, signInWithApple, continueAsGuest, signOut, deleteAccount]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth, AuthProvider içinde kullanılmalı.');
  return value;
}
