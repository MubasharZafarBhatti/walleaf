package com.mubashar.expensetracker

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ValueAnimator
import android.graphics.*
import android.graphics.drawable.Drawable
import android.view.View
import android.view.ViewGroup
import android.view.animation.PathInterpolator
import com.facebook.react.bridge.LifecycleEventListener
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.roundToInt
import kotlin.math.sqrt

// Only the visible Appearance window is copied, in memory, before React repaints.
// ViewOverlay never takes touch focus. At most two frames (at most 6.5 MB total) can overlap.
internal class ThemeWaves : LifecycleEventListener {
    private val waves = mutableListOf<Wave>()
    private var capturing = false

    fun capture(root: View, x: Float, y: Float, accent: Int?, dark: Boolean) {
        if (!root.isAttachedToWindow || !root.hasWindowFocus() || root.width == 0 || root.height == 0) return
        while (waves.size >= 2) waves.last().stop()
        val scale = minOf(1f, sqrt(810_000f / root.width / root.height))
        val image = Bitmap.createBitmap((root.width * scale).roundToInt(), (root.height * scale).roundToInt(), Bitmap.Config.ARGB_8888)
        capturing = true
        try {
            val canvas = Canvas(image)
            canvas.scale(scale, scale)
            root.draw(canvas)
        } finally {
            capturing = false
        }
        image.prepareToDraw()
        val wave = Wave(root, image, x, y, accent, dark)
        waves.forEach { root.overlay.remove(it) }
        waves.add(0, wave)
        waves.forEach { root.overlay.add(it) }
        // The JS palette update is published as soon as capture returns.
        root.postOnAnimation { root.postOnAnimation { if (waves.contains(wave)) wave.start() } }
    }

    private inner class Wave(val root: View, image: Bitmap, val x: Float, val y: Float, accent: Int?, dark: Boolean) : Drawable() {
        private val outside = Path()
        private val old = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply {
            shader = BitmapShader(image, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP).apply {
                setLocalMatrix(Matrix().apply {
                    setScale(root.width / image.width.toFloat(), root.height / image.height.toFloat())
                })
            }
        }
        // Recolour the actual controls at the moving boundary for two light
        // or two dark themes. Preserve text contrast and reuse the same bitmap.
        private val front = Path()
        // The six illustrations already use their own palettes. Restore their
        // original pixels inside the moving band without another bitmap.
        private val art = Path().apply {
            if (accent != null) {
                val origin = IntArray(2)
                val visible = Rect()
                root.getLocationOnScreen(origin)
                fun collect(view: View) {
                    if (view.tag == "walleaf-theme-art" && view.getGlobalVisibleRect(visible)) {
                        visible.offset(-origin[0], -origin[1])
                        addRect(RectF(visible), Path.Direction.CW)
                    } else if (view is ViewGroup) {
                        for (i in 0 until view.childCount) collect(view.getChildAt(i))
                    }
                }
                root.findViewWithTag<View>("walleaf-theme-grid")?.let { collect(it) }
            }
        }
        private val ink = accent?.let { rgb ->
            val base = if (dark) 24f else 239f
            val matrix = ColorMatrix()
            for (channel in 0..2) {
                val i = channel * 5
                matrix.array[i] = -.30f
                matrix.array[i+1] = -.90f
                matrix.array[i+2] = -.15f
                matrix.array[i+4] = ((rgb shr (16 - channel * 8)) and 255) + base * 1.35f
            }
            Paint(old).apply { colorFilter = ColorMatrixColorFilter(matrix) }
        }
        private val distance = hypot(max(x,root.width-x),max(y,root.height-y))
        private var progress = 0f
        private val animator = ValueAnimator.ofFloat(0f,1f).apply {
            duration = 400L
            interpolator = PathInterpolator(.24f, .2f, .32f, 1f)
            addUpdateListener {
                progress = it.animatedValue as Float
                invalidateSelf()
            }
            addListener(object : AnimatorListenerAdapter() {
                override fun onAnimationEnd(animation: Animator) = stop()
            })
        }
        init { setBounds(0,0,root.width,root.height) }

        fun start() = animator.start()
        fun stop() {
            if (!waves.remove(this)) return
            animator.removeAllListeners()
            animator.cancel()
            root.overlay.remove(this)
        }

        override fun draw(canvas: Canvas) {
            if (capturing) return
            outside.rewind()
            outside.fillType = Path.FillType.EVEN_ODD
            outside.addRect(0f, 0f, bounds.width().toFloat(), bounds.height().toFloat(), Path.Direction.CW)
            val reach = distance + 1f
            val width = if (ink == null) 0f else reach * .17f
            val radius = progress * (reach + width)
            if (radius > 0f) outside.addCircle(x, y, radius, Path.Direction.CW)
            val save = canvas.save()
            canvas.clipRect(bounds)
            canvas.drawPath(outside, old)
            if (ink != null && radius > 0f) {
                front.rewind()
                front.fillType = Path.FillType.EVEN_ODD
                front.addCircle(x, y, radius, Path.Direction.CW)
                if (radius > width) front.addCircle(x, y, radius - width, Path.Direction.CW)
                canvas.drawPath(front, ink)
                if (!art.isEmpty) {
                    canvas.clipPath(front)
                    canvas.drawPath(art, old)
                }
            }
            canvas.restoreToCount(save)
        }
        override fun setAlpha(alpha: Int) {}
        override fun setColorFilter(filter: ColorFilter?) {}
        @Deprecated("Required by Drawable")
        override fun getOpacity() = PixelFormat.TRANSLUCENT
    }

    override fun onHostResume() {}
    override fun onHostPause() = clear()
    override fun onHostDestroy() = clear()
    fun clear() = waves.toList().forEach { it.stop() }
}
