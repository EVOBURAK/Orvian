// Sabit Türkçe katalog etiketleri için Hermes'te her çağrıda ICU kurma maliyetini önler.
export function lowerTr(value: string) {
  return value.replace(/I\u0307|\u0130/g, 'i').replace(/I/g, 'ı').toLowerCase();
}

export function upperTr(value: string) {
  return value.replace(/i/g, 'İ').toUpperCase();
}
