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
export { compareRoutes, distinctRoutes, rankRoutes, routeCost, splitRoutes, verifyRoutes } from './choice';
export { osrmRoutes } from './providers/osrm';
export { setOsrmEndpoint, setValhallaEndpoint } from './providers/endpoint';
export { valhallaRoutes } from './providers/valhalla';
export { avoidsUnpaved, edgeSpeed, roadProfile, setAvoidUnpaved } from './roads';
export type { RoadSummary } from './roads';
export { resetServices, serviceDown } from './health';
export { resetQueue } from './queue';
export * from './session';
export { previewStep } from './preview';
export { learnPace, PaceTracker } from './eta';
export { camerasAlongRoute, learnCameras, speedCameraCount } from './cameras';
export type { FoundCamera } from './cameras';
export { hazardAhead, hazardKindOf, hazardsAlongRoute } from './hazards';
export type { HazardKind, HazardNode, RouteHazard } from './hazards';
export { clusterAlong, snapAlongRoute } from './along';
export { bestStopOrder, orderStops, travelMatrix } from './matrix';
export { driveTable, TABLE_MAX_TARGETS } from './table';
export type { DriveTable } from './table';
export { setHomeCountry } from './homeland';
export { setRoutingKernels } from './kernels';
export type { RoutingKernels } from './kernels';
export { ARRIVAL_SNAP_OK_METERS, chooseArrival } from './arrival';
export type { ArrivalChoice } from './arrival';
export type { TravelMatrix } from './matrix';
export type { Snapped } from './along';
