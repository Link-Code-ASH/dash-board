package com.linkcodeash.lingolock

import android.content.Context
import android.content.SharedPreferences

const val MAX_COUNT = 10

/** Everything the app remembers, in one small private preferences file. */
class Prefs(context: Context) {
    private val sp: SharedPreferences =
        context.applicationContext.getSharedPreferences("lingo_lock", Context.MODE_PRIVATE)

    var enabled: Boolean
        get() = sp.getBoolean("enabled", false)
        set(v) { sp.edit().putBoolean("enabled", v).commit() }

    /** How many cards must be checked (front and back) before the close button appears. */
    var count: Int
        get() = sp.getInt("count", 1).coerceIn(1, MAX_COUNT)
        set(v) { sp.edit().putInt("count", v.coerceIn(1, MAX_COUNT)).apply() }

    /** Selected word sources: "favorites" or a HUB word-book deck id ("book:..."). */
    var sources: Set<String>
        get() = sp.getStringSet("sources", emptySet())?.toSet() ?: emptySet()
        set(v) { sp.edit().putStringSet("sources", HashSet(v)).apply() }

    var pauseUntil: Long
        get() = sp.getLong("pauseUntil", 0L)
        set(v) { sp.edit().putLong("pauseUntil", v).apply() }

    // Supabase session (this app's own login; read-only use).
    var accessToken: String?
        get() = sp.getString("accessToken", null)
        set(v) { sp.edit().putString("accessToken", v).apply() }
    var refreshToken: String?
        get() = sp.getString("refreshToken", null)
        set(v) { sp.edit().putString("refreshToken", v).apply() }
    var expiresAt: Long
        get() = sp.getLong("expiresAt", 0L)
        set(v) { sp.edit().putLong("expiresAt", v).apply() }
    var email: String?
        get() = sp.getString("email", null)
        set(v) { sp.edit().putString("email", v).apply() }
    var verifier: String?
        get() = sp.getString("verifier", null)
        set(v) { sp.edit().putString("verifier", v).commit() }

    val signedIn: Boolean get() = !refreshToken.isNullOrEmpty()

    fun signOut() {
        sp.edit().remove("accessToken").remove("refreshToken").remove("expiresAt").remove("email")
            .remove("decks").remove("revisions").remove("lastFetch").apply()
    }

    /** Cached HUB rows (deck_id, revision, payload) as a JSON array string. */
    var decks: String?
        get() = sp.getString("decks", null)
        set(v) { sp.edit().putString("decks", v).apply() }
    var revisions: String?
        get() = sp.getString("revisions", null)
        set(v) { sp.edit().putString("revisions", v).apply() }
    var lastFetch: Long
        get() = sp.getLong("lastFetch", 0L)
        set(v) { sp.edit().putLong("lastFetch", v).apply() }

    // Safety guard: consecutive failures of the lock card.
    var failures: Int
        get() = sp.getInt("failures", 0)
        set(v) { sp.edit().putInt("failures", v).commit() }
    var stoppedByGuard: Boolean
        get() = sp.getBoolean("stoppedByGuard", false)
        set(v) { sp.edit().putBoolean("stoppedByGuard", v).apply() }
}
