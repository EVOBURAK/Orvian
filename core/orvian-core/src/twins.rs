//! Aynı yerin farklı kaynaklardaki kopyaları (10 Aralık 2026'da JS'ten taşındı, sonuçlar birebir aynı):
//!  - `merge_twins`   ← `services/nearbyPlaces.ts merge` (OSM + Wikidata + OpenTripMap + Google birleştirme)
//!  - `collapse_twins` ← `services/coordinateRefine.ts collapseTwins`
//! Nesneleri (Place) birleştirmek JS'te kalır; burada yalnız "hangisi hangisinin ikizi" kararı verilir.

use crate::geo::{distance_meters, Point};
use crate::names::{merge_key, place_name_key};
use std::collections::{HashMap, HashSet};
use std::sync::Mutex;

/// Ad anahtarları önbelleği: aynı adlar her karo/kaynak birleştirmesinde (350 ms'de bir) yeniden geliyor. JS'teki
/// önbellek gibi 20.000 adda bir boşaltılır.
static KEYS: Mutex<Option<HashMap<Box<str>, (Box<str>, Box<str>)>>> = Mutex::new(None);

/// `(birleştirme anahtarı, ikiz anahtarı)` her ad için, önbellekten.
fn keys_for(names: &[&str], mut f: impl FnMut(usize, &str, &str)) {
    let mut guard = KEYS.lock().unwrap_or_else(|e| e.into_inner());
    let cache = guard.get_or_insert_with(HashMap::new);
    if cache.len() + names.len() > 20_000 { cache.clear(); }
    for (i, name) in names.iter().enumerate() {
        if let Some((merge, place)) = cache.get(*name) { f(i, merge, place); continue; }
        let entry = (merge_key(name).into_boxed_str(), place_name_key(name).into_boxed_str());
        f(i, &entry.0, &entry.1);
        cache.insert((*name).into(), entry);
    }
}

/// Birleştirme ızgarası: 0,005° (~550 m) hücreler. 400 m içindeki ikiz en fazla komşu hücrede olabilir.
const MERGE_CELL: f64 = 0.005;
const TWIN_METERS: f64 = 400.0;
/// 400 m'nin enlem derecesi karşılığı (yer yarıçapı 6.371 km), yuvarlama payıyla.
const LATITUDE_LIMIT: f64 = TWIN_METERS / 6_371_000.0 * (180.0 / std::f64::consts::PI) * 1.001;

fn cell_of(value: f64) -> i64 {
    (value / MERGE_CELL).floor() as i64
}

fn same_name(a: &str, b: &str) -> bool {
    a == b || (!a.is_empty() && !b.is_empty() && (a.contains(b) || b.contains(a)))
}

fn valid(point: &Point) -> bool {
    point.latitude.is_finite() && point.longitude.is_finite()
}

/// `primary` listesine `secondary` kayıtları sırayla eklenir. Her ikincil kayıt için sonuç: ikizinin birleşik
/// listedeki sırası, ikizi yoksa -1 (listenin sonuna eklenir; sonraki kayıtlar onunla da eşleşebilir).
/// Konumu olmayan kayıt (NaN) ızgaraya girmez, ikiz aranmaz.
pub fn merge_twins(primary_names: &[&str], primary_points: &[Point], secondary_names: &[&str], secondary_points: &[Point]) -> Vec<i32> {
    let mut keys: Vec<String> = Vec::with_capacity(primary_names.len() + secondary_names.len());
    keys_for(primary_names, |_, merge, _| keys.push(merge.to_owned()));
    let mut secondary_keys: Vec<String> = Vec::with_capacity(secondary_names.len());
    keys_for(secondary_names, |_, merge, _| secondary_keys.push(merge.to_owned()));
    let mut points: Vec<Point> = primary_points.to_vec();
    let mut grid: HashMap<(i64, i64), Vec<usize>> = HashMap::new();
    let index = |grid: &mut HashMap<(i64, i64), Vec<usize>>, position: usize, point: &Point| {
        if valid(point) { grid.entry((cell_of(point.latitude), cell_of(point.longitude))).or_default().push(position); }
    };
    for (position, point) in points.iter().enumerate() { index(&mut grid, position, point); }

    let mut out = Vec::with_capacity(secondary_names.len());
    for (key, point) in secondary_keys.into_iter().zip(secondary_points) {
        let mut twin = -1i32;
        if valid(point) {
            let (y, x) = (cell_of(point.latitude), cell_of(point.longitude));
            'search: for dy in -1..=1 {
                for dx in -1..=1 {
                    let Some(bucket) = grid.get(&(y + dy, x + dx)) else { continue };
                    for &candidate in bucket {
                        // Ön eleme: enlem farkı tek başına 400 m'yi aşıyorsa büyük daire mesafesi de aşar (sonuç değişmez).
                        if (points[candidate].latitude - point.latitude).abs() > LATITUDE_LIMIT { continue; }
                        if !same_name(&keys[candidate], &key) { continue; }
                        if distance_meters(points[candidate], *point) < TWIN_METERS { twin = candidate as i32; break 'search; }
                    }
                }
            }
        }
        if twin == -1 {
            keys.push(key);
            points.push(*point);
            index(&mut grid, points.len() - 1, point);
        }
        out.push(twin);
    }
    out
}

/// Kesin konumlu (OSM/Google/kullanıcı) kayıt varken aynı adlı güvenilmez kayıt 15 km'ye kadar uzaktaysa atılır;
/// aynı Wikidata kimlikli güvenilmez kayıt mesafeden bağımsız atılır. `qids`: 0 = kimlik yok. Sonuç: atılacaklar (1).
pub fn collapse_twins(names: &[&str], points: &[Point], trusted: &[u8], qids: &[u32]) -> Vec<u8> {
    let count = names.len();
    let mut drop = vec![0u8; count];
    let trusted_ids: HashSet<u32> = (0..count).filter(|&i| trusted[i] != 0 && qids[i] != 0).map(|i| qids[i]).collect();
    for i in 0..count {
        if trusted[i] == 0 && qids[i] != 0 && trusted_ids.contains(&qids[i]) { drop[i] = 1; }
    }
    let mut buckets: HashMap<String, Vec<usize>> = HashMap::new();
    keys_for(names, |i, _, key| {
        if key.len() >= 5 { buckets.entry(key.to_owned()).or_default().push(i); }
    });
    for list in buckets.values() {
        if list.len() < 2 { continue; }
        let anchors: Vec<Point> = list.iter().filter(|&&i| trusted[i] != 0 && valid(&points[i])).map(|&i| points[i]).collect();
        if anchors.is_empty() { continue; }
        for &i in list {
            if trusted[i] != 0 || !valid(&points[i]) { continue; }
            if anchors.iter().any(|&anchor| distance_meters(anchor, points[i]) <= 15_000.0) { drop[i] = 1; }
        }
    }
    drop
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn merge() {
        let p = |a, b| Point::new(a, b);
        let twins = merge_twins(
            &["Saat Kulesi", "Kemeraltı"], &[p(38.4189, 27.1287), p(38.4180, 27.1300)],
            &["İzmir Saat Kulesi", "Saat Kulesi", "Yeni Yer", "Yeni Yer", "Konumsuz"],
            &[p(38.4190, 27.1288), p(38.5, 27.5), p(38.0, 27.0), p(38.0001, 27.0), p(f64::NAN, f64::NAN)],
        );
        assert_eq!(twins, [0, -1, -1, 3, -1]);
    }

    #[test]
    fn collapse() {
        let p = |a, b| Point::new(a, b);
        let drop = collapse_twins(
            &["Bodrum Kalesi", "Bodrum Kalesi", "Bodrum Kalesi", "Efes", "Başka"],
            &[p(37.032, 27.429), p(37.04, 27.43), p(38.0, 28.0), p(37.94, 27.34), p(39.0, 30.0)],
            &[1, 0, 0, 1, 0],
            &[0, 0, 0, 7, 7],
        );
        assert_eq!(drop, [0, 1, 0, 0, 1]);
    }
}
