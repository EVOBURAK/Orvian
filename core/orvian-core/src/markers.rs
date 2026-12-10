//! Harita işaretleri: ekran izdüşümü, çakışma denetimi, yoğun alanda işaret seçimi, sabit işaretler ve uzaktan bakış
//! kümeleri. Eskiden `src/services/mapGeometry.ts` ve `MapScreen` içinde (JS) idi; 9 Aralık 2026'dan beri burada.
//! Önem puanı (yerin türü, kaydedilmiş mi…) uygulamada hesaplanır ve sayı olarak gelir.

use crate::geo::Point;
use std::cmp::Ordering;
use std::collections::HashMap;

/// Görünen bölge + ekran boyutu.
#[derive(Clone, Copy, Debug)]
pub struct View {
    pub latitude: f64,
    pub longitude: f64,
    pub latitude_delta: f64,
    pub longitude_delta: f64,
    pub width: f64,
    pub height: f64,
}

/// Görünen bölgeye göre ekran pikseline yaklaşık izdüşüm (Web Mercator).
pub struct Projector {
    top: f64,
    span: f64,
    west: f64,
    lon_span: f64,
    width: f64,
    height: f64,
}

fn merc(latitude: f64) -> f64 {
    (std::f64::consts::PI / 4.0 + (latitude.clamp(-85.0, 85.0) * std::f64::consts::PI) / 360.0).tan().ln()
}

/// JS `%` ile aynı (bölünenin işareti); Rust `%` de öyle.
fn wrap360(value: f64) -> f64 {
    ((value % 360.0) + 360.0) % 360.0
}

impl Projector {
    pub fn new(view: &View) -> Self {
        let top = merc(view.latitude + view.latitude_delta / 2.0);
        Self {
            top,
            span: (top - merc(view.latitude - view.latitude_delta / 2.0)).max(1e-9),
            west: view.longitude - view.longitude_delta / 2.0,
            lon_span: view.longitude_delta.max(1e-9),
            width: view.width,
            height: view.height,
        }
    }

    pub fn project(&self, point: Point) -> (f64, f64) {
        (
            (wrap360(point.longitude - self.west) / self.lon_span) * self.width,
            ((self.top - merc(point.latitude)) / self.span) * self.height,
        )
    }
}

/// Ekran kutusu çakışma denetleyicisi: her işaret `box_w × box_h` piksel kaplar; uzamsal karma.
pub struct Collider {
    projector: Projector,
    box_w: f64,
    box_h: f64,
    cells: HashMap<(i64, i64), Vec<usize>>,
    boxes: HashMap<usize, (f64, f64, (i64, i64))>,
}

impl Collider {
    pub fn new(view: &View, box_w: f64, box_h: f64) -> Self {
        Self { projector: Projector::new(view), box_w, box_h, cells: HashMap::new(), boxes: HashMap::new() }
    }

    fn cell_of(&self, x: f64, y: f64) -> (i64, i64) {
        ((x / self.box_w).floor() as i64, (y / self.box_h).floor() as i64)
    }

    fn hits(&self, x: f64, y: f64, out: &mut Vec<usize>) {
        out.clear();
        let (cx, cy) = self.cell_of(x, y);
        for dx in -1..=1 {
            for dy in -1..=1 {
                let Some(list) = self.cells.get(&(cx + dx, cy + dy)) else { continue };
                for &id in list {
                    let (bx, by, _) = self.boxes[&id];
                    if (bx - x).abs() < self.box_w && (by - y).abs() < self.box_h {
                        out.push(id);
                    }
                }
            }
        }
    }

    fn put(&mut self, id: usize, x: f64, y: f64) {
        let key = self.cell_of(x, y);
        if let Some((_, _, old)) = self.boxes.insert(id, (x, y, key)) {
            if let Some(list) = self.cells.get_mut(&old) {
                list.retain(|&other| other != id);
            }
        }
        self.cells.entry(key).or_default().push(id);
    }

    /// Bu noktaya konacak bir kutunun bindiği işaretler.
    pub fn colliding(&self, point: Point, out: &mut Vec<usize>) {
        let (x, y) = self.projector.project(point);
        self.hits(x, y, out);
    }

    /// Yer varsa ekler.
    pub fn try_add(&mut self, id: usize, point: Point) -> bool {
        let (x, y) = self.projector.project(point);
        let mut scratch = Vec::new();
        self.hits(x, y, &mut scratch);
        if !scratch.is_empty() {
            return false;
        }
        self.put(id, x, y);
        true
    }

    pub fn add(&mut self, id: usize, point: Point) {
        let (x, y) = self.projector.project(point);
        self.put(id, x, y);
    }

    pub fn remove(&mut self, id: usize) {
        if let Some((_, _, key)) = self.boxes.remove(&id) {
            if let Some(list) = self.cells.get_mut(&key) {
                list.retain(|&other| other != id);
            }
        }
    }
}

/// Çakışma ayıklama kipi (öğe başına).
pub const TRY_ADD: u8 = 0;
/// Koşulsuz ekle (ör. rotanın durakları): hep tutulur, başkalarını engeller.
pub const FORCE_ADD: u8 = 1;
/// Eklemeden tut (ör. duraklara karşılık gelen öğe).
pub const KEEP: u8 = 2;

/// Sırayı koruyarak, ekranda bir öncekine binmeyen öğeleri tutar (önce gelen kazanır). `out[i]` 1: tutulur.
pub fn declutter(view: &View, box_w: f64, box_h: f64, points: &[Point], modes: &[u8], out: &mut [u8]) {
    let mut collider = Collider::new(view, box_w, box_h);
    for (i, &point) in points.iter().enumerate() {
        out[i] = match modes.get(i).copied().unwrap_or(TRY_ADD) {
            FORCE_ADD => { collider.add(i, point); 1 }
            KEEP => 1,
            _ => collider.try_add(i, point) as u8,
        };
    }
}

/// JS `Math.round` (eşitlikte +∞ yönüne).
fn js_round(value: f64) -> f64 {
    let floor = value.floor();
    if value - floor >= 0.5 { floor + 1.0 } else { floor }
}

/// JS sayısının metin hâli gibi (tam sayılar için): `-0` → "0".
fn key_text(y: f64, x: f64) -> String {
    format!("{}:{}", y as i64, x as i64)
}

fn by_number(a: f64, b: f64) -> Ordering {
    a.partial_cmp(&b).unwrap_or(Ordering::Equal)
}

/// Yoğun alanda işaret seçimi: görünür yerleri dünyaya sabit bir ızgaraya böler, her hücreden sırayla en önemlisini alır
/// (kaydırınca işaretler yer değiştirmez). `priority` küçük = önemli; `id_rank` eşitlikte kimlik sırası.
pub fn pick_spread(points: &[Point], priority: &[f64], id_rank: &[u32], latitude_delta: f64, limit: usize) -> Vec<u32> {
    if points.len() <= limit {
        return (0..points.len() as u32).collect();
    }
    let target = latitude_delta.max(0.0005) / 10.0;
    let cell = 2f64.powf(js_round(target.log2()));
    let mut order: Vec<(f64, f64)> = Vec::new();
    let mut groups: HashMap<(i64, i64), usize> = HashMap::new();
    let mut lists: Vec<Vec<u32>> = Vec::new();
    for (i, point) in points.iter().enumerate() {
        let y = (point.latitude / cell).floor();
        let x = (point.longitude / cell).floor();
        let slot = *groups.entry((y as i64, x as i64)).or_insert_with(|| {
            order.push((y, x));
            lists.push(Vec::new());
            lists.len() - 1
        });
        lists[slot].push(i as u32);
    }
    for list in &mut lists {
        list.sort_by(|&a, &b| by_number(priority[a as usize], priority[b as usize]).then(id_rank[a as usize].cmp(&id_rank[b as usize])));
    }
    let keys: Vec<String> = order.iter().map(|&(y, x)| key_text(y, x)).collect();
    let mut ranked: Vec<usize> = (0..lists.len()).collect();
    ranked.sort_by(|&a, &b| by_number(priority[lists[a][0] as usize], priority[lists[b][0] as usize]).then_with(|| keys[a].cmp(&keys[b])));
    let mut out = Vec::with_capacity(limit);
    let mut rank = 0;
    while out.len() < limit {
        let mut added = false;
        for &slot in &ranked {
            let list = &lists[slot];
            if rank >= list.len() {
                continue;
            }
            out.push(list[rank]);
            added = true;
            if out.len() >= limit {
                break;
            }
        }
        if !added {
            break;
        }
        rank += 1;
    }
    out
}

/// SABİT İŞARETLER: ekranda kalan eski işaretler korunur (birbirine binmiyorsa), boş yerlere yeni hedefler gelir,
/// daha önemli yer geldiyse bir seferde en çok 12 işaret değişir. Dönüş: gösterilecekler (`points` sırası).
/// `previous`: önceki işaretler (gösterim sırasıyla); `target`: yeni seçim (önem sırasıyla).
pub fn sticky_pins(view: &View, pin_box: f64, limit: usize, points: &[Point], priority: &[f64], previous: &[u32], target: &[u32]) -> Vec<u32> {
    let mut in_target = vec![false; points.len()];
    for &id in target {
        in_target[id as usize] = true;
    }
    let mut collider = Collider::new(view, pin_box, pin_box);
    // 1) Ekranda kalan eski işaretler, önem sırasıyla (hedefte olanlar önce).
    let mut old: Vec<u32> = previous.to_vec();
    old.sort_by(|&a, &b| (!in_target[a as usize]).cmp(&!in_target[b as usize]).then_with(|| by_number(priority[a as usize], priority[b as usize])));
    let mut result: Vec<u32> = Vec::new();
    let mut shown = vec![false; points.len()];
    for id in old {
        if result.len() >= limit {
            break;
        }
        if collider.try_add(id as usize, points[id as usize]) {
            result.push(id);
            shown[id as usize] = true;
        }
    }
    // 2) Boş yerlere yeni hedef işaretler.
    let mut left: Vec<u32> = Vec::new();
    for &id in target {
        if shown[id as usize] {
            continue;
        }
        if result.len() < limit && collider.try_add(id as usize, points[id as usize]) {
            result.push(id);
            shown[id as usize] = true;
        } else {
            left.push(id);
        }
    }
    // 3) Değiştirme yalnız gelen yer GERÇEKTEN daha önemliyse. Bir seferde en çok 12.
    left.sort_by(|&a, &b| by_number(priority[a as usize], priority[b as usize]));
    let mut swaps = 0;
    let mut blockers = Vec::new();
    for id in left {
        if swaps >= 12 {
            break;
        }
        let rank = priority[id as usize];
        collider.colliding(points[id as usize], &mut blockers);
        let blocker_items: Vec<u32> = if !blockers.is_empty() {
            result.iter().copied().filter(|&r| blockers.contains(&(r as usize))).collect()
        } else if result.len() >= limit {
            let mut free: Vec<u32> = result.iter().copied().filter(|&r| !in_target[r as usize]).collect();
            free.sort_by(|&a, &b| by_number(priority[b as usize], priority[a as usize]));
            free.truncate(1);
            free
        } else {
            Vec::new()
        };
        if blocker_items.is_empty() || blocker_items.iter().any(|&b| priority[b as usize] <= rank) {
            continue;
        }
        for old in &blocker_items {
            collider.remove(*old as usize);
            if let Some(at) = result.iter().position(|r| r == old) {
                result.remove(at);
            }
        }
        collider.add(id as usize, points[id as usize]);
        result.push(id);
        swaps += 1;
    }
    result
}

/// Uzaktan bakış kümesi.
#[derive(Clone, Debug)]
pub struct Cluster {
    /// Izgara hücresi (kimlik: "satır:sütun").
    pub row: f64,
    pub column: f64,
    pub point: Point,
    pub members: Vec<u32>,
}

/// Görünür alanı `cells × cells` ızgaraya böler, sonra ekranda `min_px`'ten yakın kümeleri birleştirir (büyük önce).
pub fn clusters(view: &View, cells: f64, min_px: f64, points: &[Point]) -> Vec<Cluster> {
    let south = view.latitude - view.latitude_delta / 2.0;
    let west = view.longitude - view.longitude_delta / 2.0;
    let cell_lat = view.latitude_delta / cells;
    let cell_lon = view.longitude_delta / cells;
    let mut slots: HashMap<(i64, i64), usize> = HashMap::new();
    let mut groups: Vec<(f64, f64, f64, f64, Vec<u32>)> = Vec::new();
    for (i, point) in points.iter().enumerate() {
        let row = ((point.latitude - south) / cell_lat).floor();
        let column = (wrap360(point.longitude - west) / cell_lon).floor();
        let slot = *slots.entry((row as i64, column as i64)).or_insert_with(|| {
            groups.push((row, column, 0.0, 0.0, Vec::new()));
            groups.len() - 1
        });
        let group = &mut groups[slot];
        group.2 += point.latitude;
        group.3 += point.longitude;
        group.4.push(i as u32);
    }
    let mut list: Vec<Cluster> = groups
        .into_iter()
        .map(|(row, column, sum_lat, sum_lon, members)| {
            let n = members.len() as f64;
            Cluster { row, column, point: Point::new(sum_lat / n, sum_lon / n), members }
        })
        .collect();
    let projector = Projector::new(view);
    for _ in 0..2 {
        let mut sorted = list;
        sorted.sort_by(|a, b| b.members.len().cmp(&a.members.len()));
        let mut kept: Vec<(Cluster, f64, f64)> = Vec::new();
        for cluster in sorted {
            let (x, y) = projector.project(cluster.point);
            let Some(near) = kept.iter_mut().find(|(_, kx, ky)| (kx - x).hypot(ky - y) < min_px) else {
                kept.push((cluster, x, y));
                continue;
            };
            let (a, b) = (near.0.members.len() as f64, cluster.members.len() as f64);
            let count = a + b;
            near.0.point = Point::new(
                (near.0.point.latitude * a + cluster.point.latitude * b) / count,
                (near.0.point.longitude * a + cluster.point.longitude * b) / count,
            );
            near.0.members.extend(cluster.members);
            let (mx, my) = projector.project(near.0.point);
            near.1 = mx;
            near.2 = my;
        }
        list = kept.into_iter().map(|(cluster, _, _)| cluster).collect();
    }
    list
}

#[cfg(test)]
mod tests {
    use super::*;

    fn view() -> View {
        View { latitude: 38.5, longitude: 27.5, latitude_delta: 1.0, longitude_delta: 1.0, width: 400.0, height: 400.0 }
    }

    #[test]
    fn cakisma_ve_ayiklama() {
        let v = view();
        let points = [Point::new(38.5, 27.5), Point::new(38.5001, 27.5001), Point::new(38.8, 27.8)];
        let mut out = [9u8; 3];
        declutter(&v, 40.0, 40.0, &points, &[0, 0, 0], &mut out);
        assert_eq!(out, [1, 0, 1]);
        declutter(&v, 40.0, 40.0, &points, &[2, 0, 0], &mut out);
        assert_eq!(out, [1, 1, 1]);
    }

    #[test]
    fn izgara_secimi() {
        let points: Vec<Point> = (0..10).map(|i| Point::new(38.0 + (i % 2) as f64 * 0.5, 27.0 + (i / 2) as f64 * 0.001)).collect();
        let priority: Vec<f64> = (0..10).map(|i| i as f64).collect();
        let rank: Vec<u32> = (0..10).collect();
        // Iki hücre (38,0 ve 38,5): her turda her hücreden en önemli.
        assert_eq!(pick_spread(&points, &priority, &rank, 1.0, 4), vec![0, 1, 2, 3]);
    }

    #[test]
    fn sabit_isaretler() {
        let v = view();
        let points = [Point::new(38.5, 27.5), Point::new(38.5001, 27.5001), Point::new(38.8, 27.8)];
        let priority = [5.0, 1.0, 3.0];
        // Eski işaret 0 ekranda; daha önemli 1 aynı yere gelir: 0 düşer, 1 girer.
        assert_eq!(sticky_pins(&v, 40.0, 10, &points, &priority, &[0], &[1, 2]), vec![2, 1]);
    }

    #[test]
    fn kumeler() {
        let v = view();
        let points = [Point::new(38.1, 27.1), Point::new(38.11, 27.11), Point::new(38.9, 27.9)];
        let list = clusters(&v, 6.0, 58.0, &points);
        assert_eq!(list.len(), 2);
        assert_eq!(list[0].members, vec![0, 1]);
    }
}
