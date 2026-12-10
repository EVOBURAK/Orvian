//! Android köprüsü: `modules/orvian-core/android/.../OrvianCoreJni.kt` içindeki `external fun`'lar. Kotlin, JS'in
//! typed array belleğini `toDirectBuffer()` ile kopyasız verir; burada adresi alınıp C arayüzüne (ffi.rs) geçilir.

use crate::ffi;
use jni_sys::{jclass, jdouble, jint, jobject, JNIEnv};

unsafe fn address<T>(env: *mut JNIEnv, buffer: jobject) -> *mut T {
    if buffer.is_null() {
        return std::ptr::null_mut();
    }
    match (**env).GetDirectBufferAddress {
        Some(get) => get(env, buffer) as *mut T,
        None => std::ptr::null_mut(),
    }
}

#[no_mangle]
pub extern "system" fn Java_expo_modules_orviancore_OrvianCoreJni_abiVersion(_env: *mut JNIEnv, _class: jclass) -> jint {
    ffi::orvian_abi_version() as jint
}

#[no_mangle]
pub unsafe extern "system" fn Java_expo_modules_orviancore_OrvianCoreJni_borderLoad(env: *mut JNIEnv, _class: jclass, data: jobject, len: jint) -> jint {
    ffi::orvian_border_load(address::<f64>(env, data), len.max(0) as usize) as jint
}

#[no_mangle]
pub unsafe extern "system" fn Java_expo_modules_orviancore_OrvianCoreJni_inTurkeyMany(
    env: *mut JNIEnv, _class: jclass, points: jobject, count: jint, margin_km: jdouble, out: jobject,
) -> jint {
    ffi::orvian_in_turkey_many(address::<f64>(env, points), count.max(0) as usize, margin_km, address::<u8>(env, out))
}

#[no_mangle]
pub unsafe extern "system" fn Java_expo_modules_orviancore_OrvianCoreJni_simplify(
    env: *mut JNIEnv, _class: jclass, points: jobject, count: jint, tolerance: jdouble, out: jobject,
) -> jint {
    ffi::orvian_simplify(address::<f64>(env, points), count.max(0) as usize, tolerance, address::<u32>(env, out)) as jint
}

#[no_mangle]
pub unsafe extern "system" fn Java_expo_modules_orviancore_OrvianCoreJni_snapAlong(
    env: *mut JNIEnv, _class: jclass, route: jobject, route_count: jint, items: jobject, item_count: jint, near_m: jdouble, out: jobject,
) -> jint {
    ffi::orvian_snap_along(
        address::<f64>(env, route), route_count.max(0) as usize,
        address::<f64>(env, items), item_count.max(0) as usize, near_m, address::<f64>(env, out),
    ) as jint
}

#[no_mangle]
pub unsafe extern "system" fn Java_expo_modules_orviancore_OrvianCoreJni_decodePolyline6(
    env: *mut JNIEnv, _class: jclass, shape: jobject, len: jint, out: jobject, out_len: jint,
) -> jint {
    ffi::orvian_decode_polyline6(address::<u8>(env, shape), len.max(0) as usize, address::<f64>(env, out), out_len.max(0) as usize) as jint
}

#[no_mangle]
pub unsafe extern "system" fn Java_expo_modules_orviancore_OrvianCoreJni_routeLoad(env: *mut JNIEnv, _class: jclass, points: jobject, count: jint) -> jint {
    ffi::orvian_route_load(address::<f64>(env, points), count.max(0) as usize) as jint
}

#[no_mangle]
pub extern "system" fn Java_expo_modules_orviancore_OrvianCoreJni_routeFree(_env: *mut JNIEnv, _class: jclass, id: jint) {
    ffi::orvian_route_free(id as u32)
}

#[no_mangle]
pub unsafe extern "system" fn Java_expo_modules_orviancore_OrvianCoreJni_locate(env: *mut JNIEnv, _class: jclass, id: jint, io: jobject) -> jint {
    ffi::orvian_locate_io(id as u32, address::<f64>(env, io))
}

#[no_mangle]
pub unsafe extern "system" fn Java_expo_modules_orviancore_OrvianCoreJni_stopOrder(
    env: *mut JNIEnv, _class: jclass, cost: jobject, n: jint, middle: jobject, count: jint, finish: jint, out: jobject,
) -> jint {
    ffi::orvian_stop_order(address::<f64>(env, cost), n.max(0) as usize, address::<u32>(env, middle), count.max(0) as usize, finish, address::<u32>(env, out))
}

#[no_mangle]
pub unsafe extern "system" fn Java_expo_modules_orviancore_OrvianCoreJni_placesLoad(env: *mut JNIEnv, _class: jclass, rows: jobject, count: jint) -> jint {
    ffi::orvian_places_load(address::<f64>(env, rows), count.max(0) as usize) as jint
}

#[no_mangle]
pub unsafe extern "system" fn Java_expo_modules_orviancore_OrvianCoreJni_placesQuery(
    env: *mut JNIEnv, _class: jclass, latitude: jdouble, longitude: jdouble, latitude_delta: jdouble, longitude_delta: jdouble, out: jobject, out_len: jint,
) -> jint {
    ffi::orvian_places_query(latitude, longitude, latitude_delta, longitude_delta, address::<u32>(env, out), out_len.max(0) as usize) as jint
}

#[no_mangle]
pub unsafe extern "system" fn Java_expo_modules_orviancore_OrvianCoreJni_provincesLoad(env: *mut JNIEnv, _class: jclass, data: jobject, len: jint) -> jint {
    ffi::orvian_provinces_load(address::<f64>(env, data), len.max(0) as usize) as jint
}

#[no_mangle]
pub unsafe extern "system" fn Java_expo_modules_orviancore_OrvianCoreJni_provincePlates(env: *mut JNIEnv, _class: jclass, points: jobject, count: jint, out: jobject) -> jint {
    ffi::orvian_province_plates(address::<f64>(env, points), count.max(0) as usize, address::<u32>(env, out))
}

#[no_mangle]
pub unsafe extern "system" fn Java_expo_modules_orviancore_OrvianCoreJni_insideProvince(env: *mut JNIEnv, _class: jclass, plate: jint, points: jobject, count: jint, out: jobject) -> jint {
    ffi::orvian_inside_province(plate.max(0) as u32, address::<f64>(env, points), count.max(0) as usize, address::<u8>(env, out))
}

#[no_mangle]
pub unsafe extern "system" fn Java_expo_modules_orviancore_OrvianCoreJni_townsLoad(env: *mut JNIEnv, _class: jclass, cities: jobject, count: jint) -> jint {
    ffi::orvian_towns_load(address::<f64>(env, cities), count.max(0) as usize) as jint
}

#[no_mangle]
pub unsafe extern "system" fn Java_expo_modules_orviancore_OrvianCoreJni_townsAlong(
    env: *mut JNIEnv, _class: jclass, route: jobject, count: jint, min_population: jdouble, limit: jint, out: jobject, out_len: jint,
) -> jint {
    ffi::orvian_towns_along(address::<f64>(env, route), count.max(0) as usize, min_population, limit.max(0) as u32, address::<f64>(env, out), out_len.max(0) as usize) as jint
}

#[no_mangle]
pub unsafe extern "system" fn Java_expo_modules_orviancore_OrvianCoreJni_pickSpread(
    env: *mut JNIEnv, _class: jclass, points: jobject, priority: jobject, id_rank: jobject, count: jint, latitude_delta: jdouble, limit: jint, out: jobject, out_len: jint,
) -> jint {
    ffi::orvian_pick_spread(
        address::<f64>(env, points), address::<f64>(env, priority), address::<u32>(env, id_rank), count.max(0) as usize,
        latitude_delta, limit.max(0) as u32, address::<u32>(env, out), out_len.max(0) as usize,
    ) as jint
}

#[no_mangle]
pub unsafe extern "system" fn Java_expo_modules_orviancore_OrvianCoreJni_declutter(
    env: *mut JNIEnv, _class: jclass, view: jobject, view_len: jint, points: jobject, modes: jobject, count: jint, out: jobject,
) -> jint {
    ffi::orvian_declutter(address::<f64>(env, view), view_len.max(0) as usize, address::<f64>(env, points), address::<u8>(env, modes), count.max(0) as usize, address::<u8>(env, out))
}

#[no_mangle]
pub unsafe extern "system" fn Java_expo_modules_orviancore_OrvianCoreJni_stickyPins(
    env: *mut JNIEnv, _class: jclass, view: jobject, view_len: jint, points: jobject, priority: jobject, count: jint,
    previous: jobject, previous_count: jint, target: jobject, target_count: jint, out: jobject,
) -> jint {
    ffi::orvian_sticky_pins(
        address::<f64>(env, view), view_len.max(0) as usize, address::<f64>(env, points), address::<f64>(env, priority), count.max(0) as usize,
        address::<u32>(env, previous), previous_count.max(0) as usize, address::<u32>(env, target), target_count.max(0) as usize, address::<u32>(env, out),
    ) as jint
}

#[no_mangle]
pub unsafe extern "system" fn Java_expo_modules_orviancore_OrvianCoreJni_clusters(
    env: *mut JNIEnv, _class: jclass, view: jobject, view_len: jint, points: jobject, count: jint, out_clusters: jobject, out_members: jobject,
) -> jint {
    ffi::orvian_clusters(address::<f64>(env, view), view_len.max(0) as usize, address::<f64>(env, points), count.max(0) as usize, address::<f64>(env, out_clusters), address::<u32>(env, out_members)) as jint
}

#[no_mangle]
pub unsafe extern "system" fn Java_expo_modules_orviancore_OrvianCoreJni_twoOptOpen(
    env: *mut JNIEnv, _class: jclass, cost: jobject, n: jint, order: jobject, count: jint, min_gain: jdouble, max_passes: jint,
) -> jint {
    ffi::orvian_two_opt_open(address::<f64>(env, cost), n.max(0) as usize, address::<u32>(env, order), count.max(0) as usize, min_gain, max_passes.max(0) as u32)
}

#[no_mangle]
pub unsafe extern "system" fn Java_expo_modules_orviancore_OrvianCoreJni_mergeTwins(
    env: *mut JNIEnv, _class: jclass, primary_names: jobject, primary_names_len: jint, primary_points: jobject, primary_count: jint,
    secondary_names: jobject, secondary_names_len: jint, secondary_points: jobject, secondary_count: jint, out: jobject,
) -> jint {
    ffi::orvian_merge_twins(
        address::<u8>(env, primary_names), primary_names_len.max(0) as usize, address::<f64>(env, primary_points), primary_count.max(0) as usize,
        address::<u8>(env, secondary_names), secondary_names_len.max(0) as usize, address::<f64>(env, secondary_points), secondary_count.max(0) as usize,
        address::<i32>(env, out),
    )
}

#[no_mangle]
pub unsafe extern "system" fn Java_expo_modules_orviancore_OrvianCoreJni_collapseTwins(
    env: *mut JNIEnv, _class: jclass, names: jobject, names_len: jint, points: jobject, trusted: jobject, qids: jobject, count: jint, out: jobject,
) -> jint {
    ffi::orvian_collapse_twins(
        address::<u8>(env, names), names_len.max(0) as usize, address::<f64>(env, points), address::<u8>(env, trusted),
        address::<u32>(env, qids), count.max(0) as usize, address::<u8>(env, out),
    )
}

#[no_mangle]
pub unsafe extern "system" fn Java_expo_modules_orviancore_OrvianCoreJni_nameTokens(
    env: *mut JNIEnv, _class: jclass, name: jobject, len: jint, out: jobject, out_len: jint,
) -> jint {
    ffi::orvian_name_tokens(address::<u8>(env, name), len.max(0) as usize, address::<u8>(env, out), out_len.max(0) as usize) as jint
}
