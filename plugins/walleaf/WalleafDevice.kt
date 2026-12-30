package com.mubashar.expensetracker

import android.app.*
import android.appwidget.*
import android.content.*
import android.os.*
import android.view.*
import android.widget.*
import android.graphics.*
import android.graphics.pdf.PdfDocument
import android.hardware.biometrics.BiometricPrompt
import android.util.Base64
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.uimanager.ViewManager
import java.io.File
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.*
import org.json.JSONObject

private fun Context.options() = getSharedPreferences("walleaf_device", Context.MODE_PRIVATE)
private fun Context.saver() = getSystemService(PowerManager::class.java).isPowerSaveMode

class WalleafPackage : ReactPackage {
    override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> = listOf(WalleafDevice(context))
    override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}

class WalleafDevice(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
    override fun getName() = "WalleafDevice"
    override fun getConstants(): MutableMap<String, Any> = mutableMapOf(
        "options" to JSONObject(ctx.options().all).toString(), "batterySaver" to ctx.saver()
    )
    private val scaleListener = object : android.content.ComponentCallbacks {
        override fun onLowMemory() {}
        override fun onConfigurationChanged(config: android.content.res.Configuration) {
            if (ctx.hasActiveReactInstance()) ctx.emitDeviceEvent("WalleafFontScale", config.fontScale.toDouble())
        }
    }
    private val power = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            if (ctx.hasActiveReactInstance()) ctx.emitDeviceEvent("WalleafPower", ctx.saver())
        }
    }
    private val themes = ThemeWaves()
    @ReactMethod fun themeWave(x: Double, y: Double, accent: String, dark: Boolean, p: Promise) {
        UiThreadUtil.runOnUiThread {
            runCatching {
                val root = ctx.currentActivity?.findViewById<View>(android.R.id.content) ?: return@runCatching
                val density = root.resources.displayMetrics.density
                themes.capture(root, x.toFloat() * density, y.toFloat() * density, accent.takeIf { it.isNotEmpty() }?.let { Color.parseColor(it) }, dark)
            }
            p.resolve(null)
        }
    }
    override fun initialize() {
        ctx.addLifecycleEventListener(themes)
        super.initialize()
        runCatching { LauncherShortcuts.publish(ctx) }
        ctx.registerComponentCallbacks(scaleListener)
        val filter = IntentFilter(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED)
        if (Build.VERSION.SDK_INT >= 33) ctx.registerReceiver(power, filter, Context.RECEIVER_NOT_EXPORTED)
        else ctx.registerReceiver(power, filter)
    }
    override fun invalidate() {
        ctx.removeLifecycleEventListener(themes)
        UiThreadUtil.runOnUiThread { themes.clear() }
        ctx.unregisterComponentCallbacks(scaleListener)
        runCatching { ctx.unregisterReceiver(power) }
        super.invalidate()
    }
    @ReactMethod fun pinShortcut(id: String, p: Promise) {
        UiThreadUtil.runOnUiThread {
            p.resolve(runCatching {
                val host = ctx.currentActivity ?: return@runCatching false
                !host.isFinishing && !host.isDestroyed && LauncherShortcuts.pin(host, id)
            }.getOrDefault(false))
        }
    }

    @ReactMethod fun shortcut(p: Promise) {
        UiThreadUtil.runOnUiThread {
            val intent = ctx.currentActivity?.intent
            val action = intent?.getStringExtra("walleaf_shortcut")
            intent?.removeExtra("walleaf_shortcut")
            p.resolve(action)
        }
    }
    @ReactMethod fun memoryKb(p: Promise) {
        val info = android.os.Debug.MemoryInfo()
        android.os.Debug.getMemoryInfo(info)
        p.resolve(info.totalPss.toDouble())
    }
    @ReactMethod fun powerState(p: Promise) = p.resolve(ctx.saver())
    @ReactMethod fun updateWeek(snapshot: String, p: Promise) {
        runCatching { WeekWidget.update(ctx, snapshot) }
            .onSuccess { p.resolve(null) }
            .onFailure { p.reject("WIDGET", "Could not refresh weekly spending.") }
    }
    @ReactMethod fun pinWeek(p: Promise) {
        UiThreadUtil.runOnUiThread {
            val requested = runCatching {
                val activity = ctx.currentActivity ?: return@runCatching false
                val manager = AppWidgetManager.getInstance(activity)
                !activity.isFinishing && !activity.isDestroyed &&
                    Build.VERSION.SDK_INT >= 26 && manager.isRequestPinAppWidgetSupported &&
                    manager.requestPinAppWidget(ComponentName(activity, WeekWidget::class.java), null, null)
            }.getOrDefault(false)
            // The launcher may accept a request without ever placing the widget.
            p.resolve(requested)
        }
    }
    @ReactMethod fun save(key: String, value: String, p: Promise) {
        if (key == "lock" && value == "yes" && !ctx.getSystemService(KeyguardManager::class.java).isDeviceSecure) {
            p.reject("LOCK", "First set a screen lock in Android Settings.")
            return
        }
        if (!ctx.options().edit().putString(key, value).commit()) {
            p.reject("SAVE", "Could not save preference.")
            return
        }
        if (key == "theme") runCatching { WeekWidget.refresh(ctx) }
        if ((key == "lock" || key == "masked") && value == "yes") {
            runCatching { WeekWidget.update(ctx, "") }
        }
        if (key == "lock") ctx.currentActivity?.runOnUiThread {
            val window = ctx.currentActivity?.window
            if (value == "yes") window?.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
            else window?.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
        }
        p.resolve(null)
    }
    @ReactMethod fun feedback() {
        if (!ctx.saver()) ctx.currentActivity?.runOnUiThread {
            if (!ctx.saver()) ctx.currentActivity?.window?.decorView?.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY)
        }
    }
    @ReactMethod fun protect(text: String, password: String, decrypt: Boolean, p: Promise) {
        if (Build.VERSION.SDK_INT < 26) {
            p.reject("VERSION", "Password backups require Android 8 or newer.")
            return
        }
        Thread {
            try {
                p.resolve(BackupCipher.process(text, password, decrypt))
            } catch (e: Exception) {
                p.reject("BACKUP", if (decrypt) "Incorrect password or damaged file." else "Could not encrypt backup.")
            }
        }.start()
    }
    @ReactMethod fun statement(lines: ReadableArray, p: Promise) {
        val content = lines.toArrayList().map { it.toString() }
        Thread {
            try {
                val file = File.createTempFile("walleaf-", ".pdf", ctx.cacheDir)
                val pdf = PdfDocument()
                try {
                    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { textSize = 11f; color = Color.BLACK }
                    content.chunked(40).forEachIndexed { index, block ->
                        val page = pdf.startPage(PdfDocument.PageInfo.Builder(595,842,index + 1).create())
                        page.canvas.drawText("Walleaf    /    " + (index + 1),32f,32f,paint)
                        block.forEachIndexed { i, line ->
                            val width = paint.measureText(line)
                            paint.textSize = if (width > 530) 11f * 530 / width else 11f
                            page.canvas.drawText(line,32f,64f+i*19f,paint)
                            paint.textSize = 11f
                        }
                        pdf.finishPage(page)
                    }
                    file.outputStream().use { pdf.writeTo(it) }
                } finally { pdf.close() }
                p.resolve(android.net.Uri.fromFile(file).toString())
            } catch (e: Exception) { p.reject("PDF","Could not create statement.") }
        }.start()
    }
}

object BackupCipher {
    private const val FORMAT = "Walleaf-AES256-GCM-v1"
    fun process(text: String, password: String, decrypt: Boolean): String {
        fun decode(value: String) = Base64.decode(value, Base64.NO_WRAP)
        fun encode(value: ByteArray) = Base64.encodeToString(value, Base64.NO_WRAP)
        val envelope = if (decrypt) JSONObject(text) else null
        if (envelope != null) require(envelope.getString("encrypted") == FORMAT)
        val salt = if (envelope == null) ByteArray(16).also { SecureRandom().nextBytes(it) } else decode(envelope.getString("salt"))
        require(salt.size == 16)
        val spec = PBEKeySpec(password.toCharArray(), salt, 600000, 256)
        val bytes = try { SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).encoded }
                    finally { spec.clearPassword() }
        val key = SecretKeySpec(bytes,"AES")
        bytes.fill(0)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        if (envelope == null) {
            cipher.init(Cipher.ENCRYPT_MODE, key)
            cipher.updateAAD(FORMAT.toByteArray())
            return JSONObject().put("encrypted",FORMAT).put("salt",encode(salt)).put("iv",encode(cipher.iv))
                .put("data",encode(cipher.doFinal(text.toByteArray()))).toString()
        }
        val iv = decode(envelope.getString("iv"))
        require(iv.size == 12)
        cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128,iv))
        cipher.updateAAD(FORMAT.toByteArray())
        return String(cipher.doFinal(decode(envelope.getString("data"))), Charsets.UTF_8)
    }
}
