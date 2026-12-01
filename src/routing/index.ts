/**
 * ROTA MODÜLÜ (src/routing) — uygulamanın geri kalanından bağımsız rota ve navigasyon sistemi.
 *  - providers/: OSRM ve Valhalla istemcileri (şerit, tabela yönü, çıkış numarası dahil)
 *  - planner:    servis seçimi, yedekler, alternatifler, ücret bilgisi
 *  - engine:     konumu rotaya oturtma, kalan mesafe/süre, sıradaki manevra, rotadan çıkış
 *  - session:    navigasyon oturumu (React'siz durum makinesi): yeniden rota, varış, radar, daha hızlı yol
 *  - cameras:    rota üstündeki hız radarları (OSM)
 *  - along:      noktaları rotaya oturtma (trafik ışıkları vb.), kavşak kümeleme
 * Kural: bu klasör yalnız kendi içinden içe aktarır. Denetim: `npm run check:routing`. Test: `npm run test:routing`.
 */
export * from './types';
export * from './geo';
export * from './format';
export * from './maneuvers';
export * from './engine';
export * from './planner';
export { osrmRoutes } from './providers/osrm';
export { setValhallaEndpoint, valhallaRoutes } from './providers/valhalla';
export * from './session';
export { camerasAlongRoute, speedCameraCount } from './cameras';
export { clusterAlong, snapAlongRoute } from './along';
export type { Snapped } from './along';
