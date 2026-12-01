// Navigasyon motoru src/routing/engine.ts'e taşındı. Bu dosya eski içe aktarmalar için köprüdür.
export { bearingBetween, buildNav, followZoom, isOffRoute, locate, maneuverDistance, progressAt } from '../routing';
export type { LocateContext, NavModel, NavProgress } from '../routing';
