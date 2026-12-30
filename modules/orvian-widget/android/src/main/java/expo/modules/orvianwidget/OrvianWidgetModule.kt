package expo.modules.orvianwidget

import android.appwidget.AppWidgetManager
import android.content.Context
import android.os.Build
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Ana ekran widget köprüsü (30 Aralık 2026): özeti yazar, widget'ları tazeler, ana ekrana ekleme penceresini açar. */
class OrvianWidgetModule : Module() {
  private val context: Context get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("OrvianWidget")

    Constant("canPin") {
      Build.VERSION.SDK_INT >= 26 && appContext.reactContext?.let { AppWidgetManager.getInstance(it)?.isRequestPinAppWidgetSupported } == true
    }

    AsyncFunction("update") { json: String ->
      WidgetSnapshot.save(context, json)
      OrvianWidget.refresh(context)
      true
    }

    AsyncFunction("pin") { kind: String ->
      val component = OrvianWidget.component(context, kind)
      if (Build.VERSION.SDK_INT < 26 || component == null) false
      else AppWidgetManager.getInstance(context)?.requestPinAppWidget(component, null, null) == true
    }
  }
}
