package com.linkcodeash.lingolock

import android.content.Context

/**
 * Safety net for the lock card. Failures (exceptions or crashes) are counted; the
 * count resets each time a card is shown successfully. After two failures in a
 * row the lock card switches itself off and a notification explains why.
 */
object Guard {
    private const val LIMIT = 2

    fun allow(context: Context): Boolean {
        val prefs = Prefs(context)
        if (prefs.failures < LIMIT) return true
        prefs.enabled = false
        prefs.stoppedByGuard = true
        prefs.failures = 0
        Notifications.showStopped(context)
        WatchService.stop(context)
        return false
    }

    fun shown(context: Context) { Prefs(context).failures = 0 }

    fun failed(context: Context) {
        val prefs = Prefs(context)
        prefs.failures = prefs.failures + 1
    }
}
