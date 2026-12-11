import { api } from './api';
import type { SocialUser } from './api';

/*
 * E-posta hesabının sunucu tarafı (server/api, /v1/auth/email/*). Şifre sunucuda PBKDF2 özetiyle saklanır;
 * doğrulama ve şifre sıfırlama kodları noreply@evocorp.dev adresinden gelir. Böylece başka cihazdan e-postayla
 * girilebilir ve şifre unutulunca sıfırlanabilir.
 */
export type EmailAuthResult = { user: SocialUser; token?: string; verified: boolean; restored?: boolean };
/** Şifre doğru ama giriş kodu gerekiyor (kod e-postaya gönderildi). 11 Aralık 2026'dan beri her girişte. */
export type CodeRequired = { codeRequired: true };
export const needsCode = (value: unknown): value is CodeRequired => Boolean(value && (value as CodeRequired).codeRequired);

/** Yeni hesap ya da (Bearer verilirse) var olan profile e-posta bağlama. */
export function registerEmail(input: { email: string; password: string; name: string }, bearer?: string) {
  return api<EmailAuthResult | CodeRequired>('/v1/auth/email/register', { method: 'POST', body: input, auth: Boolean(bearer), bearer, timeoutMs: 15_000 });
}

/** Kodsuz: şifreyi denetler ve giriş kodunu e-postaya gönderir. Kodla: oturum anahtarını verir. */
export function loginEmail(email: string, password: string): Promise<CodeRequired>;
export function loginEmail(email: string, password: string, code: string): Promise<EmailAuthResult & { token: string }>;
export function loginEmail(email: string, password: string, code?: string) {
  return api<(EmailAuthResult & { token: string }) | CodeRequired>('/v1/auth/email/login',
    { method: 'POST', body: code === undefined ? { email, password } : { email, password, code }, auth: false, timeoutMs: 15_000 });
}

/** Sıfırlama kodu gönderir (e-posta kayıtlı değilse de "gönderildi" döner). */
export function requestPasswordReset(email: string) {
  return api<{ ok: true }>('/v1/auth/email/reset', { method: 'POST', body: { email }, auth: false });
}

export function finishPasswordReset(email: string, code: string, password: string) {
  return api<EmailAuthResult & { token: string }>('/v1/auth/email/reset', { method: 'POST', body: { email, code, password }, auth: false, timeoutMs: 15_000 });
}

export function emailStatus(bearer?: string) {
  return api<{ email: string | null; verified: boolean }>('/v1/auth/email', { bearer });
}

/** Kod olmadan: doğrulama kodu gönder. Kodla: doğrula. */
export function verifyEmail(code?: string, bearer?: string) {
  return api<{ verified: boolean; sent?: boolean }>('/v1/auth/email/verify', { method: 'POST', body: code === undefined ? {} : { code }, bearer });
}
