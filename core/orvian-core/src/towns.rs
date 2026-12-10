//! Rotanın geçtiği şehir ve ilçeler (GeoNames kataloğundan, internetsiz). Eskiden `src/services/routeTowns.ts` (JS).
//! Büyük şehirler rotadan daha uzakta olsa da listeye girer (çevre yolundan geçilir); küçük yerler yalnız yola yakınsa.

use crate::geo::{distance_meters, Point};
use std::collections::HashMap;

pub struct City {
    pub latitude: f64,
    pub longitude: f64,
    pub population: f64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Role {
    Start = 0,
    Via = 1,
    End = 2,
}

#[derive(Clone, Copy, Debug)]
pub struct Town {
    /// Katalogdaki sırası.
    pub city: usize,
    /// Başlangıçtan rota boyunca uzaklık (m, yuvarlanmış).
    pub along: f64,
    /// Rota çizgisine uzaklık (m, yuvarlanmış).
    pub offset: f64,
    /// Rotanın bu yerleşime en yakın geçtiği nokta.
    pub route_point: Point,
    pub role: Role,
}

/// Rota üstündeki yerleşimin yola ne kadar yakın olması gerektiği (nüfusa göre).
fn reach(population: f64) -> f64 {
    if population >= 500_000.0 {
        12_000.0
    } else if population >= 100_000.0 {
        7_000.0
    } else if population >= 30_000.0 {
        4_000.0
    } else {
        2_500.0
    }
}

const LATITUDE_BAND: f64 = 0.125;
const RADIANS: f64 = std::f64::consts::PI / 180.0;
const EARTH_RADIUS: f64 = 6_371_000.0;

/// JS `Math.round` (eşitlikte +∞ yönüne).
fn js_round(value: f64) -> f64 {
    let floor = value.floor();
    if value - floor >= 0.5 { floor + 1.0 } else { floor }
}

pub fn towns_along_route(route: &[Point], cities: &[City], min_population: f64, limit: usize) -> Vec<Town> {
    if route.len() < 2 {
        return Vec::new();
    }
    // Örnekleme: ~1.200 nokta, birikimli mesafe her noktada.
    let step = (route.len() / 1200).max(1);
    let mut points = Vec::new();
    let mut along = Vec::new();
    let mut total = 0.0;
    let mut previous = route[0];
    for (index, &point) in route.iter().enumerate() {
        total += distance_meters(previous, point);
        previous = point;
        if index % step == 0 || index == route.len() - 1 {
            points.push(point);
            along.push(total);
        }
    }
    let mut bands: HashMap<i64, Vec<usize>> = HashMap::new();
    let (mut south, mut north, mut west, mut east) = (90.0f64, -90.0f64, 180.0f64, -180.0f64);
    for (index, point) in points.iter().enumerate() {
        south = south.min(point.latitude);
        north = north.max(point.latitude);
        west = west.min(point.longitude);
        east = east.max(point.longitude);
        bands.entry((point.latitude / LATITUDE_BAND).floor() as i64).or_default().push(index);
    }
    let pad = 0.15;
    struct Found {
        city: usize,
        point: Point,
        population: f64,
        along: f64,
        offset: f64,
        route_point: Point,
        role: Role,
    }
    let mut found: Vec<Found> = Vec::new();
    for (city_index, city) in cities.iter().enumerate() {
        let (latitude, longitude, population) = (city.latitude, city.longitude, city.population);
        if population < min_population {
            continue;
        }
        if latitude < south - pad || latitude > north + pad || longitude < west - pad || longitude > east + pad {
            continue;
        }
        let point = Point::new(latitude, longitude);
        let max_distance = reach(population);
        // Haversine yalnız yerleşimin kapsama alanına girebilecek örnekler için.
        let angular = max_distance / EARTH_RADIUS;
        let latitude_reach = angular / RADIANS + 1e-9;
        let longitude_ratio = angular.sin() / (latitude * RADIANS).cos();
        let longitude_reach = if longitude_ratio >= 1.0 { 180.0 } else { longitude_ratio.asin() / RADIANS + 1e-9 };
        let first_band = ((latitude - latitude_reach) / LATITUDE_BAND).floor() as i64;
        let last_band = ((latitude + latitude_reach) / LATITUDE_BAND).floor() as i64;
        let mut best_index: i64 = -1;
        let mut best_offset = f64::INFINITY;
        for band in first_band..=last_band {
            let Some(list) = bands.get(&band) else { continue };
            for &index in list {
                let sample = points[index];
                if (sample.latitude - latitude).abs() > latitude_reach {
                    continue;
                }
                let gap = (sample.longitude - longitude).abs();
                if gap.min(360.0 - gap) > longitude_reach {
                    continue;
                }
                let offset = distance_meters(point, sample);
                if offset < best_offset || (offset == best_offset && (index as i64) < best_index) {
                    best_offset = offset;
                    best_index = index as i64;
                }
            }
        }
        if best_offset > max_distance || best_index < 0 {
            continue;
        }
        let at = best_index as usize;
        found.push(Found {
            city: city_index, point, population,
            along: js_round(along[at]), offset: js_round(best_offset), route_point: points[at], role: Role::Via,
        });
    }
    // Büyük şehrin ilçe kayıtlarını ve birbirine çok yakın yerleri tekilleştir: büyük olan kalır.
    found.sort_by(|a, b| b.population.partial_cmp(&a.population).unwrap_or(std::cmp::Ordering::Equal));
    let mut kept: Vec<Found> = Vec::new();
    for town in found {
        let radius = |other: &Found| if other.population >= 1_000_000.0 { 15_000.0 } else if other.population >= 200_000.0 { 8_000.0 } else { 5_000.0 };
        if kept.iter().any(|other| distance_meters(other.point, town.point) < radius(other)) {
            continue;
        }
        kept.push(town);
    }
    kept.sort_by(|a, b| a.along.partial_cmp(&b.along).unwrap_or(std::cmp::Ordering::Equal));
    if !kept.is_empty() {
        if kept[0].along < 8_000.0f64.min(total * 0.08) {
            kept[0].role = Role::Start;
        }
        let last = kept.len() - 1;
        if last > 0 && total - kept[last].along < 15_000.0f64.min(total * 0.1) {
            kept[last].role = Role::End;
        }
    }
    let to_town = |f: &Found| Town { city: f.city, along: f.along, offset: f.offset, route_point: f.route_point, role: f.role };
    if kept.len() <= limit {
        return kept.iter().map(to_town).collect();
    }
    // Çok uzun rotada: başlangıç/varış + nüfusça en büyükler, rota sırasıyla.
    let mut list: Vec<&Found> = kept.iter().filter(|t| t.role != Role::Via).collect();
    let mut vias: Vec<&Found> = kept.iter().filter(|t| t.role == Role::Via).collect();
    vias.sort_by(|a, b| b.population.partial_cmp(&a.population).unwrap_or(std::cmp::Ordering::Equal));
    vias.truncate(limit.saturating_sub(list.len()));
    list.extend(vias);
    list.sort_by(|a, b| a.along.partial_cmp(&b.along).unwrap_or(std::cmp::Ordering::Equal));
    list.into_iter().map(to_town).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn yol_ustundeki_sehirler() {
        // Kuzeye 100 km'lik düz yol; yol üstünde 3 şehir, 30 km uzakta 1 şehir.
        let route: Vec<Point> = (0..=1000).map(|i| Point::new(38.0 + i as f64 * 0.0009, 27.0)).collect();
        let cities = [
            City { latitude: 38.0, longitude: 27.0, population: 50_000.0 },
            City { latitude: 38.45, longitude: 27.01, population: 20_000.0 },
            City { latitude: 38.45, longitude: 27.35, population: 900_000.0 },
            City { latitude: 38.9, longitude: 27.0, population: 120_000.0 },
            City { latitude: 38.3, longitude: 27.0, population: 3_000.0 },
        ];
        let towns = towns_along_route(&route, &cities, 8_000.0, 30);
        assert_eq!(towns.iter().map(|t| t.city).collect::<Vec<_>>(), vec![0, 1, 3]);
        assert_eq!(towns[0].role, Role::Start);
        assert_eq!(towns[1].role, Role::Via);
        assert_eq!(towns[2].role, Role::End);
        assert!(towns[1].offset > 800.0 && towns[1].offset < 900.0);
    }
}
