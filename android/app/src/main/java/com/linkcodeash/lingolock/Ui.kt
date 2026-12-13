package com.linkcodeash.lingolock

import android.content.Context
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.widget.LinearLayout
import android.widget.TextView
import kotlin.math.roundToInt

object Ui {
    const val GREEN = 0xFF386D5B.toInt()
    const val GREEN_SOFT = 0xFFEEF6F1.toInt()
    const val BG = 0xFFF3F5F4.toInt()
    const val INK = 0xFF1F322D.toInt()
    const val TEXT = 0xFF33463F.toInt()
    const val MUTED = 0xFF6F7F78.toInt()
    const val FAINT = 0xFF9AA8A1.toInt()
    const val LINE = 0xFFE1E8E4.toInt()
    const val WHITE = 0xFFFFFFFF.toInt()
    const val GOLD_BG = 0xFFF4EFE0.toInt()
    const val GOLD = 0xFF84702F.toInt()
    const val RED = 0xFFB4473B.toInt()
}

fun Context.dp(value: Int): Int = (value * resources.displayMetrics.density).roundToInt()

fun Context.text(value: CharSequence, sp: Float, color: Int, bold: Boolean = false, center: Boolean = false): TextView =
    TextView(this).apply {
        text = value
        setTextSize(TypedValue.COMPLEX_UNIT_SP, sp)
        setTextColor(color)
        if (bold) typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        if (center) gravity = Gravity.CENTER_HORIZONTAL
        setLineSpacing(0f, 1.18f)
        isSoundEffectsEnabled = false
    }

fun rounded(color: Int, radius: Float, stroke: Int = 0, strokeWidth: Int = 0): GradientDrawable =
    GradientDrawable().apply {
        setColor(color)
        cornerRadius = radius
        if (strokeWidth > 0) setStroke(strokeWidth, stroke)
    }

fun Context.divider(): View = View(this).apply {
    setBackgroundColor(Ui.LINE)
    layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(1)).apply {
        topMargin = dp(18); bottomMargin = dp(18)
    }
}

fun matchWrap() = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)
fun wrapWrap() = LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT)
