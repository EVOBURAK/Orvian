import { Directory, File, Paths } from 'expo-file-system';
import { Platform, TurboModuleRegistry } from 'react-native';
import type * as GoogleSignInModule from '@react-native-google-signin/google-signin';
import { t } from '../i18n';

/*
 * GOOGLE İLE GİRİŞ (8 Aralık 2026) — @react-native-google-signin/google-signin (ücretsiz "Original" modül).
 *  - iOS: Google'ın kendi oturum sayfası (ASWebAuthenticationSession), Android: Google Play Hizmetleri hesap seçici.
 *  - Yerel modül olduğu için Expo Go'da ve paket eklenmeden önceki derlemelerde YOKTUR: modül bulunmazsa düğme
 *    "kullanılamıyor" olur, uygulama çökmez (paket yalnız modül varken `require` edilir).
 *  - İstemci kimlikleri .env / EAS ortamında: EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID (kimlik belgesinin `aud` değeri,
 *    sunucu bunu doğrular) ve iOS için EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID. Android istemcisi paket adı + SHA-1 ile
 *    Google Cloud'da eşleşir, uygulamaya kimlik verilmez.
 *  - Google kimlik belgesi (ID token) yalnız bellekte tutulur; cihazda kalıcı saklanmaz.
 */
export type GoogleIdentity = {
  /** Google hesabının değişmez kimliği (`sub`). */
  subject: string;
  name?: string;
  email?: string;
  /** Google e-postayı doğruladıysa true: yalnız o zaman aynı e-postalı yerel hesapla eşleştirilir. */
  emailVerified: boolean;
  photo?: string;
  idToken?: string;
};

type Library = typeof GoogleSignInModule;

const clientIdPattern = /^[\w-]+\.apps\.googleusercontent\.com$/;
const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim() ?? '';
const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim() ?? '';

function nativeModulePresent() {
  try {
    return Boolean(TurboModuleRegistry.get('RNGoogleSignin'));
  } catch {
    return false;
  }
}

export const googleSignInAvailable = (Platform.OS === 'ios' || Platform.OS === 'android')
  && clientIdPattern.test(webClientId)
  && (Platform.OS !== 'ios' || clientIdPattern.test(iosClientId))
  && nativeModulePresent();

let library: Library | undefined;
function google(): Library {
  if (!googleSignInAvailable) throw new Error(t('Google ile giriş bu sürümde hazır değil.'));
  if (!library) {
    // Yalnız yerel modül varken yüklenir; aksi halde paket açılışta hata fırlatırdı.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    library = require('@react-native-google-signin/google-signin') as Library;
    library.GoogleSignin.configure({
      webClientId,
      ...(Platform.OS === 'ios' ? { iosClientId } : {}),
      scopes: ['email', 'profile'],
      profileImageSize: 256,
    });
  }
  return library;
}

/** JWT gövdesini okur (imza doğrulaması sunucuda yapılır; burada yalnız süre ve e-posta onayı için). */
function claimsOf(idToken: string | null | undefined): { exp?: number; email_verified?: boolean; email?: string } {
  if (!idToken) return {};
  try {
    const part = idToken.split('.')[1] ?? '';
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (part.length % 4)) % 4);
    const binary = globalThis.atob(base64);
    const text = decodeURIComponent(Array.from(binary, (char) => '%' + char.charCodeAt(0).toString(16).padStart(2, '0')).join(''));
    return JSON.parse(text) as { exp?: number; email_verified?: boolean; email?: string };
  } catch {
    return {};
  }
}

let cached: { idToken: string; expiresAt: number } | undefined;
function remember(idToken: string | null | undefined) {
  const exp = claimsOf(idToken).exp;
  cached = idToken && exp ? { idToken, expiresAt: exp * 1000 } : undefined;
}

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined);

let pending: Promise<GoogleIdentity | null> | undefined;

async function authorize(): Promise<GoogleIdentity | null> {
  const { GoogleSignin, isErrorWithCode, isSuccessResponse, statusCodes } = google();
  try {
    if (Platform.OS === 'android') await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const response = await GoogleSignin.signIn();
    if (!isSuccessResponse(response)) return null;
    const { idToken, user } = response.data;
    const subject = text(user.id);
    if (!subject || !idToken) throw new Error(t('Google kimliği eksik'));
    remember(idToken);
    const claims = claimsOf(idToken);
    const name = text(user.name) ?? [text(user.givenName), text(user.familyName)].filter(Boolean).join(' ');
    return {
      subject, idToken, name: name || undefined,
      email: text(user.email)?.toLocaleLowerCase('en-US'),
      // Google hesabı e-postası, belgede açıkça "doğrulanmadı" denmedikçe doğrulanmış sayılır.
      emailVerified: claims.email_verified !== false && Boolean(text(user.email)),
      photo: text(user.photo),
    };
  } catch (error) {
    if (isErrorWithCode(error)) {
      if (error.code === statusCodes.SIGN_IN_CANCELLED || error.code === statusCodes.IN_PROGRESS) return null;
      if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        throw new Error(t('Google ile giriş için Google Play Hizmetleri gerekli. Güncelleyip tekrar dene.'));
      }
      // 10 = DEVELOPER_ERROR: bu APK'nın imzası (paket adı + SHA-1) Google Cloud'da Android istemcisi olarak kayıtlı
      // değil. Bağlantı sorunu değildir; tekrar denemek işe yaramaz.
      if (Platform.OS === 'android' && String(error.code) === '10') {
        throw new Error(t('Google ile giriş bu sürümde henüz açık değil. E-postanla devam edebilirsin.'));
      }
    }
    throw new Error(t('Google ile giriş tamamlanamadı. Bağlantını kontrol edip tekrar dene.'));
  }
}

/** Google hesap seçiciyi açar. Vazgeçilirse null. */
export function signInWithGoogle(): Promise<GoogleIdentity | null> {
  if (!googleSignInAvailable) return Promise.reject(new Error(t('Google ile giriş bu sürümde hazır değil.')));
  pending ??= authorize().finally(() => { pending = undefined; });
  return pending;
}

/**
 * Topluluk sunucusuna gönderilecek taze Google kimlik belgesi. Elde süresi dolmamış belge yoksa sessiz giriş
 * (kullanıcıya bir şey göstermeden) denenir. Google oturumu yoksa undefined.
 */
export async function googleIdToken(): Promise<string | undefined> {
  if (!googleSignInAvailable) return undefined;
  if (cached && cached.expiresAt - Date.now() > 120_000) return cached.idToken;
  try {
    const { GoogleSignin } = google();
    const response = await GoogleSignin.signInSilently();
    if (response.type !== 'success') return undefined;
    remember(response.data.idToken);
    return response.data.idToken ?? undefined;
  } catch {
    return undefined;
  }
}

/** Uygulamadan çıkışta: Google oturumunu kapatır (bir sonraki girişte hesap yeniden seçilir). */
export async function signOutOfGoogle() {
  cached = undefined;
  if (!googleSignInAvailable) return;
  try {
    const { GoogleSignin } = google();
    if (GoogleSignin.hasPreviousSignIn()) await GoogleSignin.signOut();
  } catch { /* oturum zaten kapalı */ }
}

/** Hesap silinirken: Orvian'a verilen Google iznini geri alır ve oturumu kapatır. */
export async function revokeGoogle() {
  cached = undefined;
  if (!googleSignInAvailable) return;
  try {
    const { GoogleSignin } = google();
    if (!GoogleSignin.hasPreviousSignIn()) return;
    await GoogleSignin.revokeAccess().catch(() => undefined);
    await GoogleSignin.signOut();
  } catch { /* oturum zaten kapalı */ }
}

/** Google profil fotoğrafını uygulamanın fotoğraf klasörüne indirir (profil fotoğrafı yerel dosya olarak tutulur). */
export async function downloadGooglePhoto(url: string): Promise<string | undefined> {
  if (!/^https:\/\/[\w.-]+\.googleusercontent\.com\//.test(url)) return undefined;
  try {
    const folder = new Directory(Paths.document, 'roamly-photos');
    folder.create({ idempotent: true, intermediates: true });
    const destination = new File(folder, 'google-' + Date.now() + '-' + Math.random().toString(36).slice(2, 9) + '.jpg');
    const file = await File.downloadFileAsync(url, destination);
    return file.uri;
  } catch {
    return undefined;
  }
}
