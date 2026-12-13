package com.linkcodeash.lingolock

import android.content.Context
import java.util.concurrent.atomic.AtomicBoolean

object Sync {
    private const val INTERVAL = 6L * 60 * 60 * 1000
    private val running = AtomicBoolean(false)

    /** Blocking: refresh HUB rows (revision check first) and rebuild the card file. */
    fun refreshNow(context: Context): Int {
        val prefs = Prefs(context)
        Supabase.refreshDecks(prefs)
        return WordStore.rebuild(context, prefs)
    }

    /** After an unlock, at most every 6 hours, in the background. Errors are ignored. */
    fun maybeRefresh(context: Context) {
        val prefs = Prefs(context)
        if (!prefs.signedIn || System.currentTimeMillis() - prefs.lastFetch < INTERVAL) return
        if (!running.compareAndSet(false, true)) return
        val app = context.applicationContext
        Thread {
            try { refreshNow(app) } catch (_: Throwable) { } finally { running.set(false) }
        }.start()
    }
}
