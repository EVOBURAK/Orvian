package expo.modules.orvianwidget

import android.content.Context
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * WIDGET VERİSİ (30 Aralık 2026). Uygulama (src/services/homeWidget.ts) önündeki günleri hazır, seçili dilde yazar; widget
 * yalnız bugünün satırını seçer. Dosya yalnız bu telefonda durur, yedeğe girmez; widget internete çıkmaz, konum istemez.
 */
internal class WidgetSnapshot(private val json: JSONObject) {
  /** Ekrandaki tek konu: gezi varsa gezi, yoksa günün yeri. */
  class Subject(val kicker: String, val title: String, val detail: String, val credit: String, val cover: Int, val url: String)

  val rtl = json.optBoolean("rtl")
  private val progress: JSONObject = json.optJSONObject("progress") ?: JSONObject()
  val progressTitle: String = progress.optString("title")
  val progressLabel: String = progress.optString("label")
  val progressUrl: String = progress.optString("url")
  val visited: Set<Int> = progress.optJSONArray("plates")?.let { list -> (0 until list.length()).map { list.optInt(it) }.toSet() } ?: emptySet()

  /** icon → (yazı, bağlantı) */
  val shortcuts: Map<String, Pair<String, String>> = buildMap {
    val list = json.optJSONArray("shortcuts") ?: return@buildMap
    for (index in 0 until list.length()) {
      val item = list.optJSONObject(index) ?: continue
      put(item.optString("icon"), item.optString("title") to item.optString("url"))
    }
  }

  /** Uygulama uzun süre açılmadıysa liste baştan döner; tarihi geçmiş gezi gösterilmez. */
  fun today(now: Date = Date()): Subject? {
    val days = json.optJSONArray("days") ?: return null
    if (days.length() == 0) return null
    val wanted = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(now)
    val exact = (0 until days.length()).firstNotNullOfOrNull { index -> days.optJSONObject(index)?.takeIf { it.optString("date") == wanted } }
    val day = exact ?: days.optJSONObject(((now.time / 86_400_000L) % days.length()).toInt()) ?: return null
    val trip = if (exact != null) day.optJSONObject("trip") else null
    if (trip != null) {
      return Subject(trip.optString("when"), trip.optString("title"), trip.optString("detail"), "", trip.optInt("cover"), trip.optString("url"))
    }
    return Subject(json.optString("placeLabel"), day.optString("title"), day.optString("region"), day.optString("credit"), day.optInt("cover"), day.optString("url"))
  }

  companion object {
    private fun file(context: Context) = File(context.noBackupFilesDir, "orvian-widget.json")

    fun load(context: Context): WidgetSnapshot? = try {
      file(context).takeIf { it.exists() }?.let { WidgetSnapshot(JSONObject(it.readText())) }
    } catch (error: Exception) {
      null
    }

    fun save(context: Context, json: String) {
      JSONObject(json) // Bozuksa eskisi kalsın.
      val target = file(context)
      val draft = File(target.path + ".yeni")
      draft.writeText(json)
      if (!draft.renameTo(target)) {
        target.writeText(json)
        draft.delete()
      }
    }
  }
}
