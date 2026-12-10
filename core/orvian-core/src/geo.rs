//! Temel coğrafya hesapları (`src/routing/geo.ts` ile aynı).

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Point {
    pub latitude: f64,
    pub longitude: f64,
}

impl Point {
    pub const fn new(latitude: f64, longitude: f64) -> Self {
        Self { latitude, longitude }
    }
}

/// Düz diziden noktalar: `[enlem, boylam, enlem, boylam, …]`.
pub fn points_from_flat(flat: &[f64]) -> Vec<Point> {
    flat.chunks_exact(2).map(|pair| Point::new(pair[0], pair[1])).collect()
}

/// Tarih çizgisini aşan farkı (-180, 180] aralığına indirir. JS'deki `((a - b + 540) % 360) - 180` ile aynı:
/// JS `%` işlemi bölünenin işaretini korur, Rust `%` da öyle.
fn longitude_difference(a: f64, b: f64) -> f64 {
    ((a - b + 540.0) % 360.0) - 180.0
}

/// İki nokta arası büyük daire mesafesi (m).
pub fn distance_meters(a: Point, b: Point) -> f64 {
    let radians = std::f64::consts::PI / 180.0;
    let latitude = (a.latitude - b.latitude) * radians;
    let longitude = longitude_difference(a.longitude, b.longitude) * radians;
    let h = (latitude / 2.0).sin().powi(2)
        + (a.latitude * radians).cos() * (b.latitude * radians).cos() * (longitude / 2.0).sin().powi(2);
    12_742_000.0 * h.min(1.0).sqrt().asin()
}

/// Noktanın AB doğru parçasına izdüşümü: `t` (0–1), uzaklık (m).
pub struct Projection {
    pub t: f64,
    pub distance: f64,
    /// Doğru parçası üstündeki en yakın nokta.
    pub point: Point,
}

pub fn project_on_segment(point: Point, a: Point, b: Point) -> Projection {
    let k = (point.latitude * std::f64::consts::PI / 180.0).cos() * 111_320.0;
    let (ax, ay) = (a.longitude * k, a.latitude * 110_540.0);
    let (bx, by) = (b.longitude * k, b.latitude * 110_540.0);
    let (px, py) = (point.longitude * k, point.latitude * 110_540.0);
    let (dx, dy) = (bx - ax, by - ay);
    let length2 = dx * dx + dy * dy;
    let t = if length2 != 0.0 { (((px - ax) * dx + (py - ay) * dy) / length2).clamp(0.0, 1.0) } else { 0.0 };
    let (x, y) = (ax + t * dx, ay + t * dy);
    Projection { t, distance: (px - x).hypot(py - y), point: Point::new(y / 110_540.0, x / k) }
}

/// A'dan B'ye yön (derece, kuzeyden saat yönünde).
pub fn bearing_between(a: Point, b: Point) -> f64 {
    let to_rad = std::f64::consts::PI / 180.0;
    let y = ((b.longitude - a.longitude) * to_rad).sin() * (b.latitude * to_rad).cos();
    let x = (a.latitude * to_rad).cos() * (b.latitude * to_rad).sin()
        - (a.latitude * to_rad).sin() * (b.latitude * to_rad).cos() * ((b.longitude - a.longitude) * to_rad).cos();
    ((y.atan2(x) / to_rad) + 360.0) % 360.0
}

/// OSRM/Valhalla rota çizgisi (6 basamak). JS `decodePolyline6` ile aynı: 32 bit tamsayı taşmaları dahil.
/// Bozuk çizgide `None` (JS sürümü o durumda hata fırlatır). `out`: `[enlem, boylam, …]`.
pub fn decode_polyline6(shape: &[u8], out: &mut Vec<f64>) -> Option<()> {
    let mut index = 0usize;
    let mut latitude = 0f64;
    let mut longitude = 0f64;
    let read_delta = |index: &mut usize| -> Option<f64> {
        let mut result: i32 = 0;
        let mut shift: u32 = 0;
        loop {
            if *index >= shape.len() || shift > 30 { return None; }
            let value = shape[*index] as i32 - 63;
            *index += 1;
            if !(0..=63).contains(&value) { return None; }
            result |= (value & 31).wrapping_shl(shift);
            shift += 5;
            if value < 32 { break; }
        }
        let half = ((result as u32) >> 1) as i32;
        Some(if result & 1 == 1 { !half } else { half } as f64)
    };
    while index < shape.len() {
        latitude += read_delta(&mut index)?;
        longitude += read_delta(&mut index)?;
        out.push(latitude / 1e6);
        out.push(longitude / 1e6);
    }
    Some(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cizgi_cozme() {
        // Google'ın örnek çizgisi (polyline5) 6 basamakla okunursa değerler 10 kat küçük çıkar.
        let mut out = Vec::new();
        decode_polyline6(b"_p~iF~ps|U_ulLnnqC_mqNvxq`@", &mut out).unwrap();
        let expected = [3.85, -12.02, 4.07, -12.095, 4.3252, -12.6453];
        for (a, b) in out.iter().zip(expected) { assert!((a - b).abs() < 1e-9, "{a} {b}"); }
        assert!(decode_polyline6(b"_p~iF~ps|", &mut Vec::new()).is_none());
    }

    #[test]
    fn manisa_izmir_kus_ucusu() {
        let d = distance_meters(Point::new(38.6148, 27.4265), Point::new(38.4189, 27.1287));
        assert!(d > 33_000.0 && d < 36_000.0, "{d}");
    }

    #[test]
    fn tarih_cizgisi() {
        // 179,9° ile -179,9° arası ~22 km, dünyanın öbür ucu değil.
        let d = distance_meters(Point::new(0.0, 179.9), Point::new(0.0, -179.9));
        assert!(d < 23_000.0, "{d}");
    }

    #[test]
    fn izdusum_ortada() {
        let a = Point::new(38.0, 27.0);
        let b = Point::new(38.0, 27.01);
        let p = project_on_segment(Point::new(38.0005, 27.005), a, b);
        assert!((p.t - 0.5).abs() < 0.01);
        assert!((p.distance - 55.27).abs() < 1.0, "{}", p.distance);
    }
}
