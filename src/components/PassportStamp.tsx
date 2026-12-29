import { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { useDiscovery } from '../context/DiscoveryContext';
import { cityForPlace } from '../data/cityBadges';
import { places as seedPlaces } from '../data/places';
import type { Place } from '../data/places';
import { provinces } from '../data/provinces';
import { currentLocale, t, tx } from '../i18n';
import { isGuest } from '../services/accountGate';
import { provincesFromPoints } from '../services/timelineImport';
import { DiscoveryMoment } from './discovery/DiscoveryMoment';
import type { Discovery } from './discovery/DiscoveryMoment';
import { DiscoveryTeaser } from './discovery/DiscoveryTeaser';

/*
 * "Gittim" anı: yer sisin altından çıkar, pasaporta damgalanır (components/discovery/DiscoveryMoment).
 *
 * Birden çok sunucu (host) olabilir: uygulama kökünde bir tane, açık sayfaların (Modal) içinde birer tane.
 * An en son açılan sunucuda çizilir; yoksa Modal'ın arkasında kalıp görünmezdi.
 */
type Show = Discovery & {
  /** Kendiliğinden gelen keşif: önce küçük kart, dokununca an açılır. */ teaser?: boolean;
  onIgnored?: () => void;
};

const hosts: Array<(show: Show) => void> = [];
let counter = 0;

export type CelebrateOptions = {
  /** Konumdan kendiliğinden işlendi: ekranı kaplamadan önce küçük kartla haber ver. */ teaser?: boolean;
  /** Yanlış yer işlendiyse geri alma. */ onUndo?: () => void;
  /** Küçük karta dokunulmadı. */ onIgnored?: () => void;
};

/**
 * Bir yer "gidildi" olarak işaretlenmeden HEMEN ÖNCE çağır (yeni şehir olup olmadığı eski listeye göre bulunur).
 * Zaten gidilmiş bir yerin işareti kaldırılıyorsa hiçbir şey yapmaz. An gösterildiyse true döner.
 */
export function useVisitCelebration() {
  const { visitedPlaceIds, catalogPlaces, userPlaces, travelPoints } = useDiscovery();
  return (place: Place, options: CelebrateOptions = {}) => {
    // Üye olmadan ziyaret işlenmez (hesap kartı açılır): damga da basılmaz.
    const host = hosts[hosts.length - 1];
    if (!host || visitedPlaceIds.includes(place.id) || isGuest()) return false;
    const city = cityForPlace(place);
    const lookup = new Map([...seedPlaces, ...userPlaces, ...catalogPlaces].map((item) => [item.id, item]));
    const timeline = provincesFromPoints(travelPoints);
    const plates = new Set(provinces.filter((item) => timeline.has(item.name)).map((item) => item.plate));
    let inCity = 1;
    for (const id of visitedPlaceIds) {
      const other = lookup.get(id);
      const otherCity = other && cityForPlace(other);
      if (!otherCity) continue;
      if (otherCity.plate) plates.add(otherCity.plate);
      if (city && otherCity.id === city.id) inCity += 1;
    }
    const newCity = Boolean(city) && inCity === 1;
    if (city?.plate) plates.delete(city.plate);
    host({ ...options, id: ++counter, place, city: city && { name: city.name, plate: city.plate }, newCity, inCity,
      total: visitedPlaceIds.length + 1, provinces: [...plates],
      date: new Date().toLocaleDateString(currentLocale(), { day: 'numeric', month: 'long', year: 'numeric' }) });
    AccessibilityInfo.announceForAccessibility(t('Pasaportuna damgalandı') + ': ' + tx(place.name) + (newCity && city ? '. ' + t('Yeni şehir rozeti') + ': ' + tx(city.name) : ''));
    return true;
  };
}

/** `still`: aşağı kaydırınca kapanan iOS sayfasının içi; orada silme hareketi sayfayı sürükler, sis kendiliğinden dağılır. */
export function PassportStampHost({ still }: { still?: boolean }) {
  const [found, setFound] = useState<Show | null>(null);
  useEffect(() => {
    hosts.push(setFound);
    return () => {
      const index = hosts.lastIndexOf(setFound);
      if (index >= 0) hosts.splice(index, 1);
    };
  }, []);
  const done = useCallback(() => setFound(null), []);
  const open = useCallback(() => setFound((now) => now && { ...now, teaser: false }), []);
  const ignored = useCallback(() => { found?.onIgnored?.(); setFound(null); }, [found]);
  if (!found) return null;
  return found.teaser ? <DiscoveryTeaser key={found.id} found={found} onOpen={open} onIgnored={ignored} />
    : <DiscoveryMoment key={found.id} found={found} still={still} onDone={done} />;
}
