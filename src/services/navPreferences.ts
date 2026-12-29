import { useEffect } from 'react';
import { useStored } from '../features/storage';
import { setAvoidUnpaved as applyAvoidUnpaved } from '../routing';
import { defaultVehicle } from './tripInsights';
import type { Vehicle } from './tripInsights';

/*
 * NAVİGASYON AYARLARI (15 Aralık 2026). Ayarlar › Rota ve navigasyon › Navigasyon ile navigasyon ekranı aynı
 * anahtarları okur (roamly.tool.nav.*; useStored bellekte paylaşır, biri değiştirince öteki de görür).
 * Yol üstü hizmet anonsları (akaryakıt, şarj, mola) varsayılan KAPALI: kullanıcı isteği, elle açılır.
 */
export type MapDensity = 'sade' | 'normal' | 'yogun';

export function useNavPreferences() {
  const [serviceAlerts, setServiceAlerts] = useStored('nav.serviceAlerts', false);
  const [routeServices, setRouteServices] = useStored('nav.routeServices', false);
  const [cameraAlerts, setCameraAlerts] = useStored('nav.cameraAlerts', true);
  const [speedWarning, setSpeedWarning] = useStored('nav.speedWarning', true);
  const [signalAlerts, setSignalAlerts] = useStored('nav.signalAlerts', true);
  const [reportAlerts, setReportAlerts] = useStored('nav.reportAlerts', true);
  const [trafficAlerts, setTrafficAlerts] = useStored('nav.trafficAlerts', true);
  const [fasterRoutes, setFasterRoutes] = useStored('nav.fasterRoutes', true);
  const [tunnelMode, setTunnelMode] = useStored('nav.tunnelMode', true);
  const [northUpDefault, setNorthUpDefault] = useStored('nav.northUpDefault', false);
  const [autoArrive, setAutoArrive] = useStored('nav.autoArrive', true);
  const [speedTolerance, setSpeedTolerance] = useStored<number>('nav.speedTolerance', 3);
  // Toprak yoldan kaçın (24 Aralık 2026): rota modülü ayar okumaz, buradan verilir. Sonraki hesapta geçerli olur.
  const [avoidUnpaved, setAvoidUnpaved] = useStored('nav.avoidUnpaved', true);
  useEffect(() => { applyAvoidUnpaved(avoidUnpaved); }, [avoidUnpaved]);
  return {
    serviceAlerts, setServiceAlerts,
    routeServices, setRouteServices,
    cameraAlerts, setCameraAlerts,
    speedWarning, setSpeedWarning,
    signalAlerts, setSignalAlerts,
    reportAlerts, setReportAlerts,
    trafficAlerts, setTrafficAlerts,
    fasterRoutes, setFasterRoutes,
    tunnelMode, setTunnelMode,
    northUpDefault, setNorthUpDefault,
    autoArrive, setAutoArrive,
    speedTolerance, setSpeedTolerance,
    avoidUnpaved, setAvoidUnpaved,
  };
}

/**
 * Rota çizgisinin rengi (28 Aralık 2026, kullanıcı isteği): standart mavi, Ayarlar › Rota ve navigasyon › Rota rengi'nden
 * değişir. Navigasyonda koyu yeşildi; koyu yeşil arazinin içinde kayboluyordu. `day`: planlamadaki açık harita, `night`:
 * navigasyonun koyu haritası. Turuncu ve kırmızı listede yok: rota üstünde trafik yoğunluğunu gösteriyorlar.
 */
export type RouteColorId = 'mavi' | 'mor' | 'turkuaz' | 'yesil' | 'pembe';
export const routeColors: Record<RouteColorId, { label: string; day: string; night: string }> = {
  mavi: { label: 'Mavi', day: '#0A6CFF', night: '#2F9BFF' },
  mor: { label: 'Mor', day: '#7A2EFF', night: '#A06BFF' },
  turkuaz: { label: 'Turkuaz', day: '#0086B3', night: '#14D3FF' },
  yesil: { label: 'Yeşil', day: '#00934A', night: '#12E27C' },
  pembe: { label: 'Pembe', day: '#D6247F', night: '#FF62BB' },
};
export function useRouteColor() {
  const [stored, setStored] = useStored<RouteColorId>('nav.routeColor', 'mavi');
  return [routeColors[stored] ? stored : 'mavi', setStored] as const;
}

/**
 * Navigasyonun görünümü (28 Aralık 2026, kullanıcı isteği): koyu standarttır. Telefon iki kez sallanınca ya da Ayarlar'dan
 * açık temaya geçer; son seçim hatırlanır. Yalnız navigasyonu etkiler, keşif ve planlama haritası aynı kalır.
 */
export type NavTheme = 'koyu' | 'acik';
export function useNavTheme() {
  const [stored, setStored] = useStored<NavTheme>('nav.theme', 'koyu');
  return [stored === 'acik' ? 'acik' : 'koyu', setStored] as const;
}
/** Navigasyonda telefonu iki kez sallayınca tema değişsin mi. */
export const useNavThemeShake = () => useStored('nav.themeShake', true);

/** Haritadaki yer işareti yoğunluğu (Ayarlar › Harita ve Katmanlar paneli aynı anahtar). */
export function useMapDensity() {
  return useStored<MapDensity>('map.density', 'normal');
}

/**
 * Ekranda en çok kaç yer işareti. 15 Aralık: sayılar artırıldı (eski: iOS 30/70, Android 36/100).
 * iOS'ta her işaret canlı bir yerel görünüm, bu yüzden Android'den düşük.
 */
export function pinLimitFor(density: MapDensity, ios: boolean) {
  if (ios) return density === 'sade' ? 30 : density === 'normal' ? 55 : 95;
  return density === 'sade' ? 36 : density === 'normal' ? 70 : 130;
}

/** Aracım (yakıt türü, tüketim, birim fiyat): rota panelindeki yakıt/enerji tahmini. Ayarlar › Rota ve navigasyon › Aracım. */
export function useVehicle() {
  return useStored<Vehicle>('nav.vehicle', defaultVehicle);
}
