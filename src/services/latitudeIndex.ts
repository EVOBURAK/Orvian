/** Stable latitude bands for repeated viewport and proximity queries. Longitude
 * remains with the exact predicate so a window crossing the date line works too. */
export function latitudeIndex<T>(items: readonly T[], latitude: (item: T) => number | undefined) {
  const bands = new Map<number, number[]>();
  for (let i=0; i<items.length; i++) {
    const lat = latitude(items[i]);
    if (lat === undefined || !Number.isFinite(lat)) continue;
    const key = Math.floor(lat * 20);
    let bucket = bands.get(key);
    if (!bucket) { bucket = []; bands.set(key, bucket); }
    bucket.push(i);
  }
  return (center: number, radius: number): readonly T[] => {
    if (radius > 3 || !Number.isFinite(center + radius)) return items;
    const indices: number[] = [];
    for (let i=Math.floor((center-radius)*20); i<=Math.floor((center+radius)*20); i++) {
      const bucket = bands.get(i);
      if (bucket) for (const index of bucket) indices.push(index);
    }
    if (indices.length >= items.length / 3) return items;
    return indices.sort((a,b) => a-b).map(index => items[index]);
  };
}