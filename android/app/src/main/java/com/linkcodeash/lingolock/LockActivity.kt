package com.linkcodeash.lingolock

import android.app.Activity
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/**
 * The card shown over the lock screen. Tap the card to see the back; once the
 * back of every card has been seen, the close button appears.
 *
 * Ways out that always work, whatever happens here:
 *  - the phone's Home button (never blocked; the app uses no kiosk/pinning mode),
 *  - holding "길게 눌러 닫기" at the top for 2 seconds,
 *  - "끄기" / "오늘은 쉬기" on the notification,
 *  - any error closes this screen at once; two in a row switch the feature off.
 * The phone's own lock (PIN, pattern, fingerprint) stays in place underneath.
 */
class LockActivity : Activity() {
    companion object {
        @Volatile var showing = false
        const val EXTRA_PREVIEW = "preview"
        private const val HOLD_MS = 2000L
        private const val EMERGENCY = "길게 눌러 닫기"
    }

    private val handler = Handler(Looper.getMainLooper())
    private var words: List<LockWord> = emptyList()
    private var index = 0
    private var back = false
    private var backSeen = false
    private var preview = false
    private var closing = false

    private lateinit var progress: TextView
    private lateinit var scroll: ScrollView
    private lateinit var card: LinearLayout
    private lateinit var hint: TextView
    private lateinit var action: Button

    private val emergencyClose = Runnable { close() }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        preview = intent?.getBooleanExtra(EXTRA_PREVIEW, false) == true
        try {
            showOverLock()
            window.statusBarColor = Ui.BG
            window.navigationBarColor = Ui.BG
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or
                (if (Build.VERSION.SDK_INT >= 26) View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR else 0)

            val all = WordStore.loadLockWords(this)
            if (all.isEmpty()) { close(); return }
            val prefs = Prefs(this)
            words = all.shuffled().take(prefs.count.coerceAtMost(all.size))
            setContentView(build())
            render()
            showing = true
            if (!preview) Guard.shown(this)
        } catch (_: Throwable) {
            if (!preview) Guard.failed(this)
            close()
        }
    }

    @Suppress("DEPRECATION")
    private fun showOverLock() {
        if (Build.VERSION.SDK_INT >= 27) setShowWhenLocked(true)
        else window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED)
    }

    private fun build(): View {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Ui.BG)
            fitsSystemWindows = true
            setPadding(dp(18), dp(12), dp(18), dp(18))
        }

        val top = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        progress = text("", 16f, Ui.MUTED, bold = true)
        top.addView(progress, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        val emergency = text(if (preview) "닫기" else EMERGENCY, 14f, Ui.FAINT).apply {
            setPadding(dp(14), dp(10), dp(4), dp(10))
        }
        if (preview) emergency.setOnClickListener { close() }
        else emergency.setOnTouchListener { _, event ->
            when (event.actionMasked) {
                MotionEvent.ACTION_DOWN -> { emergency.text = "2초 동안 누르고 있으면 닫혀요"; handler.postDelayed(emergencyClose, HOLD_MS) }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> { handler.removeCallbacks(emergencyClose); emergency.text = EMERGENCY }
            }
            true
        }
        top.addView(emergency, wrapWrap())
        root.addView(top, matchWrap())

        scroll = ScrollView(this).apply { isFillViewport = true; isVerticalScrollBarEnabled = false }
        card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            background = rounded(Ui.WHITE, dp(26).toFloat(), Ui.LINE, dp(1))
            setPadding(dp(24), dp(22), dp(24), dp(28))
            isClickable = true
            isSoundEffectsEnabled = false
            setOnClickListener { flip() }
        }
        scroll.addView(card, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
        root.addView(scroll, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f).apply { topMargin = dp(8) })

        val bottom = FrameLayout(this)
        hint = text("카드를 눌러 뒷면까지 확인해 주세요", 16f, Ui.MUTED, center = true).apply { gravity = Gravity.CENTER }
        action = Button(this).apply {
            setTextColor(Ui.WHITE)
            textSize = 19f
            isAllCaps = false
            background = rounded(Ui.GREEN, dp(16).toFloat())
            stateListAnimator = null
            isSoundEffectsEnabled = false
            setOnClickListener { next() }
        }
        bottom.addView(hint, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
        bottom.addView(action, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
        root.addView(bottom, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(62)).apply { topMargin = dp(14) })
        return root
    }

    private fun render() {
        val word = words[index]
        progress.text = if (words.size > 1) "단어 ${index + 1} / ${words.size}" else "오늘의 단어"
        card.removeAllViews()

        val tags = listOfNotNull(if (word.level > 0) "Lv.${word.level}" else null, word.parts.ifBlank { null }).joinToString("  ·  ")
        if (tags.isNotEmpty()) card.addView(text(tags, 14f, Ui.GOLD, bold = true, center = true).apply {
            background = rounded(Ui.GOLD_BG, dp(14).toFloat())
            setPadding(dp(12), dp(5), dp(12), dp(5))
        }, wrapWrap())

        val body = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER }
        if (!back) {
            body.addView(text(word.japanese, if (word.japanese.length > 6) 44f else 58f, Ui.INK, center = true), matchWrap())
            body.addView(text("눌러서 뜻 보기", 15f, Ui.FAINT, center = true).apply { setPadding(0, dp(22), 0, 0) }, matchWrap())
        } else {
            body.addView(text(word.japanese, if (word.japanese.length > 8) 30f else 38f, Ui.INK, center = true), matchWrap())
            if (word.reading.isNotBlank() && word.reading != word.japanese)
                body.addView(text(word.reading, 20f, Ui.MUTED, center = true).apply { setPadding(0, dp(4), 0, 0) }, matchWrap())
            body.addView(text(word.meaning, 26f, Ui.GREEN, bold = true, center = true).apply { setPadding(0, dp(14), 0, 0) }, matchWrap())
            if (word.hanja.isNotBlank()) {
                body.addView(divider())
                body.addView(text("한자 훈음", 14f, Ui.FAINT, center = true), matchWrap())
                val lines = word.hanja.split("\n").map { it.trim() }.filter { it.isNotEmpty() }.joinToString("\n")
                body.addView(text(lines, 21f, Ui.TEXT, center = true).apply { setPadding(0, dp(6), 0, 0) }, matchWrap())
            }
            if (word.example.isNotBlank() || word.translation.isNotBlank()) {
                body.addView(divider())
                if (word.example.isNotBlank()) body.addView(text(word.example, 22f, Ui.INK, center = true), matchWrap())
                if (word.exampleReading.isNotBlank() && word.exampleReading != word.example)
                    body.addView(text(word.exampleReading, 15f, Ui.MUTED, center = true).apply { setPadding(0, dp(6), 0, 0) }, matchWrap())
                if (word.translation.isNotBlank())
                    body.addView(text(word.translation, 18f, Ui.TEXT, center = true).apply { setPadding(0, dp(12), 0, 0) }, matchWrap())
            }
        }
        card.addView(body, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f).apply { topMargin = dp(10) })

        val last = index == words.size - 1
        action.text = if (last) "닫기" else "다음 단어"
        action.visibility = if (backSeen) View.VISIBLE else View.INVISIBLE
        hint.visibility = if (backSeen) View.INVISIBLE else View.VISIBLE
        scroll.post { scroll.scrollTo(0, 0) }
    }

    private fun flip() {
        try {
            back = !back
            if (back) backSeen = true
            render()
        } catch (_: Throwable) { fail() }
    }

    private fun next() {
        if (!backSeen) return
        try {
            if (index >= words.size - 1) { close(); return }
            index += 1
            back = false
            backSeen = false
            render()
        } catch (_: Throwable) { fail() }
    }

    private fun fail() {
        if (!preview) Guard.failed(this)
        close()
    }

    private fun close() {
        if (closing) return
        closing = true
        handler.removeCallbacksAndMessages(null)
        showing = false
        finish()
        @Suppress("DEPRECATION")
        overridePendingTransition(0, 0)
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        // Back is ignored on the lock card (Home still works). In preview it closes.
        if (preview) close()
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        showing = false
        super.onDestroy()
    }
}
