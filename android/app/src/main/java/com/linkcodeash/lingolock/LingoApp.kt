package com.linkcodeash.lingolock

import android.app.Application

class LingoApp : Application() {
    override fun onCreate() {
        super.onCreate()
        // Any crash counts as a lock-card failure. Two in a row and the lock card
        // turns itself off (see Guard), so a bug can never keep showing a broken screen.
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, error ->
            try { Prefs(this).failures = Prefs(this).failures + 1 } catch (_: Throwable) {}
            previous?.uncaughtException(thread, error)
        }
    }
}
