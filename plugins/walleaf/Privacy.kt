package com.mubashar.expensetracker

import android.app.*
import android.appwidget.*
import android.content.*
import android.hardware.biometrics.BiometricPrompt
import android.os.*
import android.view.*
import android.widget.*

class PrivacyGate(private val host: Activity) {
    private var unlocked = false
    private var pending = false
    fun start() {
        if (host.isFinishing) return
        if (host.getSharedPreferences("walleaf_device",0).getString("lock","no") != "yes") return
        host.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        if (!unlocked && !pending) {
            host.window.decorView.visibility = View.INVISIBLE
            pending = true
            host.startActivityForResult(Intent(host, UnlockActivity::class.java), 48821)
        }
    }
    fun stop() { unlocked = false }
    fun result(code: Int, result: Int) {
        if (code != 48821 || !pending) return
        pending = false
        if (result != Activity.RESULT_OK) { host.finish(); return }
        unlocked = true
        host.window.decorView.visibility = View.VISIBLE
    }
}

@Suppress("DEPRECATION")
class UnlockActivity : Activity() {
    private var cancellation: CancellationSignal? = null
    private var prompting = false
    override fun onCreate(saved: Bundle?) {
        super.onCreate(saved)
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        val button = Button(this).apply {
            text = "Unlock Walleaf"
            setOnClickListener { unlock() }
        }
        setContentView(FrameLayout(this).apply {
            setBackgroundColor(0xff203d33.toInt())
            addView(button, FrameLayout.LayoutParams(-2,-2,Gravity.CENTER))
        })
        if (saved == null) unlock()
    }
    private fun accepted() {
        if (!isFinishing && !isDestroyed) { setResult(RESULT_OK); finish() }
    }
    private fun unlock() {
        if (prompting) return
        val mgr = getSystemService(KeyguardManager::class.java)
        if (!mgr.isDeviceSecure) {
            Toast.makeText(this,"Set an Android screen lock to continue.",Toast.LENGTH_LONG).show()
            return
        }
        prompting = true
        if (Build.VERSION.SDK_INT >= 29) {
            val signal = CancellationSignal()
            cancellation = signal
            BiometricPrompt.Builder(this).setTitle("Unlock Walleaf").setDeviceCredentialAllowed(true).build()
                .authenticate(signal, mainExecutor, object: BiometricPrompt.AuthenticationCallback() {
                    override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) = accepted()
                    override fun onAuthenticationError(code: Int, message: CharSequence) { prompting = false }
                })
        } else {
            val intent = mgr.createConfirmDeviceCredentialIntent("Unlock Walleaf",null)
            if (intent != null) startActivityForResult(intent,99) else prompting = false
        }
    }
    override fun onActivityResult(request: Int, result: Int, data: Intent?) {
        super.onActivityResult(request,result,data)
        prompting = false
        if (request == 99 && result == RESULT_OK) accepted()
    }
    override fun onDestroy() { cancellation?.cancel(); super.onDestroy() }
}

// Static shortcuts never query the ledger or perform periodic work.
class WalleafWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        for (id in ids) {
            val views = RemoteViews(context.packageName,R.layout.walleaf_widget)
            val theme = context.widgetTheme()
            views.setInt(R.id.shortcut_root, "setBackgroundResource", theme.surface)
            views.setTextColor(R.id.launch_wallet, theme.text)
            views.setTextColor(R.id.add_expense, theme.primary)
            for ((button, destination) in listOf(R.id.launch_wallet to "home", R.id.add_expense to "expense")) {
                val intent = Intent(context, MainActivity::class.java).apply {
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
                    putExtra("walleaf_shortcut",destination)
                }
                views.setOnClickPendingIntent(button,PendingIntent.getActivity(context,button,intent,
                    PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
            }
            manager.updateAppWidget(id,views)
        }
    }
}
