/**
 * Yaklaşık konumlu yerler için doğrulanmış koordinatlar (yer kimliği → nokta).
 * `getPlaceCoordinates` önce buraya bakar; böylece bir yerin konumu düzeltilince bütün ekranlar
 * (harita, Keşfet, rota, mesafe) doğru noktayı kullanır. Doldurma/saklama: services/coordinateRefine.ts
 */
export type CoordinateOverride = { latitude: number; longitude: number };

export const coordinateOverrides = new Map<string, CoordinateOverride>();
