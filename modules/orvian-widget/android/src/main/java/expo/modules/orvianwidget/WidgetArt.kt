package expo.modules.orvianwidget

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RectF
import android.graphics.Shader
import org.json.JSONObject

/** Widget resimleri: fotoğraflı kapak ve gezilen illerin boyandığı Türkiye haritası. */
internal object WidgetArt {
  private class Province(val plate: Int, val path: Path)
  private class Country(val width: Float, val height: Float, val provinces: List<Province>)

  /** İl sınırları: scripts/build-widget.py çizer. */
  private var country: Country? = null
  private fun country(context: Context): Country = country ?: run {
    val json = JSONObject(context.assets.open("orvian-iller.json").bufferedReader().use { it.readText() })
    val list = json.getJSONArray("provinces")
    val provinces = (0 until list.length()).map { index ->
      val row = list.getJSONArray(index)
      val rings = row.getJSONArray(1)
      val path = Path()
      for (r in 0 until rings.length()) {
        val ring = rings.getJSONArray(r)
        for (i in 0 until ring.length() - 1 step 2) {
          val x = ring.getDouble(i).toFloat()
          val y = ring.getDouble(i + 1).toFloat()
          if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
        }
        path.close()
      }
      Province(row.getInt(0), path)
    }
    Country(json.getDouble("width").toFloat(), json.getDouble("height").toFloat(), provinces).also { country = it }
  }

  fun map(context: Context, visited: Set<Int>, night: Boolean, width: Int): Bitmap {
    val country = country(context)
    val scale = width / country.width
    val bitmap = Bitmap.createBitmap(width, Math.ceil((country.height * scale).toDouble()).toInt().coerceAtLeast(1), Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    canvas.scale(scale, scale)
    val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    // İller arasındaki ince çizgi zeminle aynı renkte.
    val edge = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeWidth = 1.7f / scale
      color = Color.parseColor(if (night) "#0D1B36" else "#FFFFFF")
    }
    val open = Color.parseColor(if (night) "#609EFF" else "#2F6BFF")
    val closed = Color.parseColor(if (night) "#2B3D60" else "#DCE4F0")
    for (province in country.provinces) {
      fill.color = if (province.plate in visited) open else closed
      canvas.drawPath(province.path, fill)
      canvas.drawPath(province.path, edge)
    }
    return bitmap
  }

  /** İl kapağı uygulamanın kendi resimlerinden gelir (assets/places/routes/NN-1.jpg); yoksa gece mavisi zemin. */
  fun cover(context: Context, plate: Int, width: Int, height: Int, radius: Float): Bitmap {
    val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    val w = width.toFloat()
    val h = height.toFloat()
    val photo = photo(context, plate)
    if (photo != null) {
      val scale = maxOf(w / photo.width, h / photo.height)
      val left = (w - photo.width * scale) / 2
      val top = (h - photo.height * scale) / 2
      canvas.drawBitmap(photo, null, RectF(left, top, left + photo.width * scale, top + photo.height * scale), paint)
      photo.recycle()
    } else {
      paint.shader = LinearGradient(0f, 0f, w, h, Color.parseColor("#2F6BFF"), Color.parseColor("#0D1B36"), Shader.TileMode.CLAMP)
      canvas.drawRect(0f, 0f, w, h, paint)
    }
    // Yazı okunsun diye alttan koyulaşır.
    paint.shader = LinearGradient(0f, 0f, 0f, h, intArrayOf(0x1A000000, 0x0F000000, 0xBD000000.toInt()), floatArrayOf(0f, 0.35f, 1f), Shader.TileMode.CLAMP)
    canvas.drawRect(0f, 0f, w, h, paint)
    if (radius <= 0f) return bitmap
    // Android 11 ve öncesinde köşeleri sistem yuvarlamaz.
    val rounded = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    val mask = Canvas(rounded)
    val round = Paint(Paint.ANTI_ALIAS_FLAG)
    mask.drawRoundRect(RectF(0f, 0f, w, h), radius, radius, round)
    round.xfermode = PorterDuffXfermode(PorterDuff.Mode.SRC_IN)
    mask.drawBitmap(bitmap, 0f, 0f, round)
    bitmap.recycle()
    return rounded
  }

  private fun photo(context: Context, plate: Int): Bitmap? {
    if (plate <= 0) return null
    val name = "assets_places_routes_%02d1".format(java.util.Locale.US, plate)
    val id = context.resources.getIdentifier(name, "drawable", context.packageName)
    if (id == 0) return null
    return BitmapFactory.decodeResource(context.resources, id, BitmapFactory.Options().apply { inScaled = false })
  }
}
