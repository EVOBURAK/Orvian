//! ORVIAN ÇEKİRDEĞİ — uygulamanın bütün hesap işleri (9 Aralık 2026'dan beri JS yedeği YOK).
//!
//! Rust kodu yalnız yeni bir native derlemeyle (TestFlight / Android) gelir: çekirdeği değiştirince `ABI_VERSION`'ı artır
//! (ffi.rs ve src/core/types.ts), `node scripts/build-core.mjs` ile ikilileri üret, yeni derleme al. Çekirdeksiz derlemede
//! (Expo Go, eski sürüm) uygulama "güncel sürümü kur" ekranında kalır. Testler: `cargo test` ve Node'da
//! `node scripts/test-routing.mjs` (Rust'ı node:ffi ile yükler: scripts/lib/orvian-core-node.mjs).
//!
//! Koordinatlar FFI'ya uygun düz dizilerdir: `[enlem0, boylam0, enlem1, boylam1, …]`.
//!
//! | Rust               | Uygulamadaki kullanıcı                          |
//! |--------------------|-------------------------------------------------|
//! | `geo`              | `src/routing/geo.ts` (polyline6 çözme)          |
//! | `simplify`         | `src/services/routeDisplay.ts`                  |
//! | `border`           | `src/data/turkeyBorder.ts` (Türkiye'de mi?)     |
//! | `along`            | `src/routing/along.ts` (ışık, radar, bildirim)  |
//! | `locate`           | `src/routing/engine.ts` (navigasyon oturtma)    |
//! | `order`            | `src/routing/matrix.ts`, `services/dayPlanner`  |
//! | `places`           | `src/data/turkeyPlaces.ts` (offlinePlacesIn)    |
//! | `provinces`        | `src/data/provinceLocation.ts` (il sınırları)   |
//! | `towns`            | `src/services/routeTowns.ts` (yol üstü şehirler)|
//! | `markers`          | `src/services/mapGeometry.ts`, `MapScreen`      |
//! | `names`            | `services/coordinateRefine.ts` (ad kelimeleri)  |
//! | `twins`            | `services/nearbyPlaces.ts` (kaynak birleştirme) |

pub mod along;
pub mod border;
pub mod ffi;
pub mod geo;
pub mod locate;
pub mod order;
pub mod markers;
pub mod names;
pub mod places;
pub mod provinces;
pub mod simplify;
pub mod towns;
pub mod twins;
#[cfg(target_os = "android")]
mod jni;

pub use along::{snap_along, Snapped};
pub use border::TurkeyBorder;
pub use geo::{bearing_between, decode_polyline6, distance_meters, project_on_segment, Point};
pub use locate::{locate, Context, Located, Route};
pub use order::{best_stop_order, improve_open_path};
pub use places::PlaceIndex;
pub use provinces::ProvinceIndex;
pub use simplify::simplify_for_display;
