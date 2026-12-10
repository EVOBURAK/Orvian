// Rust çekirdeğinin C arayüzü (core/orvian-core/src/ffi.rs). Kütüphane: lib/liborvian_core.a (aarch64-apple-ios).
// Yeniden üretmek: node scripts/build-core.mjs --ios
#pragma once
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

uint32_t orvian_abi_version(void);
uint32_t orvian_border_load(const double *data, size_t len);
int32_t orvian_in_turkey_many(const double *points, size_t count, double margin_km, uint8_t *out);
size_t orvian_simplify(const double *points, size_t count, double tolerance, uint32_t *out);
size_t orvian_snap_along(const double *route, size_t route_count, const double *items, size_t item_count, double near_m, double *out);
int64_t orvian_decode_polyline6(const uint8_t *shape, size_t len, double *out, size_t out_len);
uint32_t orvian_route_load(const double *points, size_t count);
void orvian_route_free(uint32_t id);
int32_t orvian_locate(uint32_t id, double latitude, double longitude, uint32_t hint, double previous_along, double heading,
                      double speed, double seconds, double *out);
int32_t orvian_locate_io(uint32_t id, double *io);
int32_t orvian_stop_order(const double *cost, size_t n, const uint32_t *middle, size_t count, int32_t finish, uint32_t *out);
uint32_t orvian_places_load(const double *rows, size_t count);
int64_t orvian_places_query(double latitude, double longitude, double latitude_delta, double longitude_delta, uint32_t *out, size_t out_len);
uint32_t orvian_provinces_load(const double *data, size_t len);
int32_t orvian_province_plates(const double *points, size_t count, uint32_t *out);
int32_t orvian_inside_province(uint32_t plate, const double *points, size_t count, uint8_t *out);
uint32_t orvian_towns_load(const double *cities, size_t count);
int64_t orvian_towns_along(const double *route, size_t count, double min_population, uint32_t limit, double *out, size_t out_len);
int64_t orvian_pick_spread(const double *points, const double *priority, const uint32_t *id_rank, size_t count, double latitude_delta,
                           uint32_t limit, uint32_t *out, size_t out_len);
int32_t orvian_declutter(const double *view, size_t view_len, const double *points, const uint8_t *modes, size_t count, uint8_t *out);
int64_t orvian_sticky_pins(const double *view, size_t view_len, const double *points, const double *priority, size_t count,
                           const uint32_t *previous, size_t previous_count, const uint32_t *target, size_t target_count, uint32_t *out);
int64_t orvian_clusters(const double *view, size_t view_len, const double *points, size_t count, double *out_clusters, uint32_t *out_members);
int32_t orvian_two_opt_open(const double *cost, size_t n, uint32_t *order, size_t count, double min_gain, uint32_t max_passes);
// ABI 4: yer adları ve kaynak birleştirme (adlar 0x1F ile ayrılmış UTF-8).
int32_t orvian_merge_twins(const uint8_t *primary_names, size_t primary_names_len, const double *primary_points, size_t primary_count,
                           const uint8_t *secondary_names, size_t secondary_names_len, const double *secondary_points, size_t secondary_count,
                           int32_t *out);
int32_t orvian_collapse_twins(const uint8_t *names, size_t names_len, const double *points, const uint8_t *trusted, const uint32_t *qids,
                              size_t count, uint8_t *out);
int64_t orvian_name_tokens(const uint8_t *name, size_t len, uint8_t *out, size_t out_len);

#ifdef __cplusplus
}
#endif
