package com.linkcodeash.lingolock

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Restarts the screen-on listener after a reboot or an app update. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action
        if (action != Intent.ACTION_BOOT_COMPLETED && action != Intent.ACTION_MY_PACKAGE_REPLACED) return
        if (Prefs(context).enabled) WatchService.start(context)
    }
}
