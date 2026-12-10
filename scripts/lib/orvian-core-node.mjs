// Orvian çekirdeği (Rust) Node'da: bilgisayar için derlenen kütüphaneyi (core/orvian-core/target/release/orvian_core.dll|.so|.dylib)
// node:ffi ile yükler ve telefondaki Expo modülüyle (modules/orvian-core) AYNI arayüzü verir (src/core/types.ts NativeCore).
// Kütüphane yoksa ya da çekirdek kaynağı daha yeniyse önce derler (cargo gerekir). Node 26+ (node:ffi deneysel).
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.removeAllListeners('warning'); // "FFI is an experimental feature" uyarısı test çıktısını kirletmesin.
const ffi = await import('node:ffi');

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..');
const crate = path.join(root, 'core', 'orvian-core');
const file = process.platform === 'win32' ? 'orvian_core.dll' : process.platform === 'darwin' ? 'liborvian_core.dylib' : 'liborvian_core.so';
const library = path.join(crate, 'target', 'release', file);

function newestSource() {
  let newest = statSync(path.join(crate, 'Cargo.toml')).mtimeMs;
  for (const name of readdirSync(path.join(crate, 'src'))) {
    const full = path.join(crate, 'src', name);
    if (statSync(full).isFile()) newest = Math.max(newest, statSync(full).mtimeMs);
  }
  return newest;
}
if (!existsSync(library) || statSync(library).mtimeMs < newestSource()) {
  const cargo = process.platform === 'win32' ? path.join(os.homedir(), '.cargo', 'bin', 'cargo.exe') : 'cargo';
  execFileSync(cargo, ['rustc', '--release', '--lib', '--crate-type', 'cdylib'], { cwd: crate, stdio: ['ignore', 'ignore', 'inherit'] });
}

const P = 'pointer'; const U = 'uint64'; const D = 'double'; const I32 = 'int32'; const U32 = 'uint32'; const I64 = 'int64';
const { functions: c } = ffi.dlopen(library, {
  orvian_abi_version: { arguments: [], return: U32 },
  orvian_border_load: { arguments: [P, U], return: U32 },
  orvian_in_turkey_many: { arguments: [P, U, D, P], return: I32 },
  orvian_simplify: { arguments: [P, U, D, P], return: U },
  orvian_snap_along: { arguments: [P, U, P, U, D, P], return: U },
  orvian_decode_polyline6: { arguments: [P, U, P, U], return: I64 },
  orvian_route_load: { arguments: [P, U], return: U32 },
  orvian_route_free: { arguments: [U32], return: 'void' },
  orvian_locate_io: { arguments: [U32, P], return: I32 },
  orvian_stop_order: { arguments: [P, U, P, U, I32, P], return: I32 },
  orvian_places_load: { arguments: [P, U], return: U32 },
  orvian_places_query: { arguments: [D, D, D, D, P, U], return: I64 },
  orvian_provinces_load: { arguments: [P, U], return: U32 },
  orvian_province_plates: { arguments: [P, U, P], return: I32 },
  orvian_inside_province: { arguments: [U32, P, U, P], return: I32 },
  orvian_towns_load: { arguments: [P, U], return: U32 },
  orvian_towns_along: { arguments: [P, U, D, U32, P, U], return: I64 },
  orvian_pick_spread: { arguments: [P, P, P, U, D, U32, P, U], return: I64 },
  orvian_declutter: { arguments: [P, U, P, P, U, P], return: I32 },
  orvian_sticky_pins: { arguments: [P, U, P, P, U, P, U, P, U, P], return: I64 },
  orvian_clusters: { arguments: [P, U, P, U, P, P], return: I64 },
  orvian_two_opt_open: { arguments: [P, U, P, U, D, U32], return: I32 },
  orvian_merge_twins: { arguments: [P, U, P, U, P, U, P, U, P], return: I32 },
  orvian_collapse_twins: { arguments: [P, U, P, P, P, U, P], return: I32 },
  orvian_name_tokens: { arguments: [P, U, P, U], return: I64 },
});

// Boş typed array'in adresi 0 olabilir; Rust boş dilimi zaten null'la karşılar.
const ptr = (array) => (array.length ? ffi.getRawPointer(array) : 0n);
const big = (value) => BigInt(Math.max(0, Math.trunc(value)));
const num = (value) => Number(value);
const utf8 = (text) => Buffer.from(text, 'utf8');

/** @type {import('../../src/core/types').NativeCore} */
export const nodeCore = {
  abiVersion: () => num(c.orvian_abi_version()),
  borderLoad: (data) => num(c.orvian_border_load(ptr(data), big(data.length))),
  inTurkeyMany: (points, marginKm, out) => (out.length < points.length / 2 ? -2 : num(c.orvian_in_turkey_many(ptr(points), big(points.length / 2), marginKm, ptr(out)))),
  simplify: (points, tolerance, out) => (out.length < points.length / 2 ? -2 : num(c.orvian_simplify(ptr(points), big(points.length / 2), tolerance, ptr(out)))),
  snapAlong: (route, items, nearM, out) => (out.length < (items.length / 2) * 4 ? -2
    : num(c.orvian_snap_along(ptr(route), big(route.length / 2), ptr(items), big(items.length / 2), nearM, ptr(out)))),
  decodePolyline6: (shape, out) => { const bytes = Buffer.from(shape, 'utf8'); return num(c.orvian_decode_polyline6(ptr(bytes), big(bytes.length), ptr(out), big(out.length))); },
  routeLoad: (points) => num(c.orvian_route_load(ptr(points), big(points.length / 2))),
  routeFree: (id) => { c.orvian_route_free(id >>> 0); },
  locate: (id, io) => (io.length < 7 ? -2 : num(c.orvian_locate_io(id >>> 0, ptr(io)))),
  stopOrder: (cost, n, middle, finish, out) => (cost.length < n * n || out.length < middle.length ? -2
    : num(c.orvian_stop_order(ptr(cost), big(n), ptr(middle), big(middle.length), finish | 0, ptr(out)))),
  placesLoad: (rows) => num(c.orvian_places_load(ptr(rows), big(rows.length / 4))),
  placesQuery: (latitude, longitude, latitudeDelta, longitudeDelta, out) => num(c.orvian_places_query(latitude, longitude, latitudeDelta, longitudeDelta, ptr(out), big(out.length))),
  provincesLoad: (data) => num(c.orvian_provinces_load(ptr(data), big(data.length))),
  provincePlates: (points, out) => (out.length < points.length / 2 ? -2 : num(c.orvian_province_plates(ptr(points), big(points.length / 2), ptr(out)))),
  insideProvince: (plate, points, out) => (out.length < points.length / 2 ? -2 : num(c.orvian_inside_province(plate >>> 0, ptr(points), big(points.length / 2), ptr(out)))),
  townsLoad: (cities) => num(c.orvian_towns_load(ptr(cities), big(cities.length / 3))),
  townsAlong: (route, minPopulation, limit, out) => num(c.orvian_towns_along(ptr(route), big(route.length / 2), minPopulation, limit >>> 0, ptr(out), big(out.length))),
  pickSpread: (points, priority, idRank, latitudeDelta, limit, out) => {
    const count = points.length / 2;
    if (priority.length < count || idRank.length < count) return -2;
    return num(c.orvian_pick_spread(ptr(points), ptr(priority), ptr(idRank), big(count), latitudeDelta, limit >>> 0, ptr(out), big(out.length)));
  },
  declutter: (view, points, modes, out) => {
    const count = points.length / 2;
    if (modes.length < count || out.length < count) return -2;
    return num(c.orvian_declutter(ptr(view), big(view.length), ptr(points), ptr(modes), big(count), ptr(out)));
  },
  stickyPins: (view, points, priority, previous, target, out) => {
    const count = points.length / 2;
    if (priority.length < count || out.length < count) return -2;
    return num(c.orvian_sticky_pins(ptr(view), big(view.length), ptr(points), ptr(priority), big(count), ptr(previous), big(previous.length), ptr(target), big(target.length), ptr(out)));
  },
  clusters: (view, points, outClusters, outMembers) => {
    const count = points.length / 2;
    if (outClusters.length < count * 5 || outMembers.length < count) return -2;
    return num(c.orvian_clusters(ptr(view), big(view.length), ptr(points), big(count), ptr(outClusters), ptr(outMembers)));
  },
  twoOptOpen: (cost, n, order, minGain, maxPasses) => (cost.length < n * n ? -2
    : num(c.orvian_two_opt_open(ptr(cost), big(n), ptr(order), big(order.length), minGain, maxPasses >>> 0))),
  mergeTwins: (primaryNames, primaryPoints, secondaryNames, secondaryPoints, out) => {
    if (out.length < secondaryPoints.length / 2) return -2;
    const a = utf8(primaryNames); const b = utf8(secondaryNames);
    return num(c.orvian_merge_twins(ptr(a), big(a.length), ptr(primaryPoints), big(primaryPoints.length / 2), ptr(b), big(b.length), ptr(secondaryPoints), big(secondaryPoints.length / 2), ptr(out)));
  },
  collapseTwins: (names, points, trusted, qids, out) => {
    const count = points.length / 2;
    if (trusted.length < count || qids.length < count || out.length < count) return -2;
    const bytes = utf8(names);
    return num(c.orvian_collapse_twins(ptr(bytes), big(bytes.length), ptr(points), ptr(trusted), ptr(qids), big(count), ptr(out)));
  },
  nameTokens: (name) => {
    const bytes = utf8(name); const out = new Uint8Array(bytes.length * 4 + 16);
    const written = num(c.orvian_name_tokens(ptr(bytes), big(bytes.length), ptr(out), big(out.length)));
    return written < 0 ? '' : Buffer.from(out.buffer, 0, written).toString('utf8');
  },
};
