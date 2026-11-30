import { useCallback, useState } from 'react';
import { Alert, Linking, Platform } from 'react-native';
import { places } from '../data/places';
import { allCachedPlaces } from '../services/placeCache';
import { matchVisitedPlaces, pickTimelineFile, provincesFromPoints } from '../services/timelineImport';
import { useDiscovery } from './DiscoveryContext';

/** Google Haritalar'da Zaman Çizelgesi dışa aktarma adımları (Apple Haritalar geçmişi uygulamalara açık değildir). */
export const timelineSteps = Platform.OS === 'ios'
  ? 'iPhone: Google Haritalar › profil fotoğrafın › Zaman Çizelgen › sağ üstte ⋯ › Konum ve gizlilik ayarları › Zaman Çizelgesi verilerini dışa aktar. Dosyayı Dosyalar\'a kaydet, sonra burada seç.'
  : 'Android: Ayarlar › Konum › Konum hizmetleri › Zaman Çizelgesi › Zaman Çizelgesi verilerini dışa aktar. Dosyayı kaydet, sonra burada seç.';

export function useTimelineImport() {
  const { catalogPlaces, userPlaces, importTravel } = useDiscovery();
  const [busy, setBusy] = useState(false);

  const run = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await pickTimelineFile();
      if (!result) return;
      const cached = await allCachedPlaces();
      const candidates = [...new Map([...places, ...catalogPlaces, ...userPlaces, ...cached].map((place) => [place.id, place])).values()];
      const visitedIds = matchVisitedPlaces(result.kept, candidates);
      const provinces = provincesFromPoints(result.kept);
      importTravel(result.kept, visitedIds);
      Alert.alert(
        'Zaman Çizelgesi aktarıldı',
        `${result.total.toLocaleString('tr-TR')} kayıttan ${result.kept.length.toLocaleString('tr-TR')} farklı nokta işlendi.\n\n`
          + `• ${provinces.size} il pasaportuna eklendi\n• ${visitedIds.length} yer “gidildi” olarak işaretlendi`
          + (result.abroad ? `\n• ${result.abroad} nokta yurt dışında` : '')
          + '\n\nDosya yalnızca telefonunda işlendi, hiçbir yere gönderilmedi.',
      );
    } catch (error) {
      Alert.alert('İçe aktarılamadı', error instanceof Error ? error.message : 'Dosya okunamadı.');
    } finally {
      setBusy(false);
    }
  }, [busy, catalogPlaces, userPlaces, importTravel]);

  const start = useCallback(() => {
    Alert.alert('Google Zaman Çizelgesi', timelineSteps, [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Google Haritalar\'ı aç', onPress: () => { Linking.openURL(Platform.OS === 'ios' ? 'comgooglemaps://' : 'https://www.google.com/maps/timeline').catch(() => Linking.openURL('https://www.google.com/maps')); } },
      { text: 'Dosyayı seç', style: 'default', onPress: () => { void run(); } },
    ]);
  }, [run]);

  return { start, busy };
}
