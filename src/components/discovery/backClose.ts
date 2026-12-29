/** Android geri tuşu önce açık keşif anını kapatır (pencere içindeyken tuş pencereye gider, components/Modal sorar). */
let close: (() => void) | undefined;
export function holdDiscoveryBack(next: () => void) {
  close = next;
  return () => { if (close === next) close = undefined; };
}
export function closeDiscoveryMoment() {
  if (!close) return false;
  close();
  return true;
}
