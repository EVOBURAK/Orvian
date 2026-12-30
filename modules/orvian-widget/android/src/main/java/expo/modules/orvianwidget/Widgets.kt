package expo.modules.orvianwidget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews

/** Üç widget'ın ortak yanı: boyutu değişince ve uygulama yeni özet yazınca baştan çizilir. */
abstract class OrvianWidget : AppWidgetProvider() {
  internal abstract fun draw(context: Context, snapshot: WidgetSnapshot?, width: Int, height: Int): RemoteViews

  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    val snapshot = WidgetSnapshot.load(context)
    for (id in ids) show(context, manager, id, snapshot)
  }

  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) {
    show(context, manager, id, WidgetSnapshot.load(context))
  }

  private fun show(context: Context, manager: AppWidgetManager, id: Int, snapshot: WidgetSnapshot?) {
    val options = manager.getAppWidgetOptions(id)
    // Dikey ekranda genişlik MIN_WIDTH, yükseklik MAX_HEIGHT.
    val width = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH).takeIf { it > 0 } ?: 320
    val height = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT).takeIf { it > 0 } ?: 160
    try {
      val views = draw(context, snapshot, width, height)
      if (snapshot != null) views.setInt(android.R.id.background, "setLayoutDirection", if (snapshot.rtl) View.LAYOUT_DIRECTION_RTL else View.LAYOUT_DIRECTION_LTR)
      manager.updateAppWidget(id, views)
    } catch (error: Exception) {
      // Bir widget çizilemezse ötekiler ve uygulama etkilenmesin; eskisi ekranda kalır.
    }
  }

  protected fun open(context: Context, url: String?): PendingIntent {
    val intent = if (url.isNullOrEmpty()) context.packageManager.getLaunchIntentForPackage(context.packageName) ?: Intent()
    else Intent(Intent.ACTION_VIEW, Uri.parse(url)).setPackage(context.packageName)
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    return PendingIntent.getActivity(context, (javaClass.name + url).hashCode(), intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  protected fun pixels(context: Context, dp: Int, most: Int) = (dp * context.resources.displayMetrics.density).toInt().coerceIn(120, most)

  companion object {
    private val all = mapOf("explore" to ExploreWidget::class.java, "provinces" to ProvincesWidget::class.java, "shortcuts" to ShortcutsWidget::class.java)

    fun component(context: Context, kind: String) = all[kind]?.let { ComponentName(context, it) }

    fun refresh(context: Context) {
      val manager = AppWidgetManager.getInstance(context) ?: return
      for (type in all.values) {
        val ids = manager.getAppWidgetIds(ComponentName(context, type))
        if (ids.isNotEmpty()) type.getDeclaredConstructor().newInstance().onUpdate(context, manager, ids)
      }
    }
  }
}

/** Yaklaşan gezinin geri sayımı; gezi yoksa her gün yeni bir yer. */
class ExploreWidget : OrvianWidget() {
  override fun draw(context: Context, snapshot: WidgetSnapshot?, width: Int, height: Int): RemoteViews {
    val subject = snapshot?.today() ?: WidgetSnapshot.Subject("Orvian", context.getString(R.string.orvian_widget_open), "", "", 50, "")
    val views = RemoteViews(context.packageName, R.layout.orvian_widget_explore)
    val radius = if (Build.VERSION.SDK_INT >= 31) 0f else 22 * context.resources.displayMetrics.density
    views.setImageViewBitmap(R.id.orvian_cover, WidgetArt.cover(context, subject.cover, pixels(context, width, 900), pixels(context, height, 700), radius))
    views.setTextViewText(R.id.orvian_kicker, subject.kicker)
    views.setTextViewText(R.id.orvian_title, subject.title)
    views.setTextViewText(R.id.orvian_detail, subject.detail)
    views.setTextViewText(R.id.orvian_credit, subject.credit)
    // Dar widget'ta fotoğraf hakkı yazıyı sıkıştırmasın; yerin kartında yazıyor.
    views.setViewVisibility(R.id.orvian_credit, if (width >= 220 && subject.credit.isNotEmpty()) View.VISIBLE else View.GONE)
    views.setTextViewTextSize(R.id.orvian_title, android.util.TypedValue.COMPLEX_UNIT_SP, if (width >= 220) 22f else 17f)
    views.setOnClickPendingIntent(android.R.id.background, open(context, subject.url))
    return views
  }
}

/** Gezilen iller Türkiye haritasında boyalı. */
class ProvincesWidget : OrvianWidget() {
  override fun draw(context: Context, snapshot: WidgetSnapshot?, width: Int, height: Int): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.orvian_widget_provinces)
    val visited = snapshot?.visited ?: emptySet()
    val size = pixels(context, minOf(width - 28, ((height - 52) * 2.34f).toInt()).coerceAtLeast(90), 1_000)
    if (Build.VERSION.SDK_INT >= 31) {
      // Telefonun teması değişince harita da kendiliğinden değişir.
      views.setIcon(R.id.orvian_map, "setImageIcon", Icon.createWithBitmap(WidgetArt.map(context, visited, false, size)), Icon.createWithBitmap(WidgetArt.map(context, visited, true, size)))
    } else {
      val night = context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES
      views.setImageViewBitmap(R.id.orvian_map, WidgetArt.map(context, visited, night, size))
    }
    views.setTextViewText(R.id.orvian_title, snapshot?.progressTitle?.takeIf { it.isNotEmpty() } ?: context.getString(R.string.orvian_widget_provinces))
    views.setTextViewText(R.id.orvian_count, snapshot?.progressLabel?.takeIf { it.isNotEmpty() } ?: "0 / 81")
    // Dar boyda başlık yarım kalmasın: sayı ve harita kendini anlatıyor.
    views.setViewVisibility(R.id.orvian_title, if (width >= 200) View.VISIBLE else View.GONE)
    views.setOnClickPendingIntent(android.R.id.background, open(context, snapshot?.progressUrl))
    return views
  }
}

/** Yer ara, rota, Orvian'a sor, yakınımda. */
class ShortcutsWidget : OrvianWidget() {
  override fun draw(context: Context, snapshot: WidgetSnapshot?, width: Int, height: Int): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.orvian_widget_shortcuts)
    val buttons = listOf(
      Triple("search", R.id.orvian_search, R.id.orvian_search_text), Triple("route", R.id.orvian_route, R.id.orvian_route_text),
      Triple("ask", R.id.orvian_ask, R.id.orvian_ask_text), Triple("nearby", R.id.orvian_nearby, R.id.orvian_nearby_text),
    )
    for ((icon, button, text) in buttons) {
      val item = snapshot?.shortcuts?.get(icon)
      views.setTextViewText(text, item?.first ?: "")
      views.setViewVisibility(text, if (item == null || height < 72) View.GONE else View.VISIBLE)
      item?.first?.let { views.setContentDescription(button, it) }
      views.setOnClickPendingIntent(button, open(context, item?.second))
    }
    return views
  }
}
