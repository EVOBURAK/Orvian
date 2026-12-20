/* Kişisel rotaların hafızası (20 Aralık 2026): tipler ve güvenli okuma. Algoritma personalRoutes.ts'te. */
export type RouteTheme = 'ancient' | 'castle' | 'heritage' | 'faith' | 'museum' | 'nature' | 'water' | 'coast' | 'view';
export const routeThemes: readonly RouteTheme[] = ['ancient', 'castle', 'heritage', 'faith', 'museum', 'nature', 'water', 'coast', 'view'];

/** Kart ve özet metinlerindeki ad (Türkçe metin = çeviri anahtarı). */
export const themeLabels: Record<RouteTheme, string> = {
  ancient: 'antik kentler', castle: 'kaleler', heritage: 'tarihî yapılar', faith: 'manastır ve kiliseler', museum: 'müzeler',
  nature: 'doğa yerleri', water: 'şelale ve mağaralar', coast: 'sahiller', view: 'manzara noktaları',
};

export type RouteMemory = { at: number; themes: RouteTheme[]; placeIds: string[] };
/** Hesapla birlikte cihazda saklanır (DiscoveryContext). */
export type TravelMemory = {
  /** Yer kimliği → "gittim" işaretlendiği an. Eski ziyaretlerin tarihi yok. */
  visits: Record<string, number>;
  /** Haritada açılan kişisel rotalar: ilgi işareti. */
  opened: RouteMemory[];
  /** "Bana göre değil": durakları ve teması geri çekilir. */
  hidden: RouteMemory[];
};
export const emptyTravelMemory: TravelMemory = { visits: {}, opened: [], hidden: [] };

const MEMORY_LIMIT = 60;
export function rememberRoute(list: readonly RouteMemory[], entry: RouteMemory): RouteMemory[] {
  const key = entry.placeIds.join('|');
  return [entry, ...list.filter((item) => item.placeIds.join('|') !== key)].slice(0, MEMORY_LIMIT);
}

/** Bozuk ya da eski kayıttan güvenli hafıza. */
export function normalizeTravelMemory(value: unknown): TravelMemory {
  const source = value && typeof value === 'object' ? value as Partial<TravelMemory> : {};
  const visits: Record<string, number> = {};
  if (source.visits && typeof source.visits === 'object') {
    for (const [id, at] of Object.entries(source.visits)) if (Number.isFinite(at)) visits[id] = at;
  }
  const routes = (list: unknown): RouteMemory[] => !Array.isArray(list) ? [] : list
    .filter((item) => item && Number.isFinite(item.at) && Array.isArray(item.themes) && Array.isArray(item.placeIds))
    .slice(0, MEMORY_LIMIT)
    .map((item) => ({
      at: item.at,
      themes: item.themes.filter((theme: RouteTheme) => routeThemes.includes(theme)),
      placeIds: item.placeIds.filter((id: unknown) => typeof id === 'string'),
    }));
  return { visits, opened: routes(source.opened), hidden: routes(source.hidden) };
}
