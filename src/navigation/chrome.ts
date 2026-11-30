import { useEffect, useState } from 'react';

/** Navigasyon sırasında sekme çubuğunu gizlemek için küçük, paylaşılan durum. */
let hidden = false;
const listeners = new Set<(value: boolean) => void>();

export function setTabBarHidden(value: boolean) {
  if (hidden === value) return;
  hidden = value;
  listeners.forEach((listener) => listener(value));
}

export function useTabBarHidden() {
  const [value, setValue] = useState(hidden);
  useEffect(() => {
    listeners.add(setValue);
    return () => { listeners.delete(setValue); };
  }, []);
  return value;
}
