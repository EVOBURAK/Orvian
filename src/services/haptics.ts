// Dokunsal geri bildirim noktaları. Şu an sessiz: ek paket gerektirmez, uygulama her ortamda açılır.
// Titreşimi açmak için: `npx expo install expo-haptics`, sonra aşağıdaki işlevleri expo-haptics çağrılarıyla doldur.
const noop = () => undefined;

export const haptics = {
  /** Sekme, filtre veya seçim değişimi. */
  selection: noop,
  /** Kaydet, beğen, durak ekle gibi hafif dokunuşlar. */
  light: noop,
  /** Belirgin bir eylem: rota hesapla, keşif ekle. */
  medium: noop,
  success: noop,
  warning: noop,
  error: noop,
};
