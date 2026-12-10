//! C arayüzü (iOS Swift'ten ve Android JNI katmanından çağrılır). Bütün veri JS'in Float64Array / Uint8Array /
//! Uint32Array belleği üzerinden KOPYASIZ geçer: işaretçi + uzunluk. Çıkış dizilerini JS ayırır (boyutu girişten bellidir).
//!
//! Güvenlik: işaretçiler çağıranın verdiği uzunlukta geçerli olmalı (JS sarıcısı `src/core/index.ts` boyutları denetler).

use crate::geo::{points_from_flat, Point};
use crate::markers::{self, View};
use crate::towns::{towns_along_route, City};
use crate::{best_stop_order, decode_polyline6, improve_open_path, locate, simplify_for_display, snap_along, Context, PlaceIndex, ProvinceIndex, Route, TurkeyBorder};
use std::sync::{Mutex, RwLock};

static BORDER: RwLock<Option<TurkeyBorder>> = RwLock::new(None);
static PLACES: RwLock<Option<PlaceIndex>> = RwLock::new(None);
static PROVINCES: RwLock<Option<ProvinceIndex>> = RwLock::new(None);
static CITIES: RwLock<Vec<City>> = RwLock::new(Vec::new());
/// Yüklü rotalar (en yeni sonda). Navigasyonda 1–3 rota (asıl + alternatifler) yeter; fazlası en eskiden silinir.
static ROUTES: Mutex<Vec<(u32, Route)>> = Mutex::new(Vec::new());
static NEXT_ROUTE: Mutex<u32> = Mutex::new(1);
const MAX_ROUTES: usize = 8;

/// Çekirdek sürümü (JS tarafı uyumsuz bir derlemeyi böyle anlar). Arayüz değişince artır.
pub const ABI_VERSION: u32 = 4;

#[no_mangle]
pub extern "C" fn orvian_abi_version() -> u32 {
    ABI_VERSION
}

unsafe fn slice<'a, T>(ptr: *const T, len: usize) -> &'a [T] {
    if ptr.is_null() || len == 0 { &[] } else { std::slice::from_raw_parts(ptr, len) }
}
unsafe fn slice_mut<'a, T>(ptr: *mut T, len: usize) -> &'a mut [T] {
    if ptr.is_null() || len == 0 { &mut [] } else { std::slice::from_raw_parts_mut(ptr, len) }
}

/// Türkiye sınırını yükler. `data`: `[halka sayısı, bbox×4, (nokta sayısı, boylam, enlem, …)×halka]`.
/// Dönüş: yüklenen halka sayısı (biçim bozuksa 0).
#[no_mangle]
pub unsafe extern "C" fn orvian_border_load(data: *const f64, len: usize) -> u32 {
    let data = slice(data, len);
    let Some(&count) = data.first() else { return 0 };
    if data.len() < 5 { return 0; }
    let bbox = [data[1], data[2], data[3], data[4]];
    let mut at = 5;
    let mut rings = Vec::with_capacity(count as usize);
    for _ in 0..count as usize {
        let Some(&n) = data.get(at) else { return 0 };
        let n = n as usize;
        at += 1;
        let Some(coords) = data.get(at..at + n * 2) else { return 0 };
        rings.push(coords.chunks_exact(2).map(|p| (p[0], p[1])).collect::<Vec<_>>());
        at += n * 2;
    }
    let loaded = rings.len() as u32;
    *BORDER.write().unwrap_or_else(|e| e.into_inner()) = Some(TurkeyBorder::new(&rings, bbox));
    loaded
}

/// `points`: `[enlem, boylam, …]` (`count` nokta); `out`: nokta başına 1/0. Sınır yüklenmemişse -1, yoksa 0.
#[no_mangle]
pub unsafe extern "C" fn orvian_in_turkey_many(points: *const f64, count: usize, margin_km: f64, out: *mut u8) -> i32 {
    let guard = BORDER.read().unwrap_or_else(|e| e.into_inner());
    let Some(border) = guard.as_ref() else { return -1 };
    let points = slice(points, count * 2);
    let out = slice_mut(out, count);
    for (i, p) in points.chunks_exact(2).enumerate() {
        out[i] = border.contains(p[0], p[1], margin_km) as u8;
    }
    0
}

/// Rota sadeleştirme. `tolerance` ≤ 0 ya da NaN: rota uzunluğundan seçilir. `out`: en az `count` yer; dönüş: tutulan sayısı.
#[no_mangle]
pub unsafe extern "C" fn orvian_simplify(points: *const f64, count: usize, tolerance: f64, out: *mut u32) -> usize {
    let points = points_from_flat(slice(points, count * 2));
    let tolerance = if tolerance.is_finite() && tolerance > 0.0 { Some(tolerance) } else { None };
    let kept = simplify_for_display(&points, tolerance);
    let out = slice_mut(out, count);
    let n = kept.len().min(out.len());
    out[..n].copy_from_slice(&kept[..n]);
    n
}

/// Rotaya oturtma. `out`: aday başına 4 sayı yer (`[sıra, along, offset, segment]`); dönüş: oturan sayısı.
#[no_mangle]
pub unsafe extern "C" fn orvian_snap_along(route: *const f64, route_count: usize, items: *const f64, item_count: usize, near_m: f64, out: *mut f64) -> usize {
    let route: Vec<Point> = points_from_flat(slice(route, route_count * 2));
    let items: Vec<Point> = points_from_flat(slice(items, item_count * 2));
    let found = snap_along(&route, &items, near_m);
    let out = slice_mut(out, item_count * 4);
    for (i, s) in found.iter().enumerate() {
        out[i * 4] = s.item as f64;
        out[i * 4 + 1] = s.along;
        out[i * 4 + 2] = s.offset;
        out[i * 4 + 3] = s.segment as f64;
    }
    found.len()
}

/// Rota çizgisini çözer. `out`: en az `len` sayı yer (her nokta en az 2 karakter). Dönüş: nokta sayısı, bozuksa -1.
#[no_mangle]
pub unsafe extern "C" fn orvian_decode_polyline6(shape: *const u8, len: usize, out: *mut f64, out_len: usize) -> i64 {
    let mut points = Vec::with_capacity(len);
    if decode_polyline6(slice(shape, len), &mut points).is_none() || points.len() > out_len { return -1; }
    slice_mut(out, points.len()).copy_from_slice(&points);
    (points.len() / 2) as i64
}

/// Rotayı yükler (birikimli mesafe + arama kutuları). Dönüş: rota kimliği (> 0).
#[no_mangle]
pub unsafe extern "C" fn orvian_route_load(points: *const f64, count: usize) -> u32 {
    let route = Route::new(points_from_flat(slice(points, count * 2)));
    let id = {
        let mut next = NEXT_ROUTE.lock().unwrap_or_else(|e| e.into_inner());
        let id = *next;
        *next = next.wrapping_add(1).max(1);
        id
    };
    let mut routes = ROUTES.lock().unwrap_or_else(|e| e.into_inner());
    if routes.len() >= MAX_ROUTES { routes.remove(0); }
    routes.push((id, route));
    id
}

#[no_mangle]
pub extern "C" fn orvian_route_free(id: u32) {
    ROUTES.lock().unwrap_or_else(|e| e.into_inner()).retain(|(key, _)| *key != id);
}

/// Konumu rotaya oturtur. `previous_along`, `heading`: yoksa NaN. `out`: `[parça, t, uzaklık, enlem, boylam]`.
/// Dönüş: 0 tamam, -1 rota yüklü değil (silinmiş: JS yeniden yükler).
#[no_mangle]
pub unsafe extern "C" fn orvian_locate(
    id: u32, latitude: f64, longitude: f64, hint: u32, previous_along: f64, heading: f64, speed: f64, seconds: f64, out: *mut f64,
) -> i32 {
    let routes = ROUTES.lock().unwrap_or_else(|e| e.into_inner());
    let Some((_, route)) = routes.iter().find(|(key, _)| *key == id) else { return -1 };
    let found = locate(route, Point::new(latitude, longitude), hint as usize, &Context { previous_along, heading, speed, seconds });
    let out = slice_mut(out, 5);
    out.copy_from_slice(&[found.segment as f64, found.t, found.distance, found.point.latitude, found.point.longitude]);
    0
}

/// `orvian_locate`'in tek diziyle hali (Kotlin'de 8 parametre sınırı var): `io` girişte
/// `[enlem, boylam, ipucu, önceki along, yön, hız, saniye]`, çıkışta `[parça, t, uzaklık, enlem, boylam]`.
#[no_mangle]
pub unsafe extern "C" fn orvian_locate_io(id: u32, io: *mut f64) -> i32 {
    let input = slice(io, 7);
    let Some(&[latitude, longitude, hint, previous_along, heading, speed, seconds]) = input.get(..7).map(|s| <&[f64; 7]>::try_from(s).unwrap()) else { return -2 };
    orvian_locate(id, latitude, longitude, hint.max(0.0) as u32, previous_along, heading, speed, seconds, io)
}

/// Durak sırası. `cost`: n×n; `middle`: ara indeksler (`count` tane); `finish` < 0: sabit son yok. `out`: `count` yer.
#[no_mangle]
pub unsafe extern "C" fn orvian_stop_order(cost: *const f64, n: usize, middle: *const u32, count: usize, finish: i32, out: *mut u32) -> i32 {
    let cost = slice(cost, n * n);
    let middle: Vec<usize> = slice(middle, count).iter().map(|&v| v as usize).collect();
    if middle.iter().any(|&v| v >= n) || finish >= n as i32 { return -1; }
    let order = best_stop_order(cost, n, &middle, if finish >= 0 { Some(finish as usize) } else { None });
    for (slot, value) in slice_mut(out, count).iter_mut().zip(order) { *slot = value as u32; }
    0
}

/// Gömülü yer veri setini yükler: satır başına `[enlem×1e5, boylam×1e5, site bağlantısı, bayraklar]`. Dönüş: satır sayısı.
#[no_mangle]
pub unsafe extern "C" fn orvian_places_load(rows: *const f64, count: usize) -> u32 {
    let index = PlaceIndex::new(slice(rows, count * 4));
    let loaded = index.len() as u32;
    *PLACES.write().unwrap_or_else(|e| e.into_inner()) = Some(index);
    loaded
}

/// Alandaki satırlar, gösterilecek sırayla. `out`: en az satır sayısı kadar yer. Dönüş: bulunan sayısı, yüklü değilse -1.
#[no_mangle]
pub unsafe extern "C" fn orvian_places_query(latitude: f64, longitude: f64, latitude_delta: f64, longitude_delta: f64, out: *mut u32, out_len: usize) -> i64 {
    let guard = PLACES.read().unwrap_or_else(|e| e.into_inner());
    let Some(index) = guard.as_ref() else { return -1 };
    let mut found = Vec::new();
    index.query(latitude, longitude, latitude_delta, longitude_delta, &mut found);
    let n = found.len().min(out_len);
    slice_mut(out, n).copy_from_slice(&found[..n]);
    n as i64
}

/// İl sınırlarını yükler (biçim: provinces.rs `from_flat`). Dönüş: il sayısı, bozuksa 0.
#[no_mangle]
pub unsafe extern "C" fn orvian_provinces_load(data: *const f64, len: usize) -> u32 {
    let Some(index) = ProvinceIndex::from_flat(slice(data, len)) else { return 0 };
    let loaded = index.len() as u32;
    *PROVINCES.write().unwrap_or_else(|e| e.into_inner()) = Some(index);
    loaded
}

/// Noktaların illeri (plaka; il dışı 0). Yüklü değilse -1.
#[no_mangle]
pub unsafe extern "C" fn orvian_province_plates(points: *const f64, count: usize, out: *mut u32) -> i32 {
    let guard = PROVINCES.read().unwrap_or_else(|e| e.into_inner());
    let Some(index) = guard.as_ref() else { return -1 };
    let out = slice_mut(out, count);
    for (i, p) in slice(points, count * 2).chunks_exact(2).enumerate() {
        out[i] = index.plate_at(p[0], p[1]);
    }
    0
}

/// Noktalar bu ilin içinde mi (1/0). Yüklü değilse -1.
#[no_mangle]
pub unsafe extern "C" fn orvian_inside_province(plate: u32, points: *const f64, count: usize, out: *mut u8) -> i32 {
    let guard = PROVINCES.read().unwrap_or_else(|e| e.into_inner());
    let Some(index) = guard.as_ref() else { return -1 };
    let out = slice_mut(out, count);
    for (i, p) in slice(points, count * 2).chunks_exact(2).enumerate() {
        out[i] = index.inside(plate, p[0], p[1]) as u8;
    }
    0
}

/// Şehir kataloğu: `[enlem, boylam, nüfus]` × `count`. Dönüş: şehir sayısı.
#[no_mangle]
pub unsafe extern "C" fn orvian_towns_load(cities: *const f64, count: usize) -> u32 {
    let list: Vec<City> = slice(cities, count * 3).chunks_exact(3).map(|c| City { latitude: c[0], longitude: c[1], population: c[2] }).collect();
    let loaded = list.len() as u32;
    *CITIES.write().unwrap_or_else(|e| e.into_inner()) = list;
    loaded
}

/// Yol üstü şehirler. `out`: şehir başına 6 sayı `[katalog sırası, along, offset, enlem, boylam, rol (0 başlangıç, 1 ara, 2 varış)]`,
/// en çok `out_len / 6`. Dönüş: bulunan sayısı; katalog yüklü değilse -1.
#[no_mangle]
pub unsafe extern "C" fn orvian_towns_along(route: *const f64, count: usize, min_population: f64, limit: u32, out: *mut f64, out_len: usize) -> i64 {
    let cities = CITIES.read().unwrap_or_else(|e| e.into_inner());
    if cities.is_empty() { return -1; }
    let route = points_from_flat(slice(route, count * 2));
    let towns = towns_along_route(&route, &cities, min_population, limit as usize);
    let out = slice_mut(out, out_len);
    let n = towns.len().min(out.len() / 6);
    for (i, t) in towns.iter().take(n).enumerate() {
        out[i * 6..i * 6 + 6].copy_from_slice(&[t.city as f64, t.along, t.offset, t.route_point.latitude, t.route_point.longitude, t.role as u8 as f64]);
    }
    n as i64
}

/// `view`: `[enlem, boylam, enlem aralığı, boylam aralığı, genişlik, yükseklik, …]`.
unsafe fn read_view<'a>(view: *const f64, len: usize) -> Option<(View, &'a [f64])> {
    let data: &'a [f64] = slice(view, len);
    if data.len() < 6 { return None; }
    Some((View { latitude: data[0], longitude: data[1], latitude_delta: data[2], longitude_delta: data[3], width: data[4], height: data[5] }, &data[6..]))
}

/// Yoğun alanda işaret seçimi. `out`: en az `limit` yer. Dönüş: seçilen sayısı.
#[no_mangle]
pub unsafe extern "C" fn orvian_pick_spread(points: *const f64, priority: *const f64, id_rank: *const u32, count: usize, latitude_delta: f64, limit: u32, out: *mut u32, out_len: usize) -> i64 {
    let points = points_from_flat(slice(points, count * 2));
    let picked = markers::pick_spread(&points, slice(priority, count), slice(id_rank, count), latitude_delta, limit as usize);
    let out = slice_mut(out, out_len);
    let n = picked.len().min(out.len());
    out[..n].copy_from_slice(&picked[..n]);
    n as i64
}

/// Çakışma ayıklama. `view` + `[kutu genişliği, kutu yüksekliği]`; `modes`: öğe başına 0 dene, 1 koşulsuz ekle, 2 eklemeden tut.
/// `out`: öğe başına 1 tutulur / 0 düşer.
#[no_mangle]
pub unsafe extern "C" fn orvian_declutter(view: *const f64, view_len: usize, points: *const f64, modes: *const u8, count: usize, out: *mut u8) -> i32 {
    let Some((view, rest)) = read_view(view, view_len) else { return -2 };
    if rest.len() < 2 { return -2; }
    let points = points_from_flat(slice(points, count * 2));
    markers::declutter(&view, rest[0], rest[1], &points, slice(modes, count), slice_mut(out, count));
    0
}

/// Sabit işaretler. `view` + `[kutu, en çok işaret]`; `previous`, `target`: öğe sıraları. `out`: en az `count` yer.
#[no_mangle]
pub unsafe extern "C" fn orvian_sticky_pins(
    view: *const f64, view_len: usize, points: *const f64, priority: *const f64, count: usize,
    previous: *const u32, previous_count: usize, target: *const u32, target_count: usize, out: *mut u32,
) -> i64 {
    let Some((view, rest)) = read_view(view, view_len) else { return -2 };
    if rest.len() < 2 { return -2; }
    let previous = slice(previous, previous_count);
    let target = slice(target, target_count);
    if previous.iter().chain(target).any(|&i| i as usize >= count) { return -2; }
    let points = points_from_flat(slice(points, count * 2));
    let pins = markers::sticky_pins(&view, rest[0], rest[1].max(0.0) as usize, &points, slice(priority, count), previous, target);
    let out = slice_mut(out, count);
    let n = pins.len().min(out.len());
    out[..n].copy_from_slice(&pins[..n]);
    n as i64
}

/// Uzaktan bakış kümeleri. `view` + `[hücre sayısı, birleştirme pikseli]`. `out_clusters`: küme başına 5 sayı
/// `[satır, sütun, üye sayısı, enlem, boylam]` (en az `count × 5`); `out_members`: üyeler küme sırasıyla art arda (`count`).
/// Dönüş: küme sayısı.
#[no_mangle]
pub unsafe extern "C" fn orvian_clusters(view: *const f64, view_len: usize, points: *const f64, count: usize, out_clusters: *mut f64, out_members: *mut u32) -> i64 {
    let Some((view, rest)) = read_view(view, view_len) else { return -2 };
    if rest.len() < 2 { return -2; }
    let points = points_from_flat(slice(points, count * 2));
    let list = markers::clusters(&view, rest[0], rest[1], &points);
    let clusters = slice_mut(out_clusters, count * 5);
    let members = slice_mut(out_members, count);
    let mut at = 0;
    for (i, cluster) in list.iter().enumerate() {
        clusters[i * 5..i * 5 + 5].copy_from_slice(&[cluster.row, cluster.column, cluster.members.len() as f64, cluster.point.latitude, cluster.point.longitude]);
        members[at..at + cluster.members.len()].copy_from_slice(&cluster.members);
        at += cluster.members.len();
    }
    list.len() as i64
}

/// Açık yol 2-opt. `cost`: n×n; `order` (girişte sıra, çıkışta kısaltılmış) `count` indeks.
#[no_mangle]
pub unsafe extern "C" fn orvian_two_opt_open(cost: *const f64, n: usize, order: *mut u32, count: usize, min_gain: f64, max_passes: u32) -> i32 {
    let cost = slice(cost, n * n);
    let raw = slice_mut(order, count);
    let mut list: Vec<usize> = raw.iter().map(|&v| v as usize).collect();
    if list.iter().any(|&v| v >= n) { return -1; }
    improve_open_path(cost, n, &mut list, min_gain, max_passes as usize);
    for (slot, value) in raw.iter_mut().zip(list) { *slot = value as u32; }
    0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn c_arayuzu_uctan_uca() {
        // Kare sınır: 1 halka, bbox, 5 nokta.
        let data = [1.0, 27.0, 38.0, 28.0, 39.0, 5.0, 27.0, 38.0, 28.0, 38.0, 28.0, 39.0, 27.0, 39.0, 27.0, 38.0];
        assert_eq!(unsafe { orvian_border_load(data.as_ptr(), data.len()) }, 1);
        let points = [38.5, 27.5, 40.0, 27.5];
        let mut out = [9u8; 2];
        assert_eq!(unsafe { orvian_in_turkey_many(points.as_ptr(), 2, 0.0, out.as_mut_ptr()) }, 0);
        assert_eq!(out, [1, 0]);
    }
}

// ---- Yer adları ve kaynak birleştirme (ABI 4) ----------------------------------------------------------------------
// Ad listeleri tek UTF-8 dizi olarak gelir: adlar 0x1F (birim ayırıcı) ile ayrılır (JS adlardan bu karakteri siler).

fn split_names<'a>(data: &'a [u8], count: usize) -> Option<Vec<std::borrow::Cow<'a, str>>> {
    if count == 0 { return Some(Vec::new()); }
    let names: Vec<_> = data.split(|&b| b == 0x1F).map(String::from_utf8_lossy).collect();
    (names.len() == count).then_some(names)
}

/// Kaynak birleştirme: `secondary` kaydı başına ikizinin birleşik listedeki sırası, yoksa -1 (`out`, `secondary_count`).
/// Noktalar `[enlem, boylam]` (konumsuz: NaN). Ad sayısı tutmazsa -2.
#[no_mangle]
pub unsafe extern "C" fn orvian_merge_twins(
    primary_names: *const u8, primary_names_len: usize, primary_points: *const f64, primary_count: usize,
    secondary_names: *const u8, secondary_names_len: usize, secondary_points: *const f64, secondary_count: usize,
    out: *mut i32,
) -> i32 {
    let (Some(first), Some(second)) = (
        split_names(slice(primary_names, primary_names_len), primary_count),
        split_names(slice(secondary_names, secondary_names_len), secondary_count),
    ) else { return -2 };
    let first: Vec<&str> = first.iter().map(|name| name.as_ref()).collect();
    let second: Vec<&str> = second.iter().map(|name| name.as_ref()).collect();
    let twins = crate::twins::merge_twins(
        &first, &points_from_flat(slice(primary_points, primary_count * 2)),
        &second, &points_from_flat(slice(secondary_points, secondary_count * 2)),
    );
    slice_mut(out, secondary_count).copy_from_slice(&twins);
    0
}

/// İkiz ayıklama: `out` kayıt başına 1 (at) / 0. `trusted` 1/0, `qids` 0 = kimlik yok. Ad sayısı tutmazsa -2.
#[no_mangle]
pub unsafe extern "C" fn orvian_collapse_twins(
    names: *const u8, names_len: usize, points: *const f64, trusted: *const u8, qids: *const u32, count: usize, out: *mut u8,
) -> i32 {
    let Some(list) = split_names(slice(names, names_len), count) else { return -2 };
    let list: Vec<&str> = list.iter().map(|name| name.as_ref()).collect();
    let drop = crate::twins::collapse_twins(&list, &points_from_flat(slice(points, count * 2)), slice(trusted, count), slice(qids, count));
    slice_mut(out, count).copy_from_slice(&drop);
    0
}

/// Ad kelimeleri: `out`'a "bütün kelimeler" + satır sonu + "ayırt edici kelimeler" (boşlukla) yazılır.
/// Dönüş: yazılan bayt; yer yetmezse -2.
#[no_mangle]
pub unsafe extern "C" fn orvian_name_tokens(name: *const u8, len: usize, out: *mut u8, out_len: usize) -> i64 {
    let tokens = crate::names::name_tokens(&String::from_utf8_lossy(slice(name, len)));
    let text = tokens.all.join(" ") + "\n" + &tokens.core.join(" ");
    if text.len() > out_len { return -2; }
    slice_mut(out, text.len()).copy_from_slice(text.as_bytes());
    text.len() as i64
}
