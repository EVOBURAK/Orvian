// Match the server's ASCII handle alphabet without clipping a pasted @name.
export function normalizeHandle(value:string) {
  return value.trim().replace(/^@/,'').toLowerCase().replace(/ı/g,'i')
    .normalize('NFD').replace(/[\u0300-\u036f]/g,'');
}
export function handleIssue(handle:string) {
  if(!handle)return '';
  if(/[^a-z0-9_.]/.test(handle))return 'Yalnızca harf, rakam, nokta ve alt çizgi kullan.';
  if(handle.length<3 || handle.length>18)return 'Kullanıcı adın 3–18 karakter olmalı.';
  if(!/^[a-z0-9].*[a-z0-9]$/.test(handle))return 'Harf veya rakamla başla ve bitir.';
  return '';
}
export const cleanDisplayName=(name:string)=>name.normalize('NFC').replace(/\s+/g,' ').trim();
