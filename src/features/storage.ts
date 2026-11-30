import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Araçlar için küçük, cihazda kalıcı durum. Her araç kendi anahtarını kullanır (roamly.tool.*).
 * İlk okuma bitene kadar `loaded` false; yazmalar sıraya alınır, son değer kazanır.
 */
const memory = new Map<string, unknown>();

export function useStored<T>(key: string, initial: T) {
  const storageKey = 'roamly.tool.' + key;
  const [value, setValue] = useState<T>(() => (memory.has(storageKey) ? memory.get(storageKey) as T : initial));
  const [loaded, setLoaded] = useState(memory.has(storageKey));
  const latest = useRef(value);
  latest.current = value;

  useEffect(() => {
    if (memory.has(storageKey)) {
      setValue(memory.get(storageKey) as T);
      setLoaded(true);
      return;
    }
    let active = true;
    AsyncStorage.getItem(storageKey).then((raw) => {
      if (!active) return;
      if (memory.has(storageKey)) {
        setValue(memory.get(storageKey) as T);
      } else if (raw) {
        try {
          const parsed = JSON.parse(raw) as T;
          memory.set(storageKey, parsed);
          setValue(parsed);
        } catch { /* bozuk kayıt yok sayılır */ }
      }
      setLoaded(true);
    }).catch(() => { if (active) setLoaded(true); });
    return () => { active = false; };
  }, [storageKey]);

  const update = useCallback((next: T | ((current: T) => T)) => {
    const resolved = typeof next === 'function' ? (next as (current: T) => T)(latest.current) : next;
    latest.current = resolved;
    memory.set(storageKey, resolved);
    setValue(resolved);
    setLoaded(true);
    AsyncStorage.setItem(storageKey, JSON.stringify(resolved)).catch(() => undefined);
  }, [storageKey]);

  return [value, update, loaded] as const;
}

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/** Tüm araç verilerini siler (Ayarlar › Tüm verileri sıfırla ile birlikte çağrılabilir). */
export async function clearToolData() {
  memory.clear();
  const keys = await AsyncStorage.getAllKeys();
  await AsyncStorage.multiRemove(keys.filter((item) => item.startsWith('roamly.tool.')));
}
