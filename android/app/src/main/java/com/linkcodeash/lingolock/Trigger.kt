package com.linkcodeash.lingolock

import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.provider.Settings

object Trigger {
    /** Called when the screen turns on. Shows the card only when everything is ready. */
    fun maybeShow(context: Context) {
        try {
            val prefs = Prefs(context)
            if (!prefs.enabled) return
            val now = System.currentTimeMillis()
            if (now < prefs.pauseUntil) return
            if (prefs.pauseUntil != 0L) { prefs.pauseUntil = 0L; Notifications.refreshWatch(context) }
            if (LockActivity.showing) return
            if (!Settings.canDrawOverlays(context)) return
            val audio = context.getSystemService(AudioManager::class.java)
            val mode = audio?.mode ?: AudioManager.MODE_NORMAL
            if (mode == AudioManager.MODE_IN_CALL || mode == AudioManager.MODE_IN_COMMUNICATION ||
                mode == AudioManager.MODE_RINGTONE) return
            if (!WordStore.hasLockWords(context)) return
            if (!Guard.allow(context)) return
            context.startActivity(
                Intent(context, LockActivity::class.java)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_ANIMATION)
            )
        } catch (_: Throwable) {
            // Never let the trigger itself break anything; simply show nothing.
        }
    }
}
