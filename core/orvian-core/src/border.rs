//! "Nokta Türkiye'de mi?" (`src/data/turkeyBorder.ts` → `isInTurkey` ile aynı).
//! Her halkanın kenarları 0,05°'lik enlem şeritlerine dizilir; ışın testi yalnız noktanın şeridindeki kenarlara bakar.

use std::collections::HashMap;

const BAND: f64 = 0.05;

pub struct TurkeyBorder {
    /// Halka başına kutu: [batı, güney, doğu, kuzey].
    boxes: Vec<[f64; 4]>,
    /// Halka başına şerit → kenarlar `[xi, yi, xj, yj, …]`.
    bands: Vec<HashMap<i64, Vec<f64>>>,
    bbox: [f64; 4],
}

impl TurkeyBorder {
    /// `rings`: halkalar, her biri `[(boylam, enlem), …]` (turkeyBorder.json `rings` biçimi). `bbox`: [batı, güney, doğu, kuzey].
    pub fn new(rings: &[Vec<(f64, f64)>], bbox: [f64; 4]) -> Self {
        let boxes = rings
            .iter()
            .map(|ring| {
                let (mut w, mut s, mut e, mut n) = (180.0f64, 90.0f64, -180.0f64, -90.0f64);
                for &(x, y) in ring {
                    w = w.min(x);
                    e = e.max(x);
                    s = s.min(y);
                    n = n.max(y);
                }
                [w, s, e, n]
            })
            .collect();
        let bands = rings
            .iter()
            .map(|ring| {
                let mut index: HashMap<i64, Vec<f64>> = HashMap::new();
                let len = ring.len();
                if len == 0 {
                    return index;
                }
                let mut j = len - 1;
                for i in 0..len {
                    let (xi, yi) = ring[i];
                    let (xj, yj) = ring[j];
                    j = i;
                    if yi == yj {
                        continue;
                    }
                    let low = (yi.min(yj) / BAND).floor() as i64;
                    let high = (yi.max(yj) / BAND).floor() as i64;
                    for band in low..=high {
                        index.entry(band).or_default().extend_from_slice(&[xi, yi, xj, yj]);
                    }
                }
                index
            })
            .collect();
        Self { boxes, bands, bbox }
    }

    fn inside_ring(&self, x: f64, y: f64, ring: usize) -> bool {
        let Some(edges) = self.bands[ring].get(&((y / BAND).floor() as i64)) else { return false };
        let mut inside = false;
        for edge in edges.chunks_exact(4) {
            let (xi, yi, xj, yj) = (edge[0], edge[1], edge[2], edge[3]);
            if (yi > y) != (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi {
                inside = !inside;
            }
        }
        inside
    }

    /// Nokta sınır içinde mi? `margin_km` kadar kıyı/sınır payı (kıyıdaki yerler, sınır kapıları).
    pub fn contains(&self, latitude: f64, longitude: f64, margin_km: f64) -> bool {
        let (x, y) = (longitude, latitude);
        let [w, s, e, n] = self.bbox;
        if x < w - 0.1 || x > e + 0.1 || y < s - 0.1 || y > n + 0.1 {
            return false;
        }
        for (index, b) in self.boxes.iter().enumerate() {
            if x < b[0] - 0.05 || x > b[2] + 0.05 || y < b[1] - 0.05 || y > b[3] + 0.05 {
                continue;
            }
            if self.inside_ring(x, y, index) {
                return true;
            }
        }
        if margin_km <= 0.0 {
            return false;
        }
        let d_lat = margin_km / 111.0;
        let d_lon = margin_km / (111.0 * (y * std::f64::consts::PI / 180.0).cos());
        [(d_lat, 0.0), (-d_lat, 0.0), (0.0, d_lon), (0.0, -d_lon)]
            .iter()
            .any(|&(a, b)| self.contains(y + a, x + b, 0.0))
    }

    /// Çok sayıda nokta tek çağrıda (FFI'da çağrı başına maliyet olduğu için asıl kullanılacak yol).
    /// `flat`: `[enlem, boylam, …]`; dönüş: nokta başına 1 (içeride) / 0.
    pub fn contains_many(&self, flat: &[f64], margin_km: f64) -> Vec<u8> {
        flat.chunks_exact(2).map(|p| self.contains(p[0], p[1], margin_km) as u8).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn square() -> TurkeyBorder {
        // 1°'lik kare: (27,38)–(28,39).
        let ring = vec![(27.0, 38.0), (28.0, 38.0), (28.0, 39.0), (27.0, 39.0), (27.0, 38.0)];
        TurkeyBorder::new(&[ring], [27.0, 38.0, 28.0, 39.0])
    }

    #[test]
    fn icerde_disarda() {
        let b = square();
        assert!(b.contains(38.5, 27.5, 0.0));
        assert!(!b.contains(38.5, 28.2, 0.0));
        assert!(!b.contains(40.0, 27.5, 0.0));
    }

    #[test]
    fn kiyi_payi() {
        // Sınırın 1 km dışı: payla içeride, paysız dışarıda.
        let b = square();
        let lon = 28.0 + 1.0 / (111.0 * (38.5f64.to_radians()).cos());
        assert!(!b.contains(38.5, lon, 0.0));
        assert!(b.contains(38.5, lon, 1.5));
    }
}
