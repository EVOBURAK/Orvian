//! Noktaları rota çizgisine oturtma (`src/routing/along.ts` → `snapAlongRoute` ile aynı): hız kameraları, trafik
//! ışıkları. Rota parçaları 0,01°'lik ızgaraya dizilir; her nokta yalnız kendi ve komşu hücrelerdeki parçalara bakar.

use crate::geo::{distance_meters, project_on_segment, Point};
use std::collections::HashMap;

const CELL: f64 = 0.01;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Snapped {
    /// Girdideki sırası.
    pub item: u32,
    /// Rota başından uzaklık (m).
    pub along: f64,
    /// Rotaya dik uzaklık (m).
    pub offset: f64,
    pub segment: u32,
}

/// Rotaya `near_m`'den yakın noktalar, `along` sırasıyla.
pub fn snap_along(coords: &[Point], items: &[Point], near_m: f64) -> Vec<Snapped> {
    if coords.len() < 2 || items.is_empty() {
        return Vec::new();
    }
    let mut cells: HashMap<(i64, i64), Vec<u32>> = HashMap::new();
    let mut cumulative = vec![0.0f64; coords.len()];
    for i in 0..coords.len() - 1 {
        let (a, b) = (coords[i], coords[i + 1]);
        cumulative[i + 1] = cumulative[i] + distance_meters(a, b);
        let (y0, y1) = ((a.latitude.min(b.latitude) / CELL).floor() as i64, (a.latitude.max(b.latitude) / CELL).floor() as i64);
        let (x0, x1) = ((a.longitude.min(b.longitude) / CELL).floor() as i64, (a.longitude.max(b.longitude) / CELL).floor() as i64);
        for y in y0..=y1 {
            for x in x0..=x1 {
                cells.entry((y, x)).or_default().push(i as u32);
            }
        }
    }
    let mut found = Vec::new();
    for (item, &point) in items.iter().enumerate() {
        let (y, x) = ((point.latitude / CELL).floor() as i64, (point.longitude / CELL).floor() as i64);
        let mut best: Option<(u32, f64, f64)> = None;
        for dy in -1..=1 {
            for dx in -1..=1 {
                let Some(list) = cells.get(&(y + dy, x + dx)) else { continue };
                for &segment in list {
                    let s = segment as usize;
                    let p = project_on_segment(point, coords[s], coords[s + 1]);
                    if p.distance <= near_m && best.map_or(true, |(_, d, _)| p.distance < d) {
                        best = Some((segment, p.distance, p.t));
                    }
                }
            }
        }
        if let Some((segment, offset, t)) = best {
            let s = segment as usize;
            let along = cumulative[s] + (cumulative[s + 1] - cumulative[s]) * t;
            found.push(Snapped { item: item as u32, along, offset, segment });
        }
    }
    // JS'deki Array.sort kararlıdır; sort_by da kararlı.
    found.sort_by(|a, b| a.along.total_cmp(&b.along));
    found
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn kuzey_yolunda_isik() {
        // Kuzeye giden 2 km'lik düz yol; 1 km'de yolun 10 m doğusunda bir ışık, 500 m doğuda bir başkası (uzak).
        let line: Vec<Point> = (0..=100).map(|i| Point::new(38.60 + (i as f64 * 20.0) / 111_000.0, 27.43)).collect();
        let east = |p: Point, m: f64| Point::new(p.latitude, p.longitude + m / (111_000.0 * p.latitude.to_radians().cos()));
        let items = [east(line[50], 10.0), east(line[20], 500.0)];
        let snapped = snap_along(&line, &items, 18.0);
        assert_eq!(snapped.len(), 1);
        assert_eq!(snapped[0].item, 0);
        assert!((snapped[0].along - 1000.0).abs() < 15.0, "{}", snapped[0].along);
        assert!((snapped[0].offset - 10.0).abs() < 1.0, "{}", snapped[0].offset);
    }
}
