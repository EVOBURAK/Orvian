//! Gömülü Türkiye yer veri setinin alan dizini (`src/data/turkeyPlaces.ts` `offlinePlacesIn`): 0,1° hücre ızgarası.
//! Dar görünümde merkeze yakınlık (yaklaşık konumlular ×1,6 geride), geniş görünümde önem sırası
//! (site bağlantısı + UNESCO 40 + trWiki 2; eşitlikte tarama sırası). Dönüş: satır sıraları, gösterilecek sırayla.

const CELL: f64 = 0.1;

pub struct PlaceIndex {
    lat: Vec<f64>,
    lon: Vec<f64>,
    score: Vec<f64>,
    approx: Vec<bool>,
    south: i64,
    north: i64,
    west: i64,
    east: i64,
    width: i64,
    offsets: Vec<u32>,
    row_ids: Vec<u32>,
}

impl PlaceIndex {
    /// `rows`: satır başına 4 sayı: `[enlem×1e5, boylam×1e5, site bağlantısı, bayraklar]` (JSON'daki ham değerler).
    pub fn new(rows: &[f64]) -> Self {
        let count = rows.len() / 4;
        let mut lat = Vec::with_capacity(count);
        let mut lon = Vec::with_capacity(count);
        let mut score = Vec::with_capacity(count);
        let mut approx = Vec::with_capacity(count);
        let mut lat_cells = Vec::with_capacity(count);
        let mut lon_cells = Vec::with_capacity(count);
        let (mut south, mut north, mut west, mut east) = (i64::MAX, i64::MIN, i64::MAX, i64::MIN);
        for r in rows.chunks_exact(4) {
            // JS: Math.floor(row[2] / 1e5 / CELL) — aynı işlem sırası.
            let y = (r[0] / 1e5 / CELL).floor() as i64;
            let x = (r[1] / 1e5 / CELL).floor() as i64;
            lat_cells.push(y);
            lon_cells.push(x);
            south = south.min(y);
            north = north.max(y);
            west = west.min(x);
            east = east.max(x);
            lat.push(r[0] / 1e5);
            lon.push(r[1] / 1e5);
            let flags = r[3] as i64;
            score.push(r[2] + if flags & 2 != 0 { 40.0 } else { 0.0 } + if flags & 1 != 0 { 2.0 } else { 0.0 });
            approx.push(flags & 4 != 0);
        }
        if count == 0 {
            return Self { lat, lon, score, approx, south: 0, north: -1, west: 0, east: -1, width: 0, offsets: vec![0], row_ids: vec![] };
        }
        let width = east - west + 1;
        let cell_of = |i: usize| ((lat_cells[i] - south) * width + (lon_cells[i] - west)) as usize;
        let mut offsets = vec![0u32; ((north - south + 1) * width + 1) as usize];
        for i in 0..count { offsets[cell_of(i) + 1] += 1; }
        for i in 1..offsets.len() { offsets[i] += offsets[i - 1]; }
        let mut cursors = offsets.clone();
        let mut row_ids = vec![0u32; count];
        for i in 0..count {
            let cell = cell_of(i);
            row_ids[cursors[cell] as usize] = i as u32;
            cursors[cell] += 1;
        }
        Self { lat, lon, score, approx, south, north, west, east, width, offsets, row_ids }
    }

    pub fn len(&self) -> usize {
        self.lat.len()
    }

    /// Alan (merkez + yarı açıklıklar JS'deki gibi hesaplanmış sınırlar) içindeki satırlar, gösterilecek sırayla.
    pub fn query(&self, center_lat: f64, center_lon: f64, lat_delta: f64, lon_delta: f64, out: &mut Vec<u32>) {
        out.clear();
        let south = center_lat - lat_delta / 2.0;
        let north = center_lat + lat_delta / 2.0;
        let west = center_lon - lon_delta / 2.0;
        let east = center_lon + lon_delta / 2.0;
        if self.lat.is_empty() { return; }
        let first_y = self.south.max((south / CELL).floor() as i64);
        let last_y = self.north.min((north / CELL).floor() as i64);
        let first_x = self.west.max((west / CELL).floor() as i64);
        let last_x = self.east.min((east / CELL).floor() as i64);
        if first_x > last_x || first_y > last_y { return; }
        let wide = lat_delta > 1.2 || lon_delta > 1.6;
        let cos = if wide { 0.0 } else { ((center_lat * std::f64::consts::PI) / 180.0).cos() };
        let mut keyed: Vec<(f64, u32)> = Vec::new();
        for y in first_y..=last_y {
            let start = (y - self.south) * self.width - self.west;
            for x in first_x..=last_x {
                let cell = (start + x) as usize;
                for &row in &self.row_ids[self.offsets[cell] as usize..self.offsets[cell + 1] as usize] {
                    let i = row as usize;
                    let (lat, lon) = (self.lat[i], self.lon[i]);
                    if lat < south || lat > north || lon < west || lon > east { continue; }
                    let key = if wide {
                        -self.score[i]
                    } else {
                        let gap = (lat - center_lat).hypot((lon - center_lon) * cos);
                        gap * if self.approx[i] { 1.6 } else { 1.0 }
                    };
                    keyed.push((key, row));
                }
            }
        }
        // Kararlı sıralama: eşitlikte tarama sırası korunur (JS'deki kova ve Array.sort ile aynı).
        keyed.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal));
        out.extend(keyed.into_iter().map(|(_, row)| row));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn yakindan_uzaga_ve_onem() {
        // Manisa çevresinde 3 yer: 0 merkezde, 1 uzakta ama ünlü, 2 yakın ama konumu yaklaşık.
        let rows = [3861480.0, 2742650.0, 1.0, 0.0, 3870000.0, 2750000.0, 90.0, 2.0, 3861600.0, 2742700.0, 3.0, 4.0];
        let index = PlaceIndex::new(&rows);
        let mut out = Vec::new();
        index.query(38.6148, 27.4265, 0.4, 0.4, &mut out);
        assert_eq!(out, vec![0, 2, 1]);
        index.query(38.6148, 27.4265, 2.0, 2.0, &mut out);
        assert_eq!(out, vec![1, 2, 0]);
    }
}
