package expo.modules.orviancore

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.typedarray.Float64Array
import expo.modules.kotlin.typedarray.Int32Array
import expo.modules.kotlin.typedarray.Uint32Array
import expo.modules.kotlin.typedarray.Uint8Array
import java.nio.ByteBuffer

/** Rust çekirdeğinin (liborvian_core.so) JNI uçları: core/orvian-core/src/jni.rs. */
internal object OrvianCoreJni {
  val loaded: Boolean = try {
    System.loadLibrary("orvian_core")
    true
  } catch (error: UnsatisfiedLinkError) {
    false
  }

  external fun abiVersion(): Int
  external fun borderLoad(data: ByteBuffer, len: Int): Int
  external fun inTurkeyMany(points: ByteBuffer, count: Int, marginKm: Double, out: ByteBuffer): Int
  external fun simplify(points: ByteBuffer, count: Int, tolerance: Double, out: ByteBuffer): Int
  external fun snapAlong(route: ByteBuffer, routeCount: Int, items: ByteBuffer, itemCount: Int, nearM: Double, out: ByteBuffer): Int
  external fun decodePolyline6(shape: ByteBuffer, len: Int, out: ByteBuffer, outLen: Int): Int
  external fun routeLoad(points: ByteBuffer, count: Int): Int
  external fun routeFree(id: Int)
  external fun locate(id: Int, io: ByteBuffer): Int
  external fun stopOrder(cost: ByteBuffer, n: Int, middle: ByteBuffer, count: Int, finish: Int, out: ByteBuffer): Int
  external fun placesLoad(rows: ByteBuffer, count: Int): Int
  external fun placesQuery(latitude: Double, longitude: Double, latitudeDelta: Double, longitudeDelta: Double, out: ByteBuffer, outLen: Int): Int
  external fun provincesLoad(data: ByteBuffer, len: Int): Int
  external fun provincePlates(points: ByteBuffer, count: Int, out: ByteBuffer): Int
  external fun insideProvince(plate: Int, points: ByteBuffer, count: Int, out: ByteBuffer): Int
  external fun townsLoad(cities: ByteBuffer, count: Int): Int
  external fun townsAlong(route: ByteBuffer, count: Int, minPopulation: Double, limit: Int, out: ByteBuffer, outLen: Int): Int
  external fun pickSpread(points: ByteBuffer, priority: ByteBuffer, idRank: ByteBuffer, count: Int, latitudeDelta: Double, limit: Int, out: ByteBuffer, outLen: Int): Int
  external fun declutter(view: ByteBuffer, viewLen: Int, points: ByteBuffer, modes: ByteBuffer, count: Int, out: ByteBuffer): Int
  external fun stickyPins(view: ByteBuffer, viewLen: Int, points: ByteBuffer, priority: ByteBuffer, count: Int, previous: ByteBuffer, previousCount: Int, target: ByteBuffer, targetCount: Int, out: ByteBuffer): Int
  external fun clusters(view: ByteBuffer, viewLen: Int, points: ByteBuffer, count: Int, outClusters: ByteBuffer, outMembers: ByteBuffer): Int
  external fun twoOptOpen(cost: ByteBuffer, n: Int, order: ByteBuffer, count: Int, minGain: Double, maxPasses: Int): Int
  external fun mergeTwins(primaryNames: ByteBuffer, primaryNamesLen: Int, primaryPoints: ByteBuffer, primaryCount: Int,
                          secondaryNames: ByteBuffer, secondaryNamesLen: Int, secondaryPoints: ByteBuffer, secondaryCount: Int, out: ByteBuffer): Int
  external fun collapseTwins(names: ByteBuffer, namesLen: Int, points: ByteBuffer, trusted: ByteBuffer, qids: ByteBuffer, count: Int, out: ByteBuffer): Int
  external fun nameTokens(name: ByteBuffer, len: Int, out: ByteBuffer, outLen: Int): Int

  /** UTF-8 baytları doğrudan (JNI'nin okuyabildiği) belleğe. */
  fun utf8(text: String): Pair<ByteBuffer, Int> {
    val bytes = text.toByteArray(Charsets.UTF_8)
    return Pair(ByteBuffer.allocateDirect(maxOf(1, bytes.size)).put(bytes), bytes.size)
  }
}

/**
 * JS ↔ Rust köprüsü (src/core/index.ts). Diziler JS'in typed array belleği üzerinden KOPYASIZ geçer
 * (toDirectBuffer JS belleğini sarar); çıkış dizilerini JS ayırır. Boyutlar burada da denetlenir.
 */
class OrvianCoreModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("OrvianCore")

    Function("abiVersion") {
      if (OrvianCoreJni.loaded) OrvianCoreJni.abiVersion() else 0
    }

    Function("borderLoad") { data: Float64Array ->
      if (!OrvianCoreJni.loaded) return@Function 0
      OrvianCoreJni.borderLoad(data.toDirectBuffer(), data.length)
    }

    Function("inTurkeyMany") { points: Float64Array, marginKm: Double, out: Uint8Array ->
      val count = points.length / 2
      if (!OrvianCoreJni.loaded || out.length < count) return@Function -2
      OrvianCoreJni.inTurkeyMany(points.toDirectBuffer(), count, marginKm, out.toDirectBuffer())
    }

    Function("simplify") { points: Float64Array, tolerance: Double, out: Uint32Array ->
      val count = points.length / 2
      if (!OrvianCoreJni.loaded || out.length < count) return@Function -2
      OrvianCoreJni.simplify(points.toDirectBuffer(), count, tolerance, out.toDirectBuffer())
    }

    Function("snapAlong") { route: Float64Array, items: Float64Array, nearM: Double, out: Float64Array ->
      val itemCount = items.length / 2
      if (!OrvianCoreJni.loaded || out.length < itemCount * 4) return@Function -2
      OrvianCoreJni.snapAlong(route.toDirectBuffer(), route.length / 2, items.toDirectBuffer(), itemCount, nearM, out.toDirectBuffer())
    }

    Function("decodePolyline6") { shape: String, out: Float64Array ->
      if (!OrvianCoreJni.loaded) return@Function -2
      val bytes = shape.toByteArray(Charsets.UTF_8)
      val buffer = ByteBuffer.allocateDirect(bytes.size).put(bytes)
      OrvianCoreJni.decodePolyline6(buffer, bytes.size, out.toDirectBuffer(), out.length)
    }

    Function("routeLoad") { points: Float64Array ->
      if (!OrvianCoreJni.loaded) return@Function 0
      OrvianCoreJni.routeLoad(points.toDirectBuffer(), points.length / 2)
    }

    Function("routeFree") { id: Int ->
      if (OrvianCoreJni.loaded) OrvianCoreJni.routeFree(id)
    }

    // io: girişte [enlem, boylam, ipucu, önceki along, yön, hız, saniye], çıkışta [parça, t, uzaklık, enlem, boylam].
    Function("locate") { id: Int, io: Float64Array ->
      if (!OrvianCoreJni.loaded || io.length < 7) return@Function -2
      OrvianCoreJni.locate(id, io.toDirectBuffer())
    }

    Function("stopOrder") { cost: Float64Array, n: Int, middle: Uint32Array, finish: Int, out: Uint32Array ->
      if (!OrvianCoreJni.loaded || cost.length < n * n || out.length < middle.length) return@Function -2
      OrvianCoreJni.stopOrder(cost.toDirectBuffer(), n, middle.toDirectBuffer(), middle.length, finish, out.toDirectBuffer())
    }

    Function("placesLoad") { rows: Float64Array ->
      if (!OrvianCoreJni.loaded) return@Function 0
      OrvianCoreJni.placesLoad(rows.toDirectBuffer(), rows.length / 4)
    }

    Function("placesQuery") { latitude: Double, longitude: Double, latitudeDelta: Double, longitudeDelta: Double, out: Uint32Array ->
      if (!OrvianCoreJni.loaded) return@Function -2
      OrvianCoreJni.placesQuery(latitude, longitude, latitudeDelta, longitudeDelta, out.toDirectBuffer(), out.length)
    }

    Function("provincesLoad") { data: Float64Array ->
      if (!OrvianCoreJni.loaded) return@Function 0
      OrvianCoreJni.provincesLoad(data.toDirectBuffer(), data.length)
    }

    Function("provincePlates") { points: Float64Array, out: Uint32Array ->
      val count = points.length / 2
      if (!OrvianCoreJni.loaded || out.length < count) return@Function -2
      OrvianCoreJni.provincePlates(points.toDirectBuffer(), count, out.toDirectBuffer())
    }

    Function("insideProvince") { plate: Int, points: Float64Array, out: Uint8Array ->
      val count = points.length / 2
      if (!OrvianCoreJni.loaded || out.length < count) return@Function -2
      OrvianCoreJni.insideProvince(plate, points.toDirectBuffer(), count, out.toDirectBuffer())
    }

    Function("townsLoad") { cities: Float64Array ->
      if (!OrvianCoreJni.loaded) return@Function 0
      OrvianCoreJni.townsLoad(cities.toDirectBuffer(), cities.length / 3)
    }

    Function("townsAlong") { route: Float64Array, minPopulation: Double, limit: Int, out: Float64Array ->
      if (!OrvianCoreJni.loaded) return@Function -2
      OrvianCoreJni.townsAlong(route.toDirectBuffer(), route.length / 2, minPopulation, limit, out.toDirectBuffer(), out.length)
    }

    Function("pickSpread") { points: Float64Array, priority: Float64Array, idRank: Uint32Array, latitudeDelta: Double, limit: Int, out: Uint32Array ->
      val count = points.length / 2
      if (!OrvianCoreJni.loaded || priority.length < count || idRank.length < count) return@Function -2
      OrvianCoreJni.pickSpread(points.toDirectBuffer(), priority.toDirectBuffer(), idRank.toDirectBuffer(), count, latitudeDelta, limit, out.toDirectBuffer(), out.length)
    }

    Function("declutter") { view: Float64Array, points: Float64Array, modes: Uint8Array, out: Uint8Array ->
      val count = points.length / 2
      if (!OrvianCoreJni.loaded || modes.length < count || out.length < count) return@Function -2
      OrvianCoreJni.declutter(view.toDirectBuffer(), view.length, points.toDirectBuffer(), modes.toDirectBuffer(), count, out.toDirectBuffer())
    }

    Function("stickyPins") { view: Float64Array, points: Float64Array, priority: Float64Array, previous: Uint32Array, target: Uint32Array, out: Uint32Array ->
      val count = points.length / 2
      if (!OrvianCoreJni.loaded || priority.length < count || out.length < count) return@Function -2
      OrvianCoreJni.stickyPins(view.toDirectBuffer(), view.length, points.toDirectBuffer(), priority.toDirectBuffer(), count,
        previous.toDirectBuffer(), previous.length, target.toDirectBuffer(), target.length, out.toDirectBuffer())
    }

    Function("clusters") { view: Float64Array, points: Float64Array, outClusters: Float64Array, outMembers: Uint32Array ->
      val count = points.length / 2
      if (!OrvianCoreJni.loaded || outClusters.length < count * 5 || outMembers.length < count) return@Function -2
      OrvianCoreJni.clusters(view.toDirectBuffer(), view.length, points.toDirectBuffer(), count, outClusters.toDirectBuffer(), outMembers.toDirectBuffer())
    }

    Function("twoOptOpen") { cost: Float64Array, n: Int, order: Uint32Array, minGain: Double, maxPasses: Int ->
      if (!OrvianCoreJni.loaded || cost.length < n * n) return@Function -2
      OrvianCoreJni.twoOptOpen(cost.toDirectBuffer(), n, order.toDirectBuffer(), order.length, minGain, maxPasses)
    }

    // ABI 4: yer adları ve kaynak birleştirme. Adlar tek dizgide, 0x1F ile ayrılmış.
    Function("mergeTwins") { primaryNames: String, primaryPoints: Float64Array, secondaryNames: String, secondaryPoints: Float64Array, out: Int32Array ->
      val secondaryCount = secondaryPoints.length / 2
      if (!OrvianCoreJni.loaded || out.length < secondaryCount) return@Function -2
      val (first, firstLen) = OrvianCoreJni.utf8(primaryNames)
      val (second, secondLen) = OrvianCoreJni.utf8(secondaryNames)
      OrvianCoreJni.mergeTwins(first, firstLen, primaryPoints.toDirectBuffer(), primaryPoints.length / 2,
        second, secondLen, secondaryPoints.toDirectBuffer(), secondaryCount, out.toDirectBuffer())
    }

    Function("collapseTwins") { names: String, points: Float64Array, trusted: Uint8Array, qids: Uint32Array, out: Uint8Array ->
      val count = points.length / 2
      if (!OrvianCoreJni.loaded || trusted.length < count || qids.length < count || out.length < count) return@Function -2
      val (bytes, len) = OrvianCoreJni.utf8(names)
      OrvianCoreJni.collapseTwins(bytes, len, points.toDirectBuffer(), trusted.toDirectBuffer(), qids.toDirectBuffer(), count, out.toDirectBuffer())
    }

    // "bütün kelimeler\nayırt edici kelimeler"; hata olursa boş dizgi.
    Function("nameTokens") { name: String ->
      if (!OrvianCoreJni.loaded) return@Function ""
      val (bytes, len) = OrvianCoreJni.utf8(name)
      val capacity = len * 4 + 16
      val out = ByteBuffer.allocateDirect(capacity)
      val written = OrvianCoreJni.nameTokens(bytes, len, out, capacity)
      if (written < 0) return@Function ""
      val result = ByteArray(written)
      out.get(result)
      String(result, Charsets.UTF_8)
    }
  }
}
