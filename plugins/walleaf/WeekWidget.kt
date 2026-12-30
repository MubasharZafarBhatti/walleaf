package com.mubashar.expensetracker

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.util.AtomicFile
import android.view.View
import android.widget.RemoteViews
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import org.json.JSONObject

class WeekWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        refresh(context)
    }

    companion object {
        private fun cache(context: Context) = AtomicFile(File(context.noBackupFilesDir, "week.json"))

        private fun hidden(context: Context): Boolean {
            val prefs = context.getSharedPreferences("walleaf_device", Context.MODE_PRIVATE)
            return prefs.getString("masked", "no") == "yes" || prefs.getString("lock", "no") == "yes"
        }

        // The receiver and the React bridge run on different threads. Never trust a
        // queued update to know whether privacy was enabled in the meantime.
        @Synchronized fun update(context: Context, snapshot: String) {
            val file = cache(context)
            if (hidden(context) || snapshot.isEmpty()) {
                file.delete()
            } else {
                runCatching {
                    val out = file.startWrite()
                    try {
                        out.write(snapshot.toByteArray())
                        file.finishWrite(out)
                    } catch (e: Exception) {
                        file.failWrite(out)
                        throw e
                    }
                }.onFailure { file.delete() }
            }
            refresh(context)
        }

        @Synchronized fun refresh(context: Context) {
            val manager = AppWidgetManager.getInstance(context)
            val ids = manager.getAppWidgetIds(ComponentName(context, WeekWidget::class.java))
            if (ids.isEmpty()) return
            val privateMode = hidden(context)
            val theme = context.widgetTheme()
            val views = if (privateMode) null else runCatching {
                val date = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
                val data = JSONObject(String(cache(context).readFully(), Charsets.UTF_8)).getJSONObject(date)
                render(context, data, theme)
            }.getOrNull()
            // Replace the entire tree, including chart accessibility labels.
            val result = views ?: RemoteViews(context.packageName, R.layout.week_widget).apply {
                setTextViewText(R.id.week_total, if (privateMode) "Amounts hidden" else "Open Walleaf")
                setTextViewText(R.id.week_change, if (privateMode) "Open Walleaf for details" else "Tap to update this week")
                setViewVisibility(R.id.week_chart, View.GONE)
            }
            result.setInt(R.id.week_root, "setBackgroundResource", theme.surface)
            result.setTextColor(R.id.week_heading, theme.text)
            result.setTextColor(R.id.week_total, theme.text)
            result.setTextColor(R.id.week_change, theme.primary)
            val intent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
                if (views != null) putExtra("walleaf_shortcut", "week")
            }
            result.setOnClickPendingIntent(R.id.week_root, PendingIntent.getActivity(
                context, R.id.week_root, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
            manager.updateAppWidget(ids, result)
        }

        private fun render(context: Context, data: JSONObject, theme: WidgetTheme): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.week_widget)
            views.setTextViewText(R.id.week_total, data.getString("total"))
            views.setTextViewText(R.id.week_change, data.getString("comparison"))
            views.setViewVisibility(R.id.week_chart, View.VISIBLE)
            views.removeAllViews(R.id.week_chart)
            val days = data.getJSONArray("days")
            for (i in 0..6) {
                val day = days.getJSONObject(i)
                val column = RemoteViews(context.packageName, R.layout.week_day)
                column.setTextViewText(R.id.week_label, day.getString("label"))
                column.setContentDescription(R.id.week_column, day.getString("description"))
                val today = day.optBoolean("today")
                column.setTextColor(R.id.week_label, if (today) theme.primary else theme.muted)
                column.setInt(R.id.today_mark, "setBackgroundColor", theme.primary)
                column.setViewVisibility(R.id.today_mark, if (today) View.VISIBLE else View.INVISIBLE)
                column.setImageViewBitmap(R.id.week_bar, bar(day.getDouble("fraction").toFloat(), today, theme))
                views.addView(R.id.week_chart, column)
            }
            return views
        }

        private fun bar(fraction: Float, today: Boolean, theme: WidgetTheme): Bitmap {
            val image = Bitmap.createBitmap(96, 240, Bitmap.Config.ARGB_8888)
            val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = when {
                    fraction < 0 -> if (android.graphics.Color.red(theme.text) > 160) 0xffff9997.toInt() else 0xffa54a44.toInt()
                    fraction == 0f -> theme.border
                    today -> theme.primary
                    else -> theme.secondary
                }
            }
            val height = if (fraction == 0f) 6f else (kotlin.math.abs(fraction) * 240).coerceIn(12f, 240f)
            Canvas(image).drawRoundRect(0f, 240f - height, 96f, 240f, 21f, 21f, paint)
            return image
        }
    }
}
