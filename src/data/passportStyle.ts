export const passportCovers = {
  coast: { label: 'Kıyı', ink: '#195F59', dark: '#163C36', paper: '#EFF5EF' },
  trail: { label: 'Patika', ink: '#416143', dark: '#303C25', paper: '#F1F3E7' },
  stone: { label: 'Kumtaşı', ink: '#8D4A30', dark: '#573020', paper: '#FBF0E4' },
  illustrated: { label: 'Ege Rüyası', ink: '#5F45BD', dark: '#2E2258', paper: '#F3EDFF' },
};

export const passportFrames = {
  classic: 'Klasik',
  stamp: 'Pul',
  ring: 'Halka',
  archive: 'Arşiv',
};

export type PassportCoverId = keyof typeof passportCovers;
export type PassportFrameId = keyof typeof passportFrames;
export type PassportStyle = { cover: PassportCoverId; frame: PassportFrameId };

export const defaultPassportStyle: PassportStyle = { cover: 'coast', frame: 'classic' };

export function normalizePassportStyle(value: unknown): PassportStyle {
  if (!value || typeof value !== 'object') return defaultPassportStyle;
  const { cover, frame } = value as Partial<PassportStyle>;
  return {
    cover: typeof cover === 'string' && Object.prototype.hasOwnProperty.call(passportCovers, cover) ? cover : defaultPassportStyle.cover,
    frame: typeof frame === 'string' && Object.prototype.hasOwnProperty.call(passportFrames, frame) ? frame : defaultPassportStyle.frame,
  };
}
