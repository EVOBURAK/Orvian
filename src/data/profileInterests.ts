import type { IconName } from '../icons';

export const profileInterestOptions = [
  { id: 'nature', label: 'Doğa', icon: 'leaf-outline' },
  { id: 'history', label: 'Tarih', icon: 'business-outline' },
  { id: 'food', label: 'Lezzet', icon: 'restaurant-outline' },
  { id: 'coast', label: 'Sahil', icon: 'water-outline' },
  { id: 'camping', label: 'Kamp', icon: 'bonfire-outline' },
  { id: 'city', label: 'Şehir', icon: 'storefront-outline' },
  { id: 'hiking', label: 'Yürüyüş', icon: 'trail-sign-outline' },
  { id: 'photography', label: 'Fotoğraf', icon: 'camera-outline' },
] as const satisfies ReadonlyArray<{ id: string; label: string; icon: IconName }>;

export type ProfileInterest = (typeof profileInterestOptions)[number]['id'];

const interestIds: ReadonlySet<string> = new Set(profileInterestOptions.map(({ id }) => id));

export function normalizeProfileInterests(value: unknown): ProfileInterest[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((id): id is ProfileInterest => typeof id === 'string' && interestIds.has(id)))];
}
