package com.linkcodeash.lingolock

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.CheckBox
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Switch
import android.widget.TextView
import java.util.concurrent.Executors

/** The app's only normal screen: login, on/off, word books, card count, permissions. */
class SettingsActivity : Activity() {
    private val worker = Executors.newSingleThreadExecutor()
    private lateinit var prefs: Prefs
    private var busy = false
    private var message: String? = null
    private var cardCount = -1

    private lateinit var content: LinearLayout

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        prefs = Prefs(this)
        window.statusBarColor = Ui.BG
        window.navigationBarColor = Ui.BG
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
        val scroll = ScrollView(this).apply { setBackgroundColor(Ui.BG); fitsSystemWindows = true }
        content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(22), dp(18), dp(40))
        }
        scroll.addView(content)
        setContentView(scroll)
        handleLink(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleLink(intent)
    }

    override fun onResume() {
        super.onResume()
        if (cardCount < 0) countCards()
        if (prefs.signedIn && !busy && System.currentTimeMillis() - prefs.lastFetch > 10 * 60 * 1000L) refresh(quiet = true)
        render()
    }

    override fun onDestroy() {
        worker.shutdown()
        super.onDestroy()
    }

    // ---------- actions ----------

    private fun handleLink(intent: Intent?) {
        val data = intent?.data ?: return
        if (data.scheme != "hublingo") return
        intent?.setData(null)
        val code = data.getQueryParameter("code")
        if (code.isNullOrBlank()) { message = "로그인이 취소됐어요. 다시 시도해 주세요."; render(); return }
        background("로그인하는 중…") {
            Supabase.exchange(prefs, code)
            val n = Sync.refreshNow(this)
            "로그인했어요. 카드 ${n}개 준비됨"
        }
    }

    private fun login() {
        val verifier = Supabase.newVerifier()
        prefs.verifier = verifier
        try {
            startActivity(Intent(Intent.ACTION_VIEW, Supabase.loginUri(Supabase.challenge(verifier))))
        } catch (_: Exception) {
            message = "브라우저를 열 수 없어요."
            render()
        }
    }

    private fun refresh(quiet: Boolean = false) {
        if (!prefs.signedIn) return
        background(if (quiet) null else "HUB에서 불러오는 중…") {
            val n = Sync.refreshNow(this)
            if (quiet) null else "불러왔어요. 카드 ${n}개 준비됨"
        }
    }

    private fun countCards() {
        worker.execute {
            val n = WordStore.lockWordCount(this)
            runOnUiThread { cardCount = n; render() }
        }
    }

    private fun rebuild() {
        background(null) { WordStore.rebuild(this, prefs); null }
    }

    /** Runs work off the main thread, then re-renders. Errors become a message. */
    private fun background(label: String?, work: () -> String?) {
        busy = true
        if (label != null) message = label
        render()
        worker.execute {
            val result = try { work() } catch (e: Exception) { e.message ?: "오류가 생겼어요." }
            val n = WordStore.lockWordCount(this)
            runOnUiThread {
                busy = false
                cardCount = n
                if (result != null) message = result else if (label != null) message = null
                if (cardCount == 0 && prefs.enabled) message = "선택한 단어장에 단어가 없어서 잠금화면에 아무것도 뜨지 않아요."
                render()
            }
        }
    }

    private fun setEnabled(on: Boolean) {
        if (on) {
            when {
                !Settings.canDrawOverlays(this) -> { message = "먼저 아래 '다른 앱 위에 표시'를 허용해 주세요."; render(); return }
                cardCount <= 0 -> { message = "먼저 띄울 단어장을 골라 주세요."; render(); return }
            }
            prefs.enabled = true
            prefs.stoppedByGuard = false
            prefs.failures = 0
            WatchService.start(this)
            message = "켰어요. 화면을 끄고 다시 켜 보세요."
        } else {
            prefs.enabled = false
            WatchService.stop(this)
            message = "껐어요."
        }
        render()
    }

    // ---------- UI ----------

    private fun section(title: String, note: String? = null): LinearLayout {
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = rounded(Ui.WHITE, dp(20).toFloat(), Ui.LINE, dp(1))
            setPadding(dp(20), dp(18), dp(20), dp(18))
        }
        box.addView(text(title, 19f, Ui.INK, bold = true), matchWrap())
        if (note != null) box.addView(text(note, 15f, Ui.MUTED).apply { setPadding(0, dp(4), 0, 0) }, matchWrap())
        content.addView(box, matchWrap().apply { topMargin = dp(14) })
        return box
    }

    private fun button(label: String, primary: Boolean = false, onClick: () -> Unit): Button = Button(this).apply {
        text = label
        textSize = 17f
        isAllCaps = false
        stateListAnimator = null
        setTextColor(if (primary) Ui.WHITE else Ui.GREEN)
        background = if (primary) rounded(Ui.GREEN, dp(14).toFloat()) else rounded(Ui.GREEN_SOFT, dp(14).toFloat())
        isEnabled = !busy
        alpha = if (busy) 0.5f else 1f
        isSoundEffectsEnabled = false
        setOnClickListener { onClick() }
    }

    private fun LinearLayout.addButton(b: Button) =
        addView(b, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(54)).apply { topMargin = dp(14) })

    private fun permissionRow(box: LinearLayout, title: String, detail: String, ok: Boolean, onFix: () -> Unit) {
        val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL; setPadding(0, dp(14), 0, 0) }
        val texts = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        texts.addView(text((if (ok) "✓  " else "✕  ") + title, 17f, if (ok) Ui.GREEN else Ui.RED, bold = true), matchWrap())
        texts.addView(text(detail, 14f, Ui.MUTED).apply { setPadding(0, dp(2), 0, 0) }, matchWrap())
        row.addView(texts, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        if (!ok) row.addView(button("설정하기") { onFix() }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, dp(46)).apply { leftMargin = dp(10) })
        box.addView(row, matchWrap())
    }

    private fun render() {
        content.removeAllViews()
        content.addView(text("Lingo 잠금화면", 28f, Ui.INK, bold = true), matchWrap())
        content.addView(text("화면을 켜면 일본어 단어 카드가 먼저 떠요.", 16f, Ui.MUTED).apply { setPadding(0, dp(4), 0, 0) }, matchWrap())

        message?.let { msg ->
            content.addView(text(msg, 16f, Ui.GREEN, bold = true).apply {
                background = rounded(Ui.GREEN_SOFT, dp(14).toFloat())
                setPadding(dp(16), dp(12), dp(16), dp(12))
            }, matchWrap().apply { topMargin = dp(16) })
        }
        if (prefs.stoppedByGuard) {
            content.addView(text("오류가 반복돼서 잠금화면 단어를 자동으로 껐어요. 아래에서 다시 켤 수 있어요.", 15f, Ui.RED).apply {
                setPadding(0, dp(12), 0, 0)
            }, matchWrap())
        }

        // Account
        val account = section("HUB 계정", if (prefs.signedIn) "로그인됨${prefs.email?.let { " · $it" } ?: ""}" else "HUB와 같은 구글 계정으로 로그인하면 단어장을 불러와요.")
        if (prefs.signedIn) account.addButton(button("로그아웃") {
            prefs.signOut(); prefs.enabled = false; WatchService.stop(this); message = "로그아웃했어요."; render()
        }) else account.addButton(button("구글로 로그인", primary = true) { login() })

        // On/off
        val power = section("잠금화면 단어")
        val toggleRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL; setPadding(0, dp(10), 0, 0) }
        val status = when {
            !prefs.enabled -> "꺼짐"
            System.currentTimeMillis() < prefs.pauseUntil -> "켜짐 · 오늘은 쉬는 중"
            else -> "켜짐"
        }
        toggleRow.addView(text(status, 17f, if (prefs.enabled) Ui.GREEN else Ui.MUTED, bold = true), LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        val toggle = Switch(this).apply {
            isChecked = prefs.enabled
            isEnabled = !busy
            isSoundEffectsEnabled = false
            scaleX = 1.25f; scaleY = 1.25f
            setOnCheckedChangeListener { _, checked -> if (checked != prefs.enabled) setEnabled(checked) }
        }
        toggleRow.addView(toggle, wrapWrap())
        power.addView(toggleRow, matchWrap())
        val cardsNote = when {
            cardCount < 0 -> "카드 확인 중…"
            cardCount == 0 -> "준비된 카드가 없어요. 아래에서 단어장을 골라 주세요."
            else -> "카드 ${cardCount}개 준비됨 · 매번 이 중에서 무작위로 떠요"
        }
        power.addView(text(cardsNote, 15f, Ui.MUTED).apply { setPadding(0, dp(6), 0, 0) }, matchWrap())
        if (prefs.enabled && System.currentTimeMillis() < prefs.pauseUntil) power.addButton(button("지금 다시 켜기") {
            prefs.pauseUntil = 0L; Notifications.refreshWatch(this); render()
        })

        // Sources
        val books = section("띄울 단어장", "고른 단어장의 단어 중에서 무작위로 떠요. 여러 개 골라도 돼요.")
        val sources = WordStore.sources(prefs)
        if (!prefs.signedIn) {
            books.addView(text("로그인하면 HUB 단어장이 여기에 나와요.", 15f, Ui.FAINT).apply { setPadding(0, dp(12), 0, 0) }, matchWrap())
        } else if (sources.isEmpty()) {
            books.addView(text(if (busy) "불러오는 중…" else "단어장을 아직 불러오지 못했어요.", 15f, Ui.FAINT).apply { setPadding(0, dp(12), 0, 0) }, matchWrap())
        } else {
            val selected = prefs.sources
            for (source in sources) {
                val box = CheckBox(this).apply {
                    text = "${source.name}  (${source.count})"
                    textSize = 18f
                    setTextColor(Ui.TEXT)
                    isChecked = source.id in selected
                    isEnabled = !busy
                    isSoundEffectsEnabled = false
                    setPadding(dp(8), dp(12), 0, dp(12))
                    setOnCheckedChangeListener { _, checked ->
                        prefs.sources = if (checked) prefs.sources + source.id else prefs.sources - source.id
                        rebuild()
                    }
                }
                books.addView(box, matchWrap().apply { topMargin = dp(4) })
            }
        }
        if (prefs.signedIn) books.addButton(button("HUB에서 다시 불러오기") { refresh() })

        // Count
        val count = section("확인할 단어 수", "이 개수만큼 카드 앞뒤를 모두 봐야 닫기 버튼이 생겨요.")
        val stepper = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER; setPadding(0, dp(14), 0, 0) }
        val minus = button("−") { prefs.count = prefs.count - 1; Notifications.refreshWatch(this); render() }
        val plus = button("+") { prefs.count = prefs.count + 1; Notifications.refreshWatch(this); render() }
        minus.textSize = 26f; plus.textSize = 26f
        if (prefs.count <= 1) { minus.isEnabled = false; minus.alpha = 0.4f }
        if (prefs.count >= MAX_COUNT) { plus.isEnabled = false; plus.alpha = 0.4f }
        stepper.addView(minus, LinearLayout.LayoutParams(dp(64), dp(56)))
        stepper.addView(text("${prefs.count}개", 28f, Ui.INK, bold = true, center = true).apply { gravity = Gravity.CENTER },
            LinearLayout.LayoutParams(dp(110), LinearLayout.LayoutParams.WRAP_CONTENT))
        stepper.addView(plus, LinearLayout.LayoutParams(dp(64), dp(56)))
        count.addView(stepper, matchWrap())

        // Permissions
        val perms = section("휴대폰 설정", "잠금화면에 카드를 띄우려면 아래가 모두 ✓ 여야 해요.")
        permissionRow(perms, "다른 앱 위에 표시", "잠금화면 위에 카드를 띄우는 데 필요해요.", Settings.canDrawOverlays(this)) {
            open(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName")))
        }
        val power2 = getSystemService(PowerManager::class.java)
        permissionRow(perms, "배터리 사용 제한 없음", "휴대폰이 앱을 잠재우면 카드가 안 떠요.", power2?.isIgnoringBatteryOptimizations(packageName) == true) {
            open(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:$packageName")))
        }
        if (Build.VERSION.SDK_INT >= 33) {
            val granted = checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
            permissionRow(perms, "알림 허용", "알림에서 '오늘은 쉬기', '끄기'를 바로 누를 수 있어요.", granted) {
                requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
            }
        }

        // Preview
        val previewBox = section("미리보기", "잠금화면에 뜰 카드를 지금 확인해요. 미리보기는 언제든 닫을 수 있어요.")
        previewBox.addButton(button("카드 미리보기", primary = true) {
            if (cardCount <= 0) { message = "먼저 띄울 단어장을 골라 주세요."; render() }
            else open(Intent(this, LockActivity::class.java).putExtra(LockActivity.EXTRA_PREVIEW, true))
        })

        // Safety
        val safety = section("화면이 안 넘어갈 때")
        listOf(
            "• 휴대폰의 홈 버튼(또는 홈 제스처)은 언제나 작동해서 바로 빠져나올 수 있어요.",
            "• 카드 오른쪽 위 '길게 눌러 닫기'를 2초 동안 누르면 바로 닫혀요.",
            "• 알림창의 '끄기'나 '오늘은 쉬기'를 눌러도 돼요.",
            "• 오류가 나면 카드는 바로 닫히고, 두 번 연속이면 기능이 저절로 꺼져요.",
            "• 휴대폰 잠금(비밀번호, 지문)은 그대로 유지돼요.",
        ).forEach { safety.addView(text(it, 15f, Ui.TEXT).apply { setPadding(0, dp(8), 0, 0) }, matchWrap()) }

        // Version
        val version = try { packageManager.getPackageInfo(packageName, 0).versionName } catch (_: Exception) { "?" }
        val about = section("앱 버전 $version")
        about.addButton(button("새 버전 받기") {
            open(Intent(Intent.ACTION_VIEW, Uri.parse("https://github.com/Link-Code-ASH/dash-board/releases/download/lingo-lock/lingo-lock.apk")))
        })
    }

    private fun open(intent: Intent) {
        try { startActivity(intent) } catch (_: Exception) {
            try { startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName"))) } catch (_: Exception) { }
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        Notifications.refreshWatch(this)
        render()
    }
}
