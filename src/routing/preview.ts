import type { NavModel } from './engine';
import type { RouteMode } from './types';

/**
 * ROTA ÖNİZLEMESİ — rotayı yola çıkmadan izletir: konum GPS'ten değil rotanın kendisinden gelir (session.preview).
 * Dönüşlere yaklaşırken gerçeğe yakın hızla ilerler; uzun düz yollar birkaç saniyede geçilir (450 km'lik yol 5 saat sürmez).
 * `speed` ekranda gösterilen hızdır; işaretin haritadaki ilerleyişi bundan hızlıdır.
 */
type Pace = { min: number; max: number; times: number; near: number };
const DRIVE: Pace = { min: 6, max: 33, times: 2, near: 350 };
const CYCLE: Pace = { min: 3, max: 7, times: 3, near: 180 };
const WALK: Pace = { min: 1.1, max: 1.5, times: 6, near: 110 };
/** Düz yolun dönüşe `near` kalana kadarki kısmı bu kadar adımda erir. */
const SKIP_STEPS = 5;

export function previewStep(model: NavModel, along: number, mode: RouteMode, seconds = 1): { along: number; speed: number } {
  const pace = mode === 'Araç' ? DRIVE : mode === 'Bisiklet' ? CYCLE : WALK;
  const { steps, stepStarts, total } = model;
  let index = 0;
  while (index + 1 < stepStarts.length && stepStarts[index + 1] <= along) index += 1;
  const turn = stepStarts[index + 1] ?? total;
  const step = steps[index];
  const usual = step && step.durationSeconds > 0 ? step.distanceMeters / step.durationSeconds : model.duration > 0 ? total / model.duration : pace.min;
  const left = Math.max(0, turn - along);
  const cruise = Math.max(pace.min, Math.min(pace.max, usual));
  // Kavşağa girerken yavaşla (son düzlük: varış).
  const speed = left < pace.near / 4 ? Math.max(pace.min, cruise * 0.6) : cruise;
  const move = speed * pace.times * seconds;
  const skip = left > pace.near ? Math.min(left - pace.near, ((left - pace.near) / SKIP_STEPS) * seconds) : 0;
  return { along: Math.min(total, along + Math.max(move, skip)), speed };
}
