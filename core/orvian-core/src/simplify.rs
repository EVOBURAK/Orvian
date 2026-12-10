//! Rota çizgisini çizim için sadeleştirme (Douglas–Peucker). `src/services/routeDisplay.ts` → `simplifyForDisplay` ile aynı:
//! 512 noktalık bölümler, bölüm uçları korunur, tolerans verilmezse rota uzunluğundan seçilir (60 km → 3 m, 500 km → 25 m).

use crate::geo::Point;

const SECTION: usize = 512;

fn length_meters(points: &[Point]) -> f64 {
    let mut total = 0.0;
    for pair in points.windows(2) {
        let (a, b) = (pair[0], pair[1]);
        let d_lat = (b.latitude - a.latitude) * 111_320.0;
        let d_lon = (b.longitude - a.longitude) * 111_320.0 * (a.latitude * std::f64::consts::PI / 180.0).cos();
        total += (d_lat * d_lat + d_lon * d_lon).sqrt();
    }
    total
}

/// Tutulan noktaların özgün sıradaki yerleri (indeksleri). 200 ya da daha az noktada hepsi tutulur.
pub fn simplify_for_display(points: &[Point], tolerance_meters: Option<f64>) -> Vec<u32> {
    let count = points.len();
    if count <= 200 {
        return (0..count as u32).collect();
    }
    let tolerance = tolerance_meters.unwrap_or_else(|| (length_meters(points) / 20_000.0).clamp(3.0, 25.0));
    let cosine = (points[0].latitude * std::f64::consts::PI / 180.0).cos();
    let x: Vec<f64> = points.iter().map(|p| p.longitude * 111_320.0 * cosine).collect();
    let y: Vec<f64> = points.iter().map(|p| p.latitude * 111_320.0).collect();
    let mut keep = vec![false; count];
    let end = count - 1;
    keep[0] = true;
    let mut stack: Vec<(usize, usize)> = Vec::with_capacity(64);
    let mut first = 0;
    while first < end {
        let last = end.min(first + SECTION);
        keep[last] = true;
        stack.push((first, last));
        first += SECTION;
    }
    let limit = tolerance * tolerance;
    while let Some((first, last)) = stack.pop() {
        let (ax, ay, bx, by) = (x[first], y[first], x[last], y[last]);
        let (dx, dy) = (bx - ax, by - ay);
        let length = dx * dx + dy * dy;
        let mut worst = -1.0;
        let mut worst_index = 0usize;
        for index in first + 1..last {
            let (px, py) = (x[index], y[index]);
            let t = if length != 0.0 { (((px - ax) * dx + (py - ay) * dy) / length).clamp(0.0, 1.0) } else { 0.0 };
            let (ex, ey) = (ax + t * dx - px, ay + t * dy - py);
            let distance = ex * ex + ey * ey;
            if distance > worst {
                worst = distance;
                worst_index = index;
            }
        }
        if worst > limit && worst_index > 0 {
            keep[worst_index] = true;
            stack.push((first, worst_index));
            stack.push((worst_index, last));
        }
    }
    keep.iter().enumerate().filter(|(_, &k)| k).map(|(i, _)| i as u32).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn duz_cizgi_iki_uca_iner() {
        // 1.000 noktalık düz çizgi: yalnız uçlar ve bölüm uçları kalır.
        let points: Vec<Point> = (0..1000).map(|i| Point::new(38.0 + i as f64 * 1e-4, 27.0)).collect();
        let kept = simplify_for_display(&points, None);
        assert_eq!(kept, vec![0, 512, 999]);
    }

    #[test]
    fn kisa_cizgi_aynen_kalir() {
        let points: Vec<Point> = (0..50).map(|i| Point::new(38.0, 27.0 + i as f64 * 1e-3)).collect();
        assert_eq!(simplify_for_display(&points, None).len(), 50);
    }

    #[test]
    fn kose_korunur() {
        // L biçimi: köşe noktası (500) mutlaka kalır.
        let mut points: Vec<Point> = (0..500).map(|i| Point::new(38.0 + i as f64 * 1e-4, 27.0)).collect();
        points.extend((0..500).map(|i| Point::new(38.0499, 27.0 + i as f64 * 1e-4)));
        let kept = simplify_for_display(&points, Some(3.0));
        assert!(kept.contains(&499) || kept.contains(&500), "{kept:?}");
    }
}
