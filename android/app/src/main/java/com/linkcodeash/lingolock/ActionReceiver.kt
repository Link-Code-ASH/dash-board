package com.linkcodeash.lingolock

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import java.util.Calendar

/** Buttons on the ongoing notification: rest for today, resume, or switch off. */
class ActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val prefs = Prefs(context)
        when (intent.action) {
            PAUSE -> { prefs.pauseUntil = nextMorning(); Notifications.refreshWatch(context) }
            RESUME -> { prefs.pauseUntil = 0L; Notifications.refreshWatch(context) }
            OFF -> { prefs.enabled = false; WatchService.stop(context) }
        }
    }

    companion object {
        const val PAUSE = "com.linkcodeash.lingolock.PAUSE"
        const val RESUME = "com.linkcodeash.lingolock.RESUME"
        const val OFF = "com.linkcodeash.lingolock.OFF"

        /** 5 AM tomorrow (or today, if it is still before 5 AM). */
        fun nextMorning(): Long {
            val c = Calendar.getInstance()
            if (c.get(Calendar.HOUR_OF_DAY) >= 5) c.add(Calendar.DAY_OF_YEAR, 1)
            c.set(Calendar.HOUR_OF_DAY, 5); c.set(Calendar.MINUTE, 0); c.set(Calendar.SECOND, 0); c.set(Calendar.MILLISECOND, 0)
            return c.timeInMillis
        }
    }
}
