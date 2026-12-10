import { requireOptionalNativeModule } from 'expo';
import { setRoutingKernels } from '../routing';
import { routingKernelsFor } from './routingKernels';
import { ABI_VERSION, type NativeCore } from './types';

/*
 * ORVIAN ÇEKİRDEĞİ (9 Aralık 2026): bütün hesap işleri YALNIZ Rust'ta (core/orvian-core), köprü modules/orvian-core.
 * JS yedeği yok. Rust kütüphanesi yalnız onu içeren bir native derlemede vardır; Expo Go'da ve eski derlemelerde
 * `coreAvailable` false olur ve uygulama açılışta "güncel sürümü kur" ekranını gösterir (App.tsx).
 */
const loaded: NativeCore | null = (() => {
  try {
    const module = requireOptionalNativeModule<NativeCore>('OrvianCore');
    return module && module.abiVersion() === ABI_VERSION ? module : null;
  } catch {
    return null;
  }
})();

/** Bu derlemede uyumlu Rust çekirdeği var mı? */
export const coreAvailable = loaded !== null;

/** Ayarlar › Hakkında'da gösterilir. */
export const coreEngine: 'rust' | 'yok' = loaded ? 'rust' : 'yok';

if (loaded) setRoutingKernels(routingKernelsFor(loaded));

/** Rust çekirdeği; yoksa açıklayıcı hata. */
export function requireCore(): NativeCore {
  if (!loaded) throw new Error('Orvian çekirdeği (Rust) yüklü değil: bu derlemede hesap çekirdeği yok.');
  return loaded;
}

export { flatPoints } from './routingKernels';
export type { NativeCore } from './types';
