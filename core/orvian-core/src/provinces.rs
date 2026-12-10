//! İl sınırları (81 il, `src/data/provinceBoundaries.json`): nokta hangi ilde, nokta bu ilin içinde mi.
//! Eskiden `src/data/provinceLocation.ts` (JS) idi; 9 Aralık 2026'dan beri yalnız burada.
//! Halka köşeleri `[boylam, enlem]`; ışın testi JS sürümüyle aynı formül.

use std::collections::HashMap;

type Ring = Vec<(f64, f64)>;
/// Dış halka + delikler.
type Polygon = Vec<Ring>;

struct Province {
    plate: u32,
    /// [batı, güney, doğu, kuzey]
    bounds: [f64; 4],
    polygons: Vec<Polygon>,
}

pub struct ProvinceIndex {
    provinces: Vec<Province>,
    /// Plaka → sıra (aynı plaka iki kez gelirse sonuncusu; JS Map gibi).
    by_plate: HashMap<u32, usize>,
}

fn inside_ring(latitude: f64, longitude: f64, ring: &[(f64, f64)]) -> bool {
    let mut inside = false;
    let n = ring.len();
    if n == 0 {
        return false;
    }
    let mut previous = n - 1;
    for i in 0..n {
        let (x, y) = ring[i];
        let (last_x, last_y) = ring[previous];
        if (y > latitude) != (last_y > latitude) && longitude < ((last_x - x) * (latitude - y)) / (last_y - y) + x {
            inside = !inside;
        }
        previous = i;
    }
    inside
}

fn inside_polygons(latitude: f64, longitude: f64, polygons: &[Polygon]) -> bool {
    polygons.iter().any(|rings| match rings.split_first() {
        Some((outer, holes)) => inside_ring(latitude, longitude, outer) && !holes.iter().any(|hole| inside_ring(latitude, longitude, hole)),
        None => false,
    })
}

impl ProvinceIndex {
    /// `data`: `[il sayısı, (plaka, batı, güney, doğu, kuzey, poligon sayısı, (halka sayısı, (nokta sayısı, boylam, enlem, …)…)…)…]`.
    /// Biçim bozuksa `None`.
    pub fn from_flat(data: &[f64]) -> Option<Self> {
        let mut at = 0usize;
        let mut next = || -> Option<f64> {
            let value = *data.get(at)?;
            at += 1;
            Some(value)
        };
        let count = next()? as usize;
        let mut provinces = Vec::with_capacity(count);
        for _ in 0..count {
            let plate = next()? as u32;
            let bounds = [next()?, next()?, next()?, next()?];
            let polygon_count = next()? as usize;
            let mut polygons = Vec::with_capacity(polygon_count);
            for _ in 0..polygon_count {
                let ring_count = next()? as usize;
                let mut rings = Vec::with_capacity(ring_count);
                for _ in 0..ring_count {
                    let points = next()? as usize;
                    let mut ring = Vec::with_capacity(points);
                    for _ in 0..points {
                        ring.push((next()?, next()?));
                    }
                    rings.push(ring);
                }
                polygons.push(rings);
            }
            provinces.push(Province { plate, bounds, polygons });
        }
        let by_plate = provinces.iter().enumerate().map(|(i, p)| (p.plate, i)).collect();
        Some(Self { provinces, by_plate })
    }

    pub fn len(&self) -> usize {
        self.provinces.len()
    }

    pub fn is_empty(&self) -> bool {
        self.provinces.is_empty()
    }

    /// Noktanın ili (plaka); il sınırı dışında (deniz, yurt dışı) 0.
    pub fn plate_at(&self, latitude: f64, longitude: f64) -> u32 {
        if !(35.8..=42.2).contains(&latitude) || !(25.5..=45.1).contains(&longitude) {
            return 0;
        }
        for province in &self.provinces {
            let [west, south, east, north] = province.bounds;
            if longitude < west || longitude > east || latitude < south || latitude > north {
                continue;
            }
            if inside_polygons(latitude, longitude, &province.polygons) {
                return province.plate;
            }
        }
        0
    }

    /// Nokta bu ilin sınırları içinde mi?
    pub fn inside(&self, plate: u32, latitude: f64, longitude: f64) -> bool {
        let Some(&index) = self.by_plate.get(&plate) else { return false };
        let province = &self.provinces[index];
        let [west, south, east, north] = province.bounds;
        if longitude < west || longitude > east || latitude < south || latitude > north {
            return false;
        }
        inside_polygons(latitude, longitude, &province.polygons)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn kare_il_ve_delik() {
        // Plaka 45: 27–28 boylam, 38–39 enlem; ortasında 27,4–27,6 / 38,4–38,6 deliği.
        let data = [
            1.0, 45.0, 27.0, 38.0, 28.0, 39.0, 1.0, 2.0, //
            5.0, 27.0, 38.0, 28.0, 38.0, 28.0, 39.0, 27.0, 39.0, 27.0, 38.0, //
            5.0, 27.4, 38.4, 27.6, 38.4, 27.6, 38.6, 27.4, 38.6, 27.4, 38.4,
        ];
        let index = ProvinceIndex::from_flat(&data).unwrap();
        assert_eq!(index.plate_at(38.2, 27.2), 45);
        assert_eq!(index.plate_at(38.5, 27.5), 0); // delikte
        assert_eq!(index.plate_at(39.5, 27.5), 0);
        assert!(index.inside(45, 38.2, 27.2));
        assert!(!index.inside(35, 38.2, 27.2));
        assert!(ProvinceIndex::from_flat(&[1.0, 45.0]).is_none());
    }
}
