import ExpoModulesCore

/// JS ↔ Rust köprüsü (src/core/index.ts). Diziler JS'in typed array belleği üzerinden KOPYASIZ geçer (rawPointer);
/// çıkış dizilerini JS ayırır. C işlevleri orvian_core.h'de, gövdeleri lib/liborvian_core.a içinde (Rust).
public class OrvianCoreModule: Module {
  public func definition() -> ModuleDefinition {
    Name("OrvianCore")

    Function("abiVersion") { () -> Int in
      Int(orvian_abi_version())
    }

    Function("borderLoad") { (data: Float64Array) -> Int in
      Int(orvian_border_load(data.rawPointer.assumingMemoryBound(to: Double.self), data.length))
    }

    Function("inTurkeyMany") { (points: Float64Array, marginKm: Double, out: Uint8Array) -> Int in
      let count = points.length / 2
      guard out.length >= count else { return -2 }
      return Int(orvian_in_turkey_many(points.rawPointer.assumingMemoryBound(to: Double.self), count, marginKm,
                                       out.rawPointer.assumingMemoryBound(to: UInt8.self)))
    }

    Function("simplify") { (points: Float64Array, tolerance: Double, out: Uint32Array) -> Int in
      let count = points.length / 2
      guard out.length >= count else { return -2 }
      return Int(orvian_simplify(points.rawPointer.assumingMemoryBound(to: Double.self), count, tolerance,
                                 out.rawPointer.assumingMemoryBound(to: UInt32.self)))
    }

    Function("snapAlong") { (route: Float64Array, items: Float64Array, nearM: Double, out: Float64Array) -> Int in
      let itemCount = items.length / 2
      guard out.length >= itemCount * 4 else { return -2 }
      return Int(orvian_snap_along(route.rawPointer.assumingMemoryBound(to: Double.self), route.length / 2,
                                   items.rawPointer.assumingMemoryBound(to: Double.self), itemCount, nearM,
                                   out.rawPointer.assumingMemoryBound(to: Double.self)))
    }

    Function("decodePolyline6") { (shape: String, out: Float64Array) -> Int in
      var bytes = Array(shape.utf8)
      return bytes.withUnsafeMutableBufferPointer { buffer in
        Int(orvian_decode_polyline6(buffer.baseAddress, buffer.count, out.rawPointer.assumingMemoryBound(to: Double.self), out.length))
      }
    }

    Function("routeLoad") { (points: Float64Array) -> Int in
      Int(orvian_route_load(points.rawPointer.assumingMemoryBound(to: Double.self), points.length / 2))
    }

    Function("routeFree") { (id: Int) in
      orvian_route_free(UInt32(truncatingIfNeeded: id))
    }

    // io: girişte [enlem, boylam, ipucu, önceki along, yön, hız, saniye], çıkışta [parça, t, uzaklık, enlem, boylam].
    Function("locate") { (id: Int, io: Float64Array) -> Int in
      guard io.length >= 7 else { return -2 }
      return Int(orvian_locate_io(UInt32(truncatingIfNeeded: id), io.rawPointer.assumingMemoryBound(to: Double.self)))
    }

    Function("stopOrder") { (cost: Float64Array, n: Int, middle: Uint32Array, finish: Int, out: Uint32Array) -> Int in
      guard n >= 0, cost.length >= n * n, out.length >= middle.length else { return -2 }
      return Int(orvian_stop_order(cost.rawPointer.assumingMemoryBound(to: Double.self), n,
                                   middle.rawPointer.assumingMemoryBound(to: UInt32.self), middle.length, Int32(finish),
                                   out.rawPointer.assumingMemoryBound(to: UInt32.self)))
    }

    Function("placesLoad") { (rows: Float64Array) -> Int in
      Int(orvian_places_load(rows.rawPointer.assumingMemoryBound(to: Double.self), rows.length / 4))
    }

    Function("placesQuery") { (latitude: Double, longitude: Double, latitudeDelta: Double, longitudeDelta: Double, out: Uint32Array) -> Int in
      Int(orvian_places_query(latitude, longitude, latitudeDelta, longitudeDelta, out.rawPointer.assumingMemoryBound(to: UInt32.self), out.length))
    }

    Function("provincesLoad") { (data: Float64Array) -> Int in
      Int(orvian_provinces_load(data.rawPointer.assumingMemoryBound(to: Double.self), data.length))
    }

    Function("provincePlates") { (points: Float64Array, out: Uint32Array) -> Int in
      let count = points.length / 2
      guard out.length >= count else { return -2 }
      return Int(orvian_province_plates(points.rawPointer.assumingMemoryBound(to: Double.self), count,
                                        out.rawPointer.assumingMemoryBound(to: UInt32.self)))
    }

    Function("insideProvince") { (plate: Int, points: Float64Array, out: Uint8Array) -> Int in
      let count = points.length / 2
      guard plate >= 0, out.length >= count else { return -2 }
      return Int(orvian_inside_province(UInt32(truncatingIfNeeded: plate), points.rawPointer.assumingMemoryBound(to: Double.self), count,
                                        out.rawPointer.assumingMemoryBound(to: UInt8.self)))
    }

    Function("townsLoad") { (cities: Float64Array) -> Int in
      Int(orvian_towns_load(cities.rawPointer.assumingMemoryBound(to: Double.self), cities.length / 3))
    }

    Function("townsAlong") { (route: Float64Array, minPopulation: Double, limit: Int, out: Float64Array) -> Int in
      guard limit >= 0 else { return -2 }
      return Int(orvian_towns_along(route.rawPointer.assumingMemoryBound(to: Double.self), route.length / 2, minPopulation,
                                    UInt32(truncatingIfNeeded: limit), out.rawPointer.assumingMemoryBound(to: Double.self), out.length))
    }

    Function("pickSpread") { (points: Float64Array, priority: Float64Array, idRank: Uint32Array, latitudeDelta: Double, limit: Int, out: Uint32Array) -> Int in
      let count = points.length / 2
      guard limit >= 0, priority.length >= count, idRank.length >= count else { return -2 }
      return Int(orvian_pick_spread(points.rawPointer.assumingMemoryBound(to: Double.self), priority.rawPointer.assumingMemoryBound(to: Double.self),
                                    idRank.rawPointer.assumingMemoryBound(to: UInt32.self), count, latitudeDelta, UInt32(truncatingIfNeeded: limit),
                                    out.rawPointer.assumingMemoryBound(to: UInt32.self), out.length))
    }

    Function("declutter") { (view: Float64Array, points: Float64Array, modes: Uint8Array, out: Uint8Array) -> Int in
      let count = points.length / 2
      guard modes.length >= count, out.length >= count else { return -2 }
      return Int(orvian_declutter(view.rawPointer.assumingMemoryBound(to: Double.self), view.length,
                                  points.rawPointer.assumingMemoryBound(to: Double.self), modes.rawPointer.assumingMemoryBound(to: UInt8.self), count,
                                  out.rawPointer.assumingMemoryBound(to: UInt8.self)))
    }

    Function("stickyPins") { (view: Float64Array, points: Float64Array, priority: Float64Array, previous: Uint32Array, target: Uint32Array, out: Uint32Array) -> Int in
      let count = points.length / 2
      guard priority.length >= count, out.length >= count else { return -2 }
      return Int(orvian_sticky_pins(view.rawPointer.assumingMemoryBound(to: Double.self), view.length,
                                    points.rawPointer.assumingMemoryBound(to: Double.self), priority.rawPointer.assumingMemoryBound(to: Double.self), count,
                                    previous.rawPointer.assumingMemoryBound(to: UInt32.self), previous.length,
                                    target.rawPointer.assumingMemoryBound(to: UInt32.self), target.length,
                                    out.rawPointer.assumingMemoryBound(to: UInt32.self)))
    }

    Function("clusters") { (view: Float64Array, points: Float64Array, outClusters: Float64Array, outMembers: Uint32Array) -> Int in
      let count = points.length / 2
      guard outClusters.length >= count * 5, outMembers.length >= count else { return -2 }
      return Int(orvian_clusters(view.rawPointer.assumingMemoryBound(to: Double.self), view.length,
                                 points.rawPointer.assumingMemoryBound(to: Double.self), count,
                                 outClusters.rawPointer.assumingMemoryBound(to: Double.self), outMembers.rawPointer.assumingMemoryBound(to: UInt32.self)))
    }

    Function("twoOptOpen") { (cost: Float64Array, n: Int, order: Uint32Array, minGain: Double, maxPasses: Int) -> Int in
      guard n >= 0, maxPasses >= 0, cost.length >= n * n else { return -2 }
      return Int(orvian_two_opt_open(cost.rawPointer.assumingMemoryBound(to: Double.self), n,
                                     order.rawPointer.assumingMemoryBound(to: UInt32.self), order.length, minGain, UInt32(truncatingIfNeeded: maxPasses)))
    }

    // ABI 4: yer adları ve kaynak birleştirme. Adlar tek dizgide, 0x1F ile ayrılmış.
    Function("mergeTwins") { (primaryNames: String, primaryPoints: Float64Array, secondaryNames: String, secondaryPoints: Float64Array, out: Int32Array) -> Int in
      let secondaryCount = secondaryPoints.length / 2
      guard out.length >= secondaryCount else { return -2 }
      var first = Array(primaryNames.utf8)
      var second = Array(secondaryNames.utf8)
      return first.withUnsafeMutableBufferPointer { a in
        second.withUnsafeMutableBufferPointer { b in
          Int(orvian_merge_twins(a.baseAddress, a.count, primaryPoints.rawPointer.assumingMemoryBound(to: Double.self), primaryPoints.length / 2,
                                 b.baseAddress, b.count, secondaryPoints.rawPointer.assumingMemoryBound(to: Double.self), secondaryCount,
                                 out.rawPointer.assumingMemoryBound(to: Int32.self)))
        }
      }
    }

    Function("collapseTwins") { (names: String, points: Float64Array, trusted: Uint8Array, qids: Uint32Array, out: Uint8Array) -> Int in
      let count = points.length / 2
      guard trusted.length >= count, qids.length >= count, out.length >= count else { return -2 }
      var bytes = Array(names.utf8)
      return bytes.withUnsafeMutableBufferPointer { buffer in
        Int(orvian_collapse_twins(buffer.baseAddress, buffer.count, points.rawPointer.assumingMemoryBound(to: Double.self),
                                  trusted.rawPointer.assumingMemoryBound(to: UInt8.self), qids.rawPointer.assumingMemoryBound(to: UInt32.self),
                                  count, out.rawPointer.assumingMemoryBound(to: UInt8.self)))
      }
    }

    // "bütün kelimeler\nayırt edici kelimeler"; hata olursa boş dizgi.
    Function("nameTokens") { (name: String) -> String in
      var bytes = Array(name.utf8)
      var out = [UInt8](repeating: 0, count: bytes.count * 4 + 16)
      let written = bytes.withUnsafeMutableBufferPointer { input in
        out.withUnsafeMutableBufferPointer { output in
          orvian_name_tokens(input.baseAddress, input.count, output.baseAddress, output.count)
        }
      }
      return written < 0 ? "" : String(decoding: out[0..<Int(written)], as: UTF8.self)
    }
  }
}
