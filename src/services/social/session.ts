import * as SecureStore from 'expo-secure-store';
import type { SocialUser } from './api';

/*
 * Topluluk sunucusu oturumu (erişim anahtarı + profil), uygulama hesabı başına Keychain'de.
 * SocialContext okur/yazar; e-posta ile giriş / şifre sıfırlama sunucudan anahtar alınca buraya yazar ki
 * SocialContext yeni profil açmadan o profile bağlansın.
 */
export type SocialSession = {
  token: string; user: SocialUser; avatarSource?: string;
  /** Sunucuda bu profile bağlanan Google kimliği. */ google?: string;
  /** Sunucuda bu profile bağlanan Apple kimliği. */ apple?: string;
};

export const socialStoreKey = (accountId: string) => 'orvian.social.' + accountId.replace(/[^A-Za-z0-9._-]/g, '_');

export async function readSocialSession(accountId: string): Promise<SocialSession | undefined> {
  try {
    const raw = await SecureStore.getItemAsync(socialStoreKey(accountId));
    return raw ? JSON.parse(raw) as SocialSession : undefined;
  } catch {
    return undefined;
  }
}

export async function writeSocialSession(accountId: string, value: SocialSession) {
  await SecureStore.setItemAsync(socialStoreKey(accountId), JSON.stringify(value)).catch(() => undefined);
}

/**
 * Apple girişinde gelen kimlik belgesi (identityToken). Yalnız girişten hemen sonra elde olur; SocialContext
 * sunucudaki profili Apple kimliğine bağlarken (yeni cihazda aynı profili geri almak için) bir kez kullanır.
 */
let appleToken: { subject: string; token: string } | undefined;
export function setPendingAppleToken(subject: string, token: string | null | undefined) {
  appleToken = token ? { subject, token } : undefined;
}
export function takePendingAppleToken(subject: string) {
  const value = appleToken?.subject === subject ? appleToken.token : undefined;
  if (value) appleToken = undefined;
  return value;
}
